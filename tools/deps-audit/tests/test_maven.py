"""Pruebas del lector Maven: coordenadas, consulta por lotes y cruce de rangos."""

from __future__ import annotations

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from serenity_deps_audit.cli import main
from serenity_deps_audit.maven import (
    Coordinate,
    MavenAuditError,
    _in_range,
    fetch_advisories,
    parse_coordinates,
)
from serenity_deps_audit.policy import Policy, PolicyError

MAVEN_LIST = """
The following files have been resolved:
   org.springframework.boot:spring-boot:jar:3.5.4:compile -- module spring.boot
   org.apache.tomcat.embed:tomcat-embed-core:jar:10.1.43:compile
   org.postgresql:postgresql:jar:42.7.7:runtime
   org.junit.jupiter:junit-jupiter:jar:5.12.2:test
   com.h2database:h2:jar:2.3.232:runtime
   net.bytebuddy:byte-buddy-agent:jar:1.17.6:test
   org.webjars:something:jar:classifier:1.0.0:compile
"""


def advisory(ghsa: str, severity: str, package: str, rng: str, patched: str | None) -> dict:
    return {
        "ghsa_id": ghsa,
        "cve_id": "CVE-2026-1",
        "severity": severity,
        "summary": f"aviso {ghsa}",
        "html_url": f"https://github.com/advisories/{ghsa}",
        "vulnerabilities": [
            {
                "package": {"ecosystem": "maven", "name": package},
                "vulnerable_version_range": rng,
                "first_patched_version": patched,
            }
        ],
    }


class ParseCoordinatesTest(unittest.TestCase):
    def test_reads_dependency_list_and_skips_test_scope(self) -> None:
        coords = parse_coordinates(MAVEN_LIST)
        self.assertIn(Coordinate("org.springframework.boot", "spring-boot", "3.5.4"), coords)
        self.assertIn(Coordinate("org.postgresql", "postgresql", "42.7.7"), coords)
        self.assertIn(Coordinate("org.webjars", "something", "1.0.0"), coords)
        self.assertNotIn(Coordinate("org.junit.jupiter", "junit-jupiter", "5.12.2"), coords)
        self.assertNotIn(Coordinate("net.bytebuddy", "byte-buddy-agent", "1.17.6"), coords)
        self.assertEqual(len(coords), 5)

    def test_accepts_bare_coordinates(self) -> None:
        coords = parse_coordinates("org.x:a:1.0\n# comentario\norg.y:b@2.0\n")
        self.assertEqual(coords, [Coordinate("org.x", "a", "1.0"), Coordinate("org.y", "b", "2.0")])

    def test_rejects_empty_input(self) -> None:
        with self.assertRaises(MavenAuditError):
            parse_coordinates("nada de nada\n")


class RangeTest(unittest.TestCase):
    def test_bounds(self) -> None:
        self.assertTrue(_in_range("2.19.2", ">= 2.19.0, <= 2.21.6"))
        self.assertFalse(_in_range("2.21.7", ">= 2.19.0, <= 2.21.6"))
        self.assertTrue(_in_range("10.1.43", "< 10.1.55"))
        self.assertFalse(_in_range("10.1.55", "< 10.1.55"))
        self.assertTrue(_in_range("6.5.2", "= 6.5.2"))
        self.assertTrue(_in_range("6.6.22.Final", ">= 6.0.0, < 6.6.53.Final"))
        self.assertFalse(_in_range("6.6.53.Final", ">= 6.0.0, < 6.6.53.Final"))
        self.assertTrue(_in_range("1.0", ""))

    def test_qualifiers_order_before_releases(self) -> None:
        self.assertTrue(_in_range("7.0.0-M1", "< 7.0.0"))
        self.assertFalse(_in_range("7.0.0", "< 7.0.0"))


class FetchAdvisoriesTest(unittest.TestCase):
    def test_batches_and_crosses_versions(self) -> None:
        requested: list[str] = []

        def fake_fetch(url: str) -> str:
            requested.append(url)
            affects = parse_qs(urlparse(url).query)["affects"][0]
            self.assertIn("org.apache.tomcat.embed:tomcat-embed-core@10.1.43", affects)
            return json.dumps(
                [
                    advisory("GHSA-aaaa", "critical", "org.apache.tomcat.embed:tomcat-embed-core",
                             ">= 10.1.0-M1, < 10.1.55", "10.1.55"),
                    advisory("GHSA-bbbb", "medium", "org.postgresql:postgresql",
                             ">= 42.7.4, < 42.7.12", "42.7.12"),
                    # Afecta a otra versión: la API no lo mandaría, pero si lo
                    # hiciera el cruce de rangos lo deja fuera.
                    advisory("GHSA-cccc", "high", "org.postgresql:postgresql", "< 42.2.28", "42.2.28"),
                ]
            )

        coords = parse_coordinates(MAVEN_LIST)
        found = fetch_advisories(coords, fetch=fake_fetch)
        self.assertEqual(len(requested), 1)
        self.assertEqual(
            [(a.identifier, a.package, a.severity) for a in found],
            [
                ("GHSA-aaaa", "org.apache.tomcat.embed:tomcat-embed-core@10.1.43", "critical"),
                ("GHSA-bbbb", "org.postgresql:postgresql@42.7.7", "moderate"),
            ],
        )
        self.assertIn("corregido en 10.1.55", found[0].vulnerable)

    def test_api_error_message_is_reported(self) -> None:
        def fake_fetch(url: str) -> str:
            return json.dumps({"message": "API rate limit exceeded"})

        with self.assertRaises(MavenAuditError) as caught:
            fetch_advisories([Coordinate("g", "a", "1")], fetch=fake_fetch)
        self.assertIn("rate limit", str(caught.exception))


class PolicyEcosystemTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.policy = Path(self.tmp.name) / "policy.json"
        self.policy.write_text(
            json.dumps(
                {
                    "fail-at": "high",
                    "review-by": "2099-01-01",
                    "accepted": [
                        {"reason": "npm", "ecosystem": "npm", "advisories": ["GHSA-npm1"]},
                        {"reason": "maven", "ecosystem": "maven", "advisories": ["GHSA-mvn1"]},
                        {"reason": "ambos", "advisories": ["GHSA-both"]},
                    ],
                }
            ),
            encoding="utf-8",
        )

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_groups_are_filtered_by_ecosystem(self) -> None:
        self.assertEqual(set(Policy.load(self.policy).accepted), {"GHSA-npm1", "GHSA-mvn1", "GHSA-both"})
        self.assertEqual(set(Policy.load(self.policy, "maven").accepted), {"GHSA-mvn1", "GHSA-both"})
        self.assertEqual(set(Policy.load(self.policy, "npm").accepted), {"GHSA-npm1", "GHSA-both"})

    def test_unknown_ecosystem_is_rejected(self) -> None:
        self.policy.write_text(
            json.dumps({"accepted": [{"reason": "x", "ecosystem": "pip", "advisories": ["GHSA-1"]}]}),
            encoding="utf-8",
        )
        with self.assertRaises(PolicyError):
            Policy.load(self.policy)


class CheckMavenCommandTest(unittest.TestCase):
    """La orden completa, con la consulta sustituida por una respuesta fija."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        folder = Path(self.tmp.name)
        self.deps = folder / "deps.txt"
        self.deps.write_text(MAVEN_LIST, encoding="utf-8")
        self.policy = folder / "policy.json"
        self.policy.write_text(
            json.dumps(
                {
                    "fail-at": "high",
                    "review-by": "2099-01-01",
                    "accepted": [
                        {
                            "reason": "No aplica: autenticación DIGEST del contenedor, que el foro no usa.",
                            "ecosystem": "maven",
                            "advisories": ["GHSA-aaaa"],
                        }
                    ],
                }
            ),
            encoding="utf-8",
        )

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def run_cli(self, *args: str, payload: list[dict]) -> tuple[int, str, str]:
        from serenity_deps_audit import cli

        original = cli.fetch_advisories

        def patched(coordinates, token=None):
            return original(coordinates, fetch=lambda url: json.dumps(payload), token=token)

        cli.fetch_advisories = patched
        out, err = io.StringIO(), io.StringIO()
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                code = main(["check-maven", str(self.deps), "--policy", str(self.policy), *args])
        finally:
            cli.fetch_advisories = original
        return code, out.getvalue(), err.getvalue()

    def test_accepted_advisory_passes(self) -> None:
        payload = [
            advisory("GHSA-aaaa", "critical", "org.apache.tomcat.embed:tomcat-embed-core",
                     "< 10.1.55", "10.1.55"),
        ]
        code, out, err = self.run_cli("--today", "2026-10-10", payload=payload)
        self.assertEqual(code, 0, out + err)
        self.assertIn("5 coordenadas Maven", out)
        self.assertIn("aceptados 1", out)

    def test_new_high_blocks_with_github_annotations(self) -> None:
        payload = [
            advisory("GHSA-dddd", "high", "org.postgresql:postgresql", "< 42.7.12", "42.7.12"),
        ]
        code, out, _ = self.run_cli("--format", "github", "--today", "2026-10-10", payload=payload)
        self.assertEqual(code, 1)
        self.assertIn("::error title=Aviso sin aceptar::high · org.postgresql:postgresql@42.7.7", out)

    def test_markdown_names_the_ecosystem(self) -> None:
        code, out, _ = self.run_cli("--format", "md", "--today", "2026-10-10", payload=[])
        self.assertEqual(code, 0)
        self.assertIn("**Dependencias (maven)**", out)


if __name__ == "__main__":
    unittest.main()
