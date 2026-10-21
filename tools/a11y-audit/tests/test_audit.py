"""Pruebas de punta a punta: política + estilos mínimos → salidas y códigos."""

from __future__ import annotations

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from serenity_a11y_audit.audit import Policy
from serenity_a11y_audit.cli import main

GOOD_STYLES = """
:root {
  --panel: #ffffff;
  --text: #111111;
  --accent: #1e7a54;
  --on-accent: #ffffff;
}

html[data-theme='dark'] {
  --panel: #171c19;
  --text: #c7cfc9;
  --accent: #4fae83;
  --on-accent: #171c19;
}
"""

BROKEN_STYLES = GOOD_STYLES.replace("--text: #111111;", "--text: #cccccc;")

GOOD_POLICY = {
    "review-by": "2999-01-01",
    "styles": ["styles.scss"],
    "pairs": [
        {"fg": "--text", "bg": "--panel", "min": 4.5, "context": "texto"},
        {"fg": "--on-accent", "bg": "--accent", "min": 4.5, "context": "CTA"},
    ],
}

GHOST_POLICY = {
    **GOOD_POLICY,
    "pairs": [
        *GOOD_POLICY["pairs"],
        {"fg": "--missing", "bg": "--panel", "min": 4.5, "context": "token fantasma"},
    ],
}


@contextlib.contextmanager
def workspace(styles: str = GOOD_STYLES, policy_data: dict = GOOD_POLICY):
    """Mini repositorio: styles.scss + .a11y-audit.json, y el cwd listo."""
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "styles.scss").write_text(styles, encoding="utf-8")
        (root / ".a11y-audit.json").write_text(json.dumps(policy_data), encoding="utf-8")
        yield root


class AuditEndToEndTest(unittest.TestCase):
    def run_cli(self, root: Path, *extra: str) -> tuple[int, str]:
        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            code = main(["--policy", str(root / ".a11y-audit.json"), *extra])
        return code, buffer.getvalue()

    def test_green_report_is_exit_zero(self) -> None:
        with workspace() as root:
            code, output = self.run_cli(root)
        self.assertEqual(code, 0)
        self.assertIn("cumple la política WCAG AA", output)

    def test_a_ghost_token_fails_and_names_the_theme(self) -> None:
        # Un token que no existe en un tema deja de vigilarlo: eso rompe la comprobación.
        with workspace(policy_data=GHOST_POLICY) as root:
            code, output = self.run_cli(root)
        self.assertEqual(code, 1)
        self.assertIn("token sin resolver en este tema: --missing", output)

    def test_a_pair_below_aa_is_exit_one_and_names_the_theme(self) -> None:
        with workspace(styles=BROKEN_STYLES) as root:
            code, output = self.run_cli(root)
        self.assertEqual(code, 1)
        self.assertIn("[light] --text sobre --panel", output)
        self.assertNotIn("[dark] --text", output)

    def test_json_format_is_machine_readable(self) -> None:
        with workspace(styles=BROKEN_STYLES) as root:
            code, output = self.run_cli(root, "--format", "json")
        self.assertEqual(code, 1)
        payload = json.loads(output)
        self.assertFalse(payload["ok"])
        fails = [f for f in payload["findings"] if f["severity"] == "fail"]
        self.assertEqual(len(fails), 1)
        self.assertEqual(fails[0]["theme"], "light")

    def test_expired_policy_is_a_failure_in_itself(self) -> None:
        policy = {**GOOD_POLICY, "review-by": "2001-01-01"}
        with workspace(policy_data=policy) as root:
            code, output = self.run_cli(root)
        self.assertEqual(code, 1)
        self.assertIn("tocaba revisarla", output)

    def test_wrong_usage_is_exit_two(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            code, err = self.run_cli_capture_err(Path(tmp))
        self.assertEqual(code, 2)
        self.assertIn("no existe la política", err)

    def run_cli_capture_err(self, root: Path) -> tuple[int, str]:
        buffer = io.StringIO()
        with contextlib.redirect_stderr(buffer):
            code = main(["--policy", str(root / "nope.json")])
        return code, buffer.getvalue()


class TintedBackgroundTest(unittest.TestCase):
    """Un tinte con alfa (`--accent-soft`) solo se mide si la política dice qué hay debajo."""

    STYLES = GOOD_STYLES.replace(
        "  --accent: #1e7a54;\n",
        "  --accent: #1e7a54;\n  --soft: rgba(30, 122, 84, 0.09);\n  --bg: #f3f1ea;\n",
    ).replace(
        "  --accent: #4fae83;\n",
        "  --accent: #4fae83;\n  --soft: rgba(79, 174, 131, 0.13);\n  --bg: #131815;\n",
    )

    def evaluate(self, pair: dict) -> list:
        from serenity_a11y_audit.audit import run_audit

        policy = {**GOOD_POLICY, "pairs": [pair]}
        with workspace(self.STYLES, policy) as root:
            return run_audit(Policy.load(root / ".a11y-audit.json"), root)

    def test_without_under_the_pair_is_not_computable(self) -> None:
        findings = self.evaluate({"fg": "--accent", "bg": "--soft", "min": 4.5, "context": "hover"})
        self.assertTrue(all(f.ratio is None and "qué hay debajo" in f.detail for f in findings))

    def test_with_under_the_tint_is_composited_over_the_surface(self) -> None:
        findings = self.evaluate(
            {"fg": "--accent", "bg": "--soft", "under": "--bg", "min": 4.5, "context": "hover"}
        )
        light = next(f for f in findings if f.theme == "light")
        # El verde #1e7a54 sobre su tinte sobre el lienzo claro: 4.17:1, por debajo de AA;
        # sobre el panel desnudo daría 5.2:1. Esa diferencia es la razón de `under`.
        self.assertEqual(light.severity, "fail")
        self.assertAlmostEqual(light.ratio, 4.17, places=2)

    def test_under_with_alpha_is_refused(self) -> None:
        findings = self.evaluate(
            {"fg": "--accent", "bg": "--soft", "under": "--soft", "min": 4.5, "context": "hover"}
        )
        self.assertTrue(all(f.ratio is None for f in findings))


class PolicyLoadTest(unittest.TestCase):
    def test_pairs_and_review_date(self) -> None:
        with workspace() as root:
            policy = Policy.load(root / ".a11y-audit.json")
        self.assertEqual(len(policy.pairs), 2)
        self.assertEqual(policy.pairs[0].fg, "--text")
        self.assertEqual(policy.review_by.isoformat(), "2999-01-01")


if __name__ == "__main__":
    unittest.main()
