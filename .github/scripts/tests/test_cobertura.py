"""Pruebas de cobertura.py: el XML de JaCoCo se lee bien y el suelo se aplica."""

from __future__ import annotations

import contextlib
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import cobertura

JACOCO_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<!DOCTYPE report PUBLIC "-//JACOCO//DTD Report 1.1//EN" "report.dtd">
<report name="Serenity Forum API">
  <package name="com/serenity/forum/auth">
    <counter type="LINE" missed="10" covered="90"/>
  </package>
  <counter type="INSTRUCTION" missed="100" covered="900"/>
  <counter type="BRANCH" missed="30" covered="70"/>
  <counter type="LINE" missed="8" covered="92"/>
  <counter type="COMPLEXITY" missed="20" covered="80"/>
  <counter type="METHOD" missed="5" covered="95"/>
  <counter type="CLASS" missed="0" covered="12"/>
</report>
"""


class CoberturaJacocoTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.xml = Path(self.tmp.name) / "jacoco.xml"
        self.xml.write_text(JACOCO_XML, encoding="utf-8")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def run_main(self, *args: str) -> tuple[int, str, str]:
        out, err = io.StringIO(), io.StringIO()
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("GITHUB_STEP_SUMMARY", None)
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                code = cobertura.main(list(args))
        return code, out.getvalue(), err.getvalue()

    def test_reads_report_counters_only(self) -> None:
        totals = cobertura.load_jacoco_totals(self.xml)
        self.assertAlmostEqual(totals["lines"], 92.0)
        self.assertAlmostEqual(totals["statements"], 90.0)
        self.assertAlmostEqual(totals["functions"], 95.0)
        self.assertAlmostEqual(totals["branches"], 70.0)

    def test_floor_met_returns_zero_and_says_so(self) -> None:
        code, out, _ = self.run_main("--jacoco", str(self.xml), "--minimo-lineas", "0.85", "--minimo-ramas", "0.65")
        self.assertEqual(code, 0)
        self.assertIn("| Líneas | 92.0 % |", out)
        self.assertIn("ramas ≥ 65 % — cumplido", out)

    def test_floor_not_met_returns_one(self) -> None:
        code, out, err = self.run_main("--jacoco", str(self.xml), "--minimo-lineas", "0.95")
        self.assertEqual(code, 1)
        self.assertIn("**no se cumple**: líneas 92.0 % < suelo 95 %", out)
        self.assertIn("por debajo del suelo", err)

    def test_without_floor_is_informative(self) -> None:
        code, out, _ = self.run_main("--jacoco", str(self.xml))
        self.assertEqual(code, 0)
        self.assertIn("no hay umbral", out)

    def test_rejects_other_xml(self) -> None:
        self.xml.write_text("<coverage/>", encoding="utf-8")
        with self.assertRaises(SystemExit):
            cobertura.load_jacoco_totals(self.xml)

    def test_jest_summary_still_works(self) -> None:
        summary = Path(self.tmp.name) / "coverage-summary.json"
        summary.write_text(json.dumps({"total": {"lines": {"pct": 81.5}, "branches": {"pct": 70.25}}}), encoding="utf-8")
        code, out, _ = self.run_main("--resumen", str(summary))
        self.assertEqual(code, 0)
        self.assertIn("| Líneas | 81.5 % |", out)
        self.assertIn("no hay umbral", out)


if __name__ == "__main__":
    unittest.main()
