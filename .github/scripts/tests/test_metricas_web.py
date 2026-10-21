"""Pruebas de metricas_web: la tabla de ng build se lee bien y los totales se recalculan."""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import metricas_web

LOG = """
> ng build
❯ Building...
✔ Building...
Initial chunk files   | Names                   |  Raw size | Estimated transfer size
chunk-XLLIMXT3.js     | -                       | 279.53 kB |                75.64 kB
main-UPA2DOQ7.js      | main                    |  99.46 kB |                21.64 kB
styles-FKEIKFCT.css   | styles                  |  19.43 kB |                 4.56 kB
chunk-GIVE5O7B.js     | -                       | 911 bytes |               911 bytes
                      | Initial total           | 399.33 kB |               102.75 kB

Lazy chunk files      | Names                   |  Raw size | Estimated transfer size
chunk-LFLP4W7M.js     | admin-component         | 131.12 kB |                22.18 kB
chunk-KF2XHCUK.js     | thread-component        |  98.95 kB |                21.55 kB
chunk-WI44TWYQ.js     | -                       | 210 bytes |               210 bytes

Application bundle generation complete. [15.451 seconds] - 2026-10-10T19:30:29.772Z

Output location: /repo/apps/web-angular/dist/serenity-forum-web-angular
"""


class ParseLogTests(unittest.TestCase):
    def test_sums_the_files_and_ignores_the_total_row(self) -> None:
        metrics = metricas_web.parse_log(LOG)
        self.assertEqual(metrics.initial_files, 4)
        self.assertEqual(metrics.initial_raw_bytes, 279_530 + 99_460 + 19_430 + 911)
        self.assertEqual(metrics.initial_transfer_bytes, 75_640 + 21_640 + 4_560 + 911)
        self.assertEqual(metrics.lazy_files, 3)
        self.assertEqual(metrics.lazy_raw_bytes, 131_120 + 98_950 + 210)
        self.assertEqual(metrics.largest_lazy[0]["name"], "admin-component")
        self.assertEqual(metrics.largest_lazy[-1]["name"], "")
        self.assertEqual(metrics.build_seconds, 15.451)

    def test_colour_codes_and_a_missing_duration_do_not_break_the_reading(self) -> None:
        coloured = LOG.replace("Initial chunk files", "\x1b[1mInitial chunk files\x1b[0m")
        without_time = coloured.replace("Application bundle generation complete. [15.451 seconds]", "")
        metrics = metricas_web.parse_log(without_time)
        self.assertEqual(metrics.initial_files, 4)
        self.assertIsNone(metrics.build_seconds)

    def test_a_log_without_the_table_is_an_error_not_a_zero(self) -> None:
        with self.assertRaises(SystemExit):
            metricas_web.parse_log("Application bundle generation failed.")

    def test_megabytes_and_bytes_are_read_in_decimal_units(self) -> None:
        self.assertEqual(metricas_web.to_bytes("1.50 MB"), 1_500_000)
        self.assertEqual(metricas_web.to_bytes("534.00 kB"), 534_000)
        self.assertEqual(metricas_web.to_bytes("911 bytes"), 911)
        self.assertEqual(metricas_web.human(534_000), "534.0 kB")


class MainTests(unittest.TestCase):
    def test_writes_json_and_the_step_summary(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            log = Path(folder, "build.log")
            log.write_text(LOG, encoding="utf-8")
            out = Path(folder, "metrics", "web.json")
            summary = Path(folder, "summary.md")
            with mock.patch.dict(os.environ, {"GITHUB_STEP_SUMMARY": str(summary)}):
                code = metricas_web.main(["--log", str(log), "--json", str(out), "--mayores", "2"])
            self.assertEqual(code, 0)
            payload = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(payload["initial_files"], 4)
            self.assertEqual(len(payload["largest_lazy"]), 2)
            text = summary.read_text(encoding="utf-8")
            self.assertIn("### Build web", text)
            self.assertIn("| Inicial (bruto) | 399.3 kB en 4 ficheros |", text)
            self.assertIn("| `admin-component` | 131.1 kB | 22.2 kB |", text)
            self.assertNotIn("chunk-WI44TWYQ", text)


if __name__ == "__main__":
    unittest.main()
