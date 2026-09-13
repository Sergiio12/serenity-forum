"""Prueba de la lectura del informe de `npm audit --json`."""

from __future__ import annotations

import json
import unittest

from serenity_deps_audit.model import SEVERITIES, NpmAuditError, load_npm_audit, parse_npm_audit

REPORT = {
    "auditReportVersion": 2,
    "vulnerabilities": {
        "tar": {
            "name": "tar",
            "severity": "critical",
            "isDirect": False,
            "via": [
                {
                    "source": 1111111,
                    "name": "tar",
                    "dependency": "tar",
                    "title": "node-tar: Decompression/parse DoS",
                    "url": "https://github.com/advisories/GHSA-23hp-3jrh-7fpw",
                    "severity": "critical",
                    "range": "<=7.5.20",
                }
            ],
            "effects": ["pacote"],
            "range": "<=7.5.20",
            "nodes": ["node_modules/tar"],
            "fixAvailable": True,
        },
        "pacote": {
            "name": "pacote",
            "severity": "high",
            "isDirect": False,
            # Una entrada `via` que es solo el nombre de otro paquete no es un
            # aviso: es la cadena que lleva hasta él.
            "via": ["tar", {"title": "pacote DoS", "url": "https://github.com/advisories/GHSA-w4pp-8pjf-rmxw", "severity": "high"}],
            "effects": [],
            "range": "*",
            "nodes": ["node_modules/pacote"],
            "fixAvailable": True,
        },
        "sano": {"name": "sano", "severity": "info", "via": [], "effects": [], "range": "*", "nodes": []},
    },
    "metadata": {"dependencies": {"prod": 11, "dev": 1322}},
}


class ParseTest(unittest.TestCase):
    def test_reads_every_advisory_once(self) -> None:
        advisories = parse_npm_audit(json.dumps(REPORT))
        self.assertEqual(len(advisories), 2)
        identifiers = [a.identifier for a in advisories]
        self.assertEqual(identifiers, ["GHSA-23hp-3jrh-7fpw", "GHSA-w4pp-8pjf-rmxw"])

    def test_sorts_by_severity_and_keeps_the_detail(self) -> None:
        critical, high = parse_npm_audit(json.dumps(REPORT))
        self.assertEqual(critical.severity, "critical")
        self.assertEqual(critical.package, "tar")
        self.assertEqual(critical.vulnerable, "<=7.5.20")
        self.assertEqual(critical.url, "https://github.com/advisories/GHSA-23hp-3jrh-7fpw")
        self.assertGreater(critical.rank, high.rank)
        self.assertEqual(high.package, "pacote")

    def test_severity_scale_is_the_one_from_npm(self) -> None:
        self.assertEqual(SEVERITIES, ("info", "low", "moderate", "high", "critical"))

    def test_deduplicates_the_same_advisory_in_several_packages(self) -> None:
        payload = json.loads(json.dumps(REPORT))
        payload["vulnerabilities"]["otro"] = {
            "name": "otro",
            "severity": "critical",
            "via": [
                {
                    "title": "node-tar: Decompression/parse DoS",
                    "url": "https://github.com/advisories/GHSA-23hp-3jrh-7fpw",
                    "severity": "critical",
                }
            ],
            "effects": [],
            "range": "*",
            "nodes": [],
        }
        advisories = parse_npm_audit(json.dumps(payload))
        self.assertEqual(sum(1 for a in advisories if a.identifier == "GHSA-23hp-3jrh-7fpw"), 2)
        self.assertEqual({a.package for a in advisories if a.identifier == "GHSA-23hp-3jrh-7fpw"}, {"tar", "otro"})

    def test_rejects_anything_that_is_not_an_npm_report(self) -> None:
        with self.assertRaises(NpmAuditError):
            parse_npm_audit("no soy json")
        with self.assertRaises(NpmAuditError):
            parse_npm_audit('{"otra": "cosa"}')
        with self.assertRaises(NpmAuditError):
            parse_npm_audit('{"vulnerabilities": []}')

    def test_rejects_an_unknown_severity(self) -> None:
        payload = {"vulnerabilities": {"x": {"via": [{"severity": "regular", "title": "t"}]}}}
        with self.assertRaises(NpmAuditError):
            parse_npm_audit(json.dumps(payload))

    def test_without_ghsa_uses_the_package_and_title(self) -> None:
        payload = {"vulnerabilities": {"x": {"via": [{"severity": "high", "title": "algo malo"}]}}}
        (advisory,) = parse_npm_audit(json.dumps(payload))
        self.assertEqual(advisory.identifier, "x:algo malo")

    def test_load_from_file(self) -> None:
        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "audit.json"
            path.write_text(json.dumps(REPORT), encoding="utf-8")
            self.assertEqual(len(load_npm_audit(str(path))), 2)


if __name__ == "__main__":
    unittest.main()
