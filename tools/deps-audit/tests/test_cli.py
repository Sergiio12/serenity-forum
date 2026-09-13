"""Pruebas de la línea de órdenes: veredicto, códigos de salida y formatos."""

from __future__ import annotations

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from serenity_deps_audit.cli import main


def report(*entries: tuple[str, str]) -> str:
    vulnerabilities = {}
    for identifier, severity in entries:
        vulnerabilities[identifier] = {
            "name": identifier,
            "severity": severity,
            "via": [
                {
                    "title": f"aviso de {identifier}",
                    "url": f"https://github.com/advisories/{identifier}",
                    "severity": severity,
                    "range": "<=1.0.0",
                }
            ],
            "effects": [],
            "range": "<=1.0.0",
            "nodes": [],
        }
    return json.dumps({"vulnerabilities": vulnerabilities, "metadata": {"dependencies": {}}})


class CliTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.folder = Path(self.tmp.name)
        self.report_file = self.folder / "audit.json"
        self.policy_file = self.folder / "policy.json"

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def run_cli(self, *args: str) -> tuple[int, str, str]:
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = main(list(args))
        return code, out.getvalue(), err.getvalue()

    def write_policy(self, payload: dict) -> None:
        self.policy_file.write_text(json.dumps(payload), encoding="utf-8")

    def write_report(self, text: str) -> None:
        self.report_file.write_text(text, encoding="utf-8")

    def check(self, *extra: str, fmt: str = "text") -> tuple[int, str, str]:
        return self.run_cli(
            "check",
            str(self.report_file),
            "--policy",
            str(self.policy_file),
            "--today",
            "2026-09-12",
            "--format",
            fmt,
            *extra,
        )


class VerdictTest(CliTestCase):
    def test_clean_report_passes(self) -> None:
        self.write_policy({"fail-at": "high"})
        self.write_report(report(("GHSA-MOD", "moderate")))
        code, out, err = self.check()
        self.assertEqual(code, 0)
        self.assertIn("1 avisos", out)
        self.assertIn("cumplida", err)

    def test_new_advisory_fails(self) -> None:
        self.write_policy({"fail-at": "high"})
        self.write_report(report(("GHSA-NUEVO", "high")))
        code, out, _ = self.check()
        self.assertEqual(code, 1)
        self.assertIn("GHSA-NUEVO", out)
        self.assertIn("Sin aceptar", out)

    def test_accepted_advisory_does_not_fail(self) -> None:
        self.write_policy(
            {"fail-at": "high", "accepted": [{"reason": "herramienta de desarrollo", "advisories": ["GHSA-VIEJO"]}]}
        )
        self.write_report(report(("GHSA-VIEJO", "critical")))
        code, out, _ = self.check()
        self.assertEqual(code, 0)
        self.assertIn("aceptados 1", out)

    def test_expired_acceptance_fails_and_says_until_when(self) -> None:
        self.write_policy(
            {
                "fail-at": "high",
                "accepted": [
                    {"reason": "pendiente", "review-by": "2026-08-01", "advisories": ["GHSA-VIEJO"]}
                ],
            }
        )
        self.write_report(report(("GHSA-VIEJO", "high")))
        code, out, err = self.check()
        self.assertEqual(code, 1)
        self.assertIn("2026-08-01", out)
        self.assertIn("caducada", err)

    def test_expired_policy_fails_with_a_clean_report(self) -> None:
        self.write_policy({"fail-at": "high", "review-by": "2026-01-01"})
        self.write_report(report())
        code, _, err = self.check()
        self.assertEqual(code, 1)
        self.assertIn("caducó el 2026-01-01", err)

    def test_stale_acceptance_is_announced(self) -> None:
        self.write_policy(
            {"fail-at": "high", "accepted": [{"reason": "ya no aplica", "advisories": ["GHSA-IDO"]}]}
        )
        self.write_report(report())
        code, out, _ = self.check()
        self.assertEqual(code, 0)
        self.assertIn("GHSA-IDO", out)


class FormatTest(CliTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.write_policy({"fail-at": "high"})
        self.write_report(report(("GHSA-NUEVO", "critical")))

    def test_markdown_is_a_table(self) -> None:
        code, out, _ = self.check(fmt="md")
        self.assertEqual(code, 1)
        self.assertIn("| Gravedad | Paquete | Aviso |", out)
        self.assertIn("[GHSA-NUEVO]", out)

    def test_github_emits_annotations(self) -> None:
        code, out, _ = self.check(fmt="github")
        self.assertEqual(code, 1)
        self.assertIn("::error title=Aviso sin aceptar::", out)
        self.assertIn("::error::", out)

    def test_quiet_only_says_the_verdict(self) -> None:
        code, out, err = self.check("--quiet")
        self.assertEqual(code, 1)
        self.assertEqual(out, "")
        self.assertIn("sin aceptar", err)


class UsageTest(CliTestCase):
    def test_bad_report_is_a_usage_error(self) -> None:
        self.write_policy({})
        self.write_report("no soy un informe")
        code, _, err = self.check()
        self.assertEqual(code, 2)
        self.assertIn("serenity-deps-audit", err)

    def test_missing_policy_is_a_usage_error(self) -> None:
        self.write_report(report())
        code, _, err = self.run_cli("check", str(self.report_file), "--policy", "/no/existe.json")
        self.assertEqual(code, 2)
        self.assertIn("no hay política", err)

    def test_rejects_a_policy_without_reason(self) -> None:
        self.write_policy({"accepted": [{"advisories": ["GHSA-1"]}]})
        self.write_report(report())
        code, _, err = self.check()
        self.assertEqual(code, 2)
        self.assertIn("motivo", err)


if __name__ == "__main__":
    unittest.main()
