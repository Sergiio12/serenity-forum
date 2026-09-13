"""La línea de órdenes de la consola, sin abrir ninguna ventana."""

from __future__ import annotations

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from serenity_audit_viewer.cli import main
from serenity_audit_viewer.sources import load_file

from .test_sources import NDJSON


class CliTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.folder = Path(self.tmp.name)
        self.dump = self.folder / "volcado.ndjson"
        self.dump.write_text(NDJSON, encoding="utf-8")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def run_cli(self, *args: str) -> tuple[int, str]:
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = main(list(args))
        return code, out.getvalue()


class DemoCommandTest(CliTestCase):
    def test_writes_a_reproducible_dump(self) -> None:
        target = self.folder / "demo.ndjson"
        code, output = self.run_cli("demo", "--out", str(target), "--count", "5")
        self.assertEqual(code, 0)
        self.assertIn("5 eventos", output)
        rows = [json.loads(line) for line in target.read_text(encoding="utf-8").splitlines()]
        self.assertEqual(len(rows), 5)
        self.assertEqual(set(rows[0]), {"id", "actor", "action", "detail", "createdAt"})
        # El volcado de ejemplo tiene que poder leerse como un volcado real: es
        # el formato que produce `GET /api/admin/audit/export`, y con él se
        # prueban los filtros y los informes sin tocar el foro.
        events = load_file(target)
        self.assertEqual(len(events), 5)
        self.assertEqual(
            [event.created_at for event in events],
            sorted(event.created_at for event in events),
        )

    def test_demo_dump_is_stable_between_runs(self) -> None:
        first = self.folder / "a.ndjson"
        second = self.folder / "b.ndjson"
        self.run_cli("demo", "--out", str(first), "--count", "8")
        self.run_cli("demo", "--out", str(second), "--count", "8")
        self.assertEqual(first.read_text(encoding="utf-8"), second.read_text(encoding="utf-8"))


class StatsCommandTest(CliTestCase):
    def test_text_summary_counts_everything(self) -> None:
        code, output = self.run_cli("stats", "--source", str(self.dump))
        self.assertEqual(code, 0)
        self.assertIn("Eventos:", output)
        self.assertIn("Por gravedad:", output)

    def test_json_summary_is_machine_readable(self) -> None:
        code, output = self.run_cli("stats", "--source", str(self.dump), "--format", "json")
        payload = json.loads(output)
        self.assertEqual(code, 0)
        self.assertEqual(payload["total"], 3)
        self.assertTrue(payload["requiresAttention"] >= 3)

    def test_markdown_summary_can_be_pasted(self) -> None:
        code, output = self.run_cli("stats", "--source", str(self.dump), "--format", "md")
        self.assertEqual(code, 0)
        self.assertIn("# Informe de auditoría", output)

    def test_filter_narrows_the_summary(self) -> None:
        code, output = self.run_cli(
            "stats", "--source", str(self.dump), "--filter", "actor:nadie", "--format", "json"
        )
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(output)["total"], 0)

    def test_bad_filter_is_rejected_with_a_message(self) -> None:
        code, _ = self.run_cli("stats", "--source", str(self.dump), "--filter", "category:inventada")
        self.assertEqual(code, 2)


class ExportCommandTest(CliTestCase):
    def test_csv_export_by_extension(self) -> None:
        target = self.folder / "informe.csv"
        code, output = self.run_cli("export", "--source", str(self.dump), "--out", str(target))
        self.assertEqual(code, 0)
        self.assertIn("escritos", output)
        self.assertTrue(target.read_text(encoding="utf-8").startswith("id,createdAt"))

    def test_markdown_export_redacts_on_demand(self) -> None:
        target = self.folder / "informe.md"
        code, _ = self.run_cli(
            "export", "--source", str(self.dump), "--out", str(target), "--redact"
        )
        self.assertEqual(code, 0)
        self.assertIn("Anonimizado:** sí", target.read_text(encoding="utf-8"))

    def test_json_export_honours_the_format_flag(self) -> None:
        target = self.folder / "datos.json"
        code, _ = self.run_cli(
            "export", "--source", str(self.dump), "--out", str(target), "--format", "json"
        )
        self.assertEqual(code, 0)
        self.assertEqual(len(json.loads(target.read_text(encoding="utf-8"))), 3)

    def test_export_needs_a_destination(self) -> None:
        code, _ = self.run_cli("export", "--source", str(self.dump))
        self.assertEqual(code, 2)


class PiiCommandTest(CliTestCase):
    def test_lists_what_would_be_masked(self) -> None:
        dump = self.folder / "con-pii.ndjson"
        dump.write_text(
            json.dumps(
                {
                    "id": 1,
                    "actor": "ana",
                    "action": "login_failed",
                    "detail": "Correo ana@ejemplo.org desde 203.0.113.24.",
                    "createdAt": "2026-09-12T09:00:00Z",
                }
            )
            + "\n",
            encoding="utf-8",
        )
        code, output = self.run_cli("pii", "--source", str(dump))
        self.assertEqual(code, 0)
        self.assertIn("correo", output)
        self.assertIn("2 coincidencias", output)

    def test_clean_dump_says_so(self) -> None:
        code, output = self.run_cli("pii", "--source", str(self.dump))
        self.assertEqual(code, 0)
        self.assertIn("Sin datos personales", output)


class ArgumentTest(CliTestCase):
    def test_missing_source_explains_the_two_ways(self) -> None:
        code, _ = self.run_cli("stats")
        self.assertEqual(code, 2)

    def test_missing_file_is_reported_without_a_traceback(self) -> None:
        code, _ = self.run_cli("stats", "--source", str(self.folder / "no-existe.ndjson"))
        self.assertEqual(code, 2)

    def test_demo_flag_works_without_a_source(self) -> None:
        code, output = self.run_cli("stats", "--demo", "--count", "12", "--format", "json")
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(output)["total"], 12)


if __name__ == "__main__":
    unittest.main()
