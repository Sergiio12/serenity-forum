"""Parseo del contrato de la API: fechas, campos tolerantes y presentación."""

import unittest
from datetime import UTC, datetime

from serenity_journal_inspector.model import (
    JournalEvent,
    SystemIncident,
    parse_instant,
)


class ParseInstantTest(unittest.TestCase):
    def test_accepts_z_and_offset(self) -> None:
        both = parse_instant("2026-09-17T10:11:12Z")
        offset = parse_instant("2026-09-17T12:11:12+02:00")
        self.assertEqual(both, offset)
        assert both is not None
        self.assertEqual(both.tzinfo, UTC)

    def test_naive_assumes_utc(self) -> None:
        naive = parse_instant("2026-09-17 10:11:12")
        assert naive is not None
        self.assertEqual(naive.tzinfo, UTC)

    def test_garbage_is_none_not_crash(self) -> None:
        self.assertIsNone(parse_instant("ayer por la tarde"))
        self.assertIsNone(parse_instant(None))
        self.assertIsNone(parse_instant(42))


class JournalEventTest(unittest.TestCase):
    def test_camel_case_contract(self) -> None:
        event = JournalEvent.from_json({
            "id": 7,
            "createdAt": "2026-09-17T09:00:00Z",
            "level": "WARN",
            "channel": "moderation",
            "action": "resolve_report",
            "actor": "EquipoSerenidad",
            "ip": "198.51.100.9",
            "correlationId": "abc-123",
            "detail": "Informe resuelto",
        })
        self.assertEqual(event.correlation_id, "abc-123")
        self.assertEqual(event.created_at, datetime(2026, 9, 17, 9, 0, tzinfo=UTC))

    def test_missing_fields_stay_empty(self) -> None:
        event = JournalEvent.from_json({"action": "login_ok"})
        self.assertIsNone(event.actor)
        self.assertEqual(event.level, "INFO")
        self.assertEqual(event.channel, "audit")

    def test_detail_also_reads_message(self) -> None:
        event = JournalEvent.from_json({"message": "texto útil"})
        self.assertEqual(event.detail, "texto útil")

    def test_one_line_is_stable(self) -> None:
        event = JournalEvent.from_json({
            "createdAt": "2026-09-17T09:15:00Z",
            "level": "ERROR",
            "channel": "system",
            "action": "observability_purged",
            "detail": "10 filas fuera",
        })
        line = event.one_line()
        self.assertIn("2026-09-17 09:15:00", line)
        self.assertIn("ERROR", line)
        self.assertIn("system", line)
        self.assertTrue(line.endswith("— 10 filas fuera"))

    def test_to_json_roundtrip(self) -> None:
        raw = {
            "id": 3, "createdAt": "2026-09-17T10:00:00Z", "level": "INFO",
            "channel": "security", "action": "2fa_verified", "actor": "demo",
            "ip": None, "correlationId": None, "detail": None,
        }
        event = JournalEvent.from_json(raw)
        again = JournalEvent.from_json(event.to_json())
        self.assertEqual(event.action, again.action)
        assert event.created_at is not None
        assert again.created_at is not None
        self.assertEqual(event.created_at.isoformat(), again.created_at.isoformat())


class SystemIncidentTest(unittest.TestCase):
    def test_contract_fields(self) -> None:
        incident = SystemIncident.from_json({
            "id": 41,
            "level": "ERROR",
            "source": "api",
            "message": "NullPointer devuelto 500",
            "httpMethod": "POST",
            "httpStatus": 500,
            "path": "/api/threads",
            "resolved": False,
            "createdAt": "2026-09-17T08:00:00Z",
        })
        self.assertEqual(incident.http_method, "POST")
        self.assertFalse(incident.resolved)
        self.assertIn("500", incident.one_line())

    def test_open_vs_closed_in_one_line(self) -> None:
        open_one = SystemIncident.from_json({"resolved": False, "message": "a"})
        closed = SystemIncident.from_json({"resolved": True, "message": "b"})
        self.assertIn("abierta", open_one.one_line())
        self.assertIn("cerrada", closed.one_line())


if __name__ == "__main__":
    unittest.main()
