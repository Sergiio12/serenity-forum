"""El evento de auditoría: contrato, fechas y clasificación."""

from __future__ import annotations

import datetime as dt
import unittest

from serenity_audit_viewer.model import (
    AuditEvent,
    category_of,
    describe,
    parse_instant,
    severity_of,
)

ROW = {
    "id": 7,
    "actor": "admin",
    "action": "login_failed",
    "detail": "Intento de acceso con credenciales rechazadas.",
    "createdAt": "2026-09-12T09:15:00Z",
}


class FromRowTest(unittest.TestCase):
    def test_builds_an_event_from_the_api_contract(self) -> None:
        event = AuditEvent.from_row(ROW, source="api")
        self.assertEqual(event.id, 7)
        self.assertEqual(event.actor, "admin")
        self.assertEqual(event.source, "api")
        self.assertEqual(event.created_at, dt.datetime(2026, 9, 12, 9, 15, tzinfo=dt.timezone.utc))
        self.assertEqual(event.severity, "warning")
        self.assertEqual(event.category, "auth")
        self.assertEqual(event.label, "Acceso rechazado")

    def test_tolerates_missing_optional_values(self) -> None:
        event = AuditEvent.from_row({**ROW, "actor": None, "detail": None})
        self.assertEqual(event.actor, "")
        self.assertEqual(event.detail, "")

    def test_rejects_rows_without_the_contract_fields(self) -> None:
        with self.assertRaises(ValueError) as caught:
            AuditEvent.from_row({"id": 1, "actor": "x"})
        self.assertIn("createdAt", str(caught.exception))

    def test_rejects_unparseable_dates(self) -> None:
        with self.assertRaises(ValueError):
            AuditEvent.from_row({**ROW, "createdAt": "el martes"})


class InstantTest(unittest.TestCase):
    def test_accepts_z_suffix_offsets_and_naive_values(self) -> None:
        expected = dt.datetime(2026, 9, 12, 9, 15, tzinfo=dt.timezone.utc)
        for raw in ("2026-09-12T09:15:00Z", "2026-09-12T11:15:00+02:00", "2026-09-12T09:15:00"):
            with self.subTest(raw=raw):
                self.assertEqual(parse_instant(raw), expected)


class ClassificationTest(unittest.TestCase):
    def test_severity_follows_the_action_code(self) -> None:
        cases = {
            "login_failed": "warning",
            "account_banned": "critical",
            "config_changed": "notice",
            "invite_created": "notice",
            "register": "info",
            "related_accounts_checked": "notice",
        }
        for action, expected in cases.items():
            with self.subTest(action=action):
                self.assertEqual(severity_of(action), expected)

    def test_category_groups_the_area_of_the_board(self) -> None:
        self.assertEqual(category_of("login_failed"), "auth")
        self.assertEqual(category_of("invite_used"), "access")
        self.assertEqual(category_of("sanction_created"), "moderation")
        self.assertEqual(category_of("access_mode_changed"), "access")
        self.assertEqual(category_of("algo_desconocido"), "otras")

    def test_describe_keeps_unknown_codes_readable(self) -> None:
        self.assertEqual(describe("login_failed"), "Acceso rechazado")
        self.assertEqual(describe("codigo_nuevo"), "codigo_nuevo")


class RenderTest(unittest.TestCase):
    def setUp(self) -> None:
        self.event = AuditEvent.from_row(ROW)

    def test_row_has_every_column_the_ui_needs(self) -> None:
        row = self.event.as_row()
        self.assertEqual(
            set(row),
            {"id", "createdAt", "severity", "category", "actor", "action", "label", "detail"},
        )

    def test_row_can_be_redacted(self) -> None:
        event = AuditEvent.from_row({**ROW, "detail": "Correo ana@ejemplo.org desde 203.0.113.9"})
        self.assertIn("ana@ejemplo.org", event.as_row()["detail"])
        self.assertNotIn("ana@ejemplo.org", event.as_row(redact=True)["detail"])

    def test_dict_matches_the_export_contract(self) -> None:
        payload = self.event.to_dict()
        self.assertEqual(payload["createdAt"], "2026-09-12T09:15:00+00:00")
        self.assertEqual(payload["severity"], "warning")


if __name__ == "__main__":
    unittest.main()
