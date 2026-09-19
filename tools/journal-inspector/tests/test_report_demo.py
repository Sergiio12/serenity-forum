"""Exportación y generación del volcado demo."""

import json
import unittest
from datetime import UTC, datetime

from serenity_journal_inspector import demo, report, stats
from serenity_journal_inspector.model import JournalEvent


def _event(action: str = "accion_demo", actor: str | None = None) -> JournalEvent:
    return JournalEvent(
        created_at=datetime(2026, 9, 17, 10, 0, tzinfo=UTC),
        level="INFO", channel="audit", action=action, actor=actor,
        detail="con barra | y salto\nen detalle",
    )


class ReportTest(unittest.TestCase):
    def test_ndjson_roundtrip_keeps_count(self) -> None:
        events = [_event("a"), _event("b", actor="demo")]
        payload = report.export_ndjson(events)
        lines = [line for line in payload.splitlines() if line.strip()]
        self.assertEqual(len(lines), 2)
        reloaded = [JournalEvent.from_json(json.loads(line)) for line in lines]
        self.assertEqual([e.action for e in reloaded], ["a", "b"])

    def test_csv_header_and_rows(self) -> None:
        payload = report.export_csv([_event()])
        header, row = payload.splitlines()[:2]
        self.assertEqual(header, "createdAt,level,channel,action,actor,ip,correlationId,detail")
        self.assertIn("accion_demo", row)

    def test_markdown_escapes_pipes_and_breaks(self) -> None:
        payload = report.export_markdown([_event()])
        self.assertIn("\\|", payload)
        self.assertNotIn("detalle\n", payload)

    def test_empty_batch_exports_headers_only(self) -> None:
        self.assertEqual(report.export_ndjson([]), "")
        self.assertEqual(report.export_csv([]).count("\n"), 1)


class StatsTest(unittest.TestCase):
    def test_summary_counts_channels_and_levels(self) -> None:
        events = [_event("a"), _event("b")]
        data = stats.summarize(events)
        self.assertEqual(data.total, 2)
        self.assertEqual(data.channels, [("audit", 2)])
        self.assertEqual(data.levels, [("INFO", 2)])

    def test_render_empty_batch_guides(self) -> None:
        text = stats.render_summary([])
        self.assertIn("Nada que mostrar", text)


class DemoTest(unittest.TestCase):
    def test_demo_is_deterministic_by_seed(self) -> None:
        first = demo.demo_events(count=40, seed=7)
        second = demo.demo_events(count=40, seed=7)
        self.assertEqual(
            [e.to_json() for e in first],
            [e.to_json() for e in second],
        )

    def test_demo_contains_one_long_pulse(self) -> None:
        events = demo.demo_events(count=40, seed=7)
        pulse = next(e for e in events if e.id and e.id >= 9000)
        same_mark = [e for e in events if e.correlation_id == pulse.correlation_id]
        self.assertEqual(len(same_mark), 6)
        channels = {e.channel for e in same_mark}
        self.assertEqual(channels, {"audit", "security", "moderation", "system"})

    def test_demo_events_are_time_sorted(self) -> None:
        events = demo.demo_events(count=40, seed=7)
        moments = [e.created_at for e in events]
        self.assertEqual(moments, sorted(moments))


if __name__ == "__main__":
    unittest.main()
