"""Resúmenes e informes: lo que se calcula y cómo se escribe."""

from __future__ import annotations

import json
import unittest

from serenity_audit_viewer.model import AuditEvent
from serenity_audit_viewer.report import to_csv, to_json, to_markdown, to_ndjson
from serenity_audit_viewer.stats import busiest_hour, summarize

from .test_model import ROW

EVENTS = [
    AuditEvent.from_row({**ROW, "id": 1, "actor": "admin", "action": "login_failed",
                         "createdAt": "2026-09-12T09:00:00Z"}),
    AuditEvent.from_row({**ROW, "id": 2, "actor": "admin", "action": "login_failed",
                         "createdAt": "2026-09-12T09:30:00Z"}),
    AuditEvent.from_row({**ROW, "id": 3, "actor": "nube_tinta", "action": "register",
                         "createdAt": "2026-09-12T11:00:00Z", "detail": "Alta con la invitación ABCD-2345-KLMN."}),
    AuditEvent.from_row({**ROW, "id": 4, "actor": "", "action": "config_changed",
                         "createdAt": "2026-09-11T08:00:00Z"}),
]


class SummaryTest(unittest.TestCase):
    def setUp(self) -> None:
        self.summary = summarize(EVENTS)

    def test_counts_totals_and_span(self) -> None:
        self.assertEqual(self.summary.total, 4)
        self.assertIn("2026-09-11", self.summary.span)
        self.assertTrue(self.summary.span.endswith("11:00"))

    def test_groups_by_severity_category_action_and_actor(self) -> None:
        self.assertEqual(self.summary.by_severity["warning"], 2)
        self.assertEqual(self.summary.by_severity["notice"], 1)
        self.assertEqual(self.summary.by_severity["info"], 1)
        self.assertEqual(self.summary.by_action["login_failed"], 2)
        self.assertEqual(self.summary.by_actor["admin"], 2)
        self.assertEqual(self.summary.by_category["content"], 0)  # no hay eventos de contenido
        self.assertEqual(self.summary.critical_and_warning, 2)

    def test_ranks_the_members_that_need_attention(self) -> None:
        self.assertEqual(self.summary.flagged_actors.most_common(1), [("admin", 2)])

    def test_counts_events_without_a_member(self) -> None:
        self.assertEqual(self.summary.actors_without_events, 1)

    def test_hour_histogram_and_busiest_hour(self) -> None:
        self.assertEqual(sum(self.summary.by_hour.values()), 4)
        self.assertIsNotNone(busiest_hour(self.summary))

    def test_empty_input_is_not_a_problem(self) -> None:
        empty = summarize([])
        self.assertEqual(empty.total, 0)
        self.assertEqual(empty.span, "sin eventos")
        self.assertIsNone(busiest_hour(empty))

    def test_top_limits_the_ranking(self) -> None:
        self.assertEqual(len(self.summary.top(self.summary.by_action, 1)), 1)


class ReportTest(unittest.TestCase):
    def test_csv_has_a_header_and_one_row_per_event(self) -> None:
        lines = to_csv(EVENTS).strip().splitlines()
        self.assertEqual(len(lines), len(EVENTS) + 1)
        self.assertTrue(lines[0].startswith("id,createdAt,severity"))

    def test_ndjson_keeps_the_api_contract(self) -> None:
        rows = [json.loads(line) for line in to_ndjson(EVENTS).splitlines()]
        self.assertEqual(len(rows), 4)
        self.assertEqual(
            set(rows[0]), {"id", "actor", "action", "detail", "createdAt", "severity", "category"}
        )

    def test_json_is_a_single_document(self) -> None:
        self.assertEqual(len(json.loads(to_json(EVENTS))), 4)

    def test_redaction_reaches_every_format(self) -> None:
        for content in (
            to_csv(EVENTS, redact=True),
            to_ndjson(EVENTS, redact=True),
            to_json(EVENTS, redact=True),
            to_markdown(EVENTS, summarize(EVENTS), redact=True),
        ):
            with self.subTest(format=content[:12]):
                self.assertNotIn("ABCD-2345-KLMN", content)
                self.assertIn("<código>", content)

    def test_markdown_report_has_the_sections_of_an_incident_note(self) -> None:
        report = to_markdown(EVENTS, summarize(EVENTS), limit=2)
        for section in ("# Informe de auditoría", "## Por gravedad", "## Acciones más frecuentes", "## Detalle"):
            with self.subTest(section=section):
                self.assertIn(section, report)
        self.assertIn("y 2 eventos más", report)

    def test_markdown_escapes_pipes_so_the_table_survives(self) -> None:
        event = AuditEvent.from_row({**ROW, "detail": "uno | dos"})
        self.assertIn("uno \\| dos", to_markdown([event], summarize([event])))


if __name__ == "__main__":
    unittest.main()
