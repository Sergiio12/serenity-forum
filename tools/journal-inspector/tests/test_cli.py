"""La línea de órdenes de punta a punta sobre volcados temporales."""

import io
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

from serenity_journal_inspector.cli import main


class CliFlowTest(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dump = Path(folder.name) / "diario.ndjson"
        result = main(["demo", "--out", str(self.dump), "--count", "96", "--seed", "42"])
        self.assertEqual(result, 0)
        assert self.dump.exists()

    def _run(self, argv: list[str]) -> tuple[int, str, str]:
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            code = main(argv)
        return code, out.getvalue(), err.getvalue()

    def test_selftest_passes(self) -> None:
        code, out, _ = self._run(["selftest"])
        self.assertEqual(code, 0)
        self.assertIn("Selftest correcto", out)

    def test_tail_lists_the_batch(self) -> None:
        code, out, _ = self._run(["tail", "--source", str(self.dump)])
        self.assertEqual(code, 0)
        self.assertIn("96 evento(s).", out)

    def test_tail_with_channel_filter_narrows(self) -> None:
        code, out, _ = self._run(["tail", "--source", str(self.dump), "--channel", "system"])
        self.assertEqual(code, 0)
        self.assertIn("observability_purged", out)

    def test_stats_reports_totals(self) -> None:
        code, out, _ = self._run(["stats", "--source", str(self.dump)])
        self.assertEqual(code, 0)
        self.assertIn("Eventos analizados: 96", out)
        self.assertIn("moderation", out)

    def test_correlate_rebuilds_the_pulse(self) -> None:
        missing = ["correlate", "--source", str(self.dump), "--correlation", "__nope__"]
        code, out, _ = self._run(missing)
        self.assertEqual(code, 1)
        pulses = ["correlate", "--source", str(self.dump), "--pulses", "--minimum", "4"]
        code, out, _ = self._run(pulses)
        self.assertEqual(code, 0)
        self.assertIn("Cadena", out)
        self.assertIn("Canales: audit → security → moderation → system", out)

    def test_export_csv_to_file(self) -> None:
        target = self.dump.with_suffix(".csv")
        code, out, _ = self._run([
            "export", "--source", str(self.dump), "--format", "csv", "--out", str(target),
        ])
        self.assertEqual(code, 0)
        self.assertTrue(target.exists())
        self.assertIn("createdAt,level,channel", target.read_text(encoding="utf-8"))

    def test_missing_source_is_usage_error(self) -> None:
        code, _, err = self._run(["tail"])
        self.assertEqual(code, 2)
        self.assertIn("Falta --source", err)

    def test_broken_dump_reports_line_number(self) -> None:
        broken = self.dump.with_suffix(".rdjson")
        broken.write_text('{"action": "ok"}\nla línea mala\n', encoding="utf-8")
        code, _, err = self._run(["tail", "--source", str(broken)])
        self.assertEqual(code, 2)
        self.assertIn(":2", err)

    def test_resolve_all_requires_yes(self) -> None:
        code, _, err = self._run([
            "resolve", "--source", "http://localhost:1", "--token", "x", "--all",
        ])
        self.assertEqual(code, 2)
        self.assertIn("--yes", err)


if __name__ == "__main__":
    unittest.main()
