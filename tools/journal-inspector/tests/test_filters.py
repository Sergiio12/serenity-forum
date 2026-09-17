"""El criterio único del inspector: cada regla se prueba una vez aquí."""

import unittest
from datetime import UTC, datetime

from serenity_journal_inspector.filters import JournalCriteria, select
from serenity_journal_inspector.model import JournalEvent


def _event(level: str = "INFO", channel: str = "audit", actor: str | None = None,
           ip: str | None = None, detail: str | None = None,
           action: str = "action_test",
           at: datetime | None = None) -> JournalEvent:
    return JournalEvent(
        created_at=at, level=level, channel=channel, action=action,
        actor=actor, ip=ip, detail=detail,
    )


class LevelTest(unittest.TestCase):
    def test_threshold_warn_hides_info_but_shows_error(self) -> None:
        events = [_event(level="INFO"), _event(level="WARN"), _event(level="ERROR")]
        picked = select(events, JournalCriteria(level="WARN"))
        self.assertEqual([e.level for e in picked], ["WARN", "ERROR"])

    def test_exact_level_filters_exactly(self) -> None:
        events = [_event(level="WARN"), _event(level="ERROR")]
        picked = select(events, JournalCriteria(level="WARN", exact_level=True))
        self.assertEqual(len(picked), 1)


class FieldTest(unittest.TestCase):
    def test_channel_must_match(self) -> None:
        events = [_event(channel="audit"), _event(channel="system")]
        picked = select(events, JournalCriteria(channel="system"))
        self.assertEqual([e.channel for e in picked], ["system"])

    def test_actor_is_case_insensitive(self) -> None:
        events = [_event(actor="Nube_Tinta"), _event(actor="demo")]
        picked = select(events, JournalCriteria(actor="nube_tinta"))
        self.assertEqual(len(picked), 1)
        self.assertEqual(picked[0].actor, "Nube_Tinta")

    def test_ip_is_exact(self) -> None:
        events = [_event(ip="203.0.113.1"), _event(ip="203.0.113.10")]
        picked = select(events, JournalCriteria(ip="203.0.113.1"))
        self.assertEqual(len(picked), 1)

    def test_term_looks_inside_action_detail_and_actor(self) -> None:
        by_actor = _event(actor="EquipoSerenidad")
        by_detail = _event(detail="fuera de plazo pactado")
        by_action = _event(action="observability_purged")
        elsewhere = _event(actor="demo", detail="nada", action="login_ok")
        picked = select([by_actor, by_detail, by_action, elsewhere], JournalCriteria(term="PLAZO"))
        self.assertEqual(picked, [by_detail])
        picked = select([by_actor, by_detail, by_action, elsewhere], JournalCriteria(term="seren"))
        self.assertEqual(picked, [by_actor])


class WindowTest(unittest.TestCase):
    def test_since_until_bounds_the_window(self) -> None:
        jan = datetime(2026, 1, 1, tzinfo=UTC)
        feb = datetime(2026, 2, 1, tzinfo=UTC)
        mar = datetime(2026, 3, 1, tzinfo=UTC)
        events = [_event(at=jan), _event(at=feb), _event(at=mar)]
        picked = select(events, JournalCriteria(since=feb))
        self.assertEqual([e.created_at for e in picked], [feb, mar])
        picked = select(events, JournalCriteria(until=jan))
        self.assertEqual([e.created_at for e in picked], [jan])


if __name__ == "__main__":
    unittest.main()
