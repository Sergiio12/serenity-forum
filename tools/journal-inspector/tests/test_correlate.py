"""La cadena de incidentes: orden, tramo, canales y los pulsos dominantes."""

import unittest
from datetime import UTC, datetime, timedelta

from serenity_journal_inspector import correlate
from serenity_journal_inspector.model import JournalEvent

_BASE = datetime(2026, 9, 17, 10, 0, 0, tzinfo=UTC)


def _step(minutes: int, channel: str, action: str, mark: str = "ABC",
          actor: str | None = "demo", ip: str | None = None) -> JournalEvent:
    return JournalEvent(
        created_at=_BASE + timedelta(minutes=minutes),
        level="WARN", channel=channel, action=action, actor=actor,
        ip=ip, correlation_id=mark,
    )


class ChainTest(unittest.TestCase):
    def test_chain_orders_by_time_even_shuffled(self) -> None:
        shuffled = [
            _step(3, "moderation", "ban_user"),
            _step(0, "audit", "request_unauthenticated"),
            _step(9, "system", "observability_purged"),
        ]
        result = correlate.chain(shuffled, "ABC")
        self.assertEqual(
            [e.action for e in result.events],
            ["request_unauthenticated", "ban_user", "observability_purged"],
        )
        self.assertEqual(result.span_seconds(), 9 * 60)

    def test_chain_dedupiniquity(self) -> None:
        steps = [
            _step(0, "audit", "a", actor="uno", ip="198.51.100.1"),
            _step(1, "audit", "b", actor="uno", ip="198.51.100.1"),
            _step(2, "moderation", "c", actor="dos", ip=None),
        ]
        result = correlate.chain(steps, "ABC")
        self.assertEqual(result.channels, ["audit", "moderation"])
        self.assertEqual(result.actors, ["uno", "dos"])
        self.assertEqual(result.ips, ["198.51.100.1"])

    def test_other_marks_are_ignored(self) -> None:
        steps = [_step(0, "audit", "a"), _step(1, "audit", "b", mark="OTRA")]
        result = correlate.chain(steps, "ABC")
        self.assertEqual(len(result.events), 1)

    def test_render_contains_header_and_steps(self) -> None:
        steps = [_step(0, "audit", "primera"), _step(1, "system", "segunda")]
        text = correlate.render_chain(correlate.chain(steps, "ABC"))
        self.assertIn("Cadena ABC — 2 evento(s)", text)
        self.assertIn("audit → system", text)
        self.assertIn("1. ", text)
        self.assertIn("2. ", text)

    def test_render_of_empty_chain_guides(self) -> None:
        text = correlate.render_chain(correlate.chain([], "NADA"))
        self.assertIn("Sin eventos", text)


class PulsesTest(unittest.TestCase):
    def test_top_chains_order_by_length_and_respect_minimum(self) -> None:
        events = [
            _step(0, "audit", "a", mark="GRANDE"),
            _step(1, "audit", "b", mark="GRANDE"),
            _step(2, "audit", "c", mark="GRANDE"),
            _step(3, "audit", "d", mark="CORTA"),
            _step(4, "audit", "e", mark="CORTA"),
        ]
        pulses = correlate.top_chains(events, minimum=2)
        self.assertEqual([p.correlation_id for p in pulses], ["GRANDE", "CORTA"])
        pulses = correlate.top_chains(events, minimum=3)
        self.assertEqual([p.correlation_id for p in pulses], ["GRANDE"])

    def test_events_without_mark_never_pulse(self) -> None:
        floating = JournalEvent(created_at=_BASE, channel="audit", action="suelta")
        pulses = correlate.top_chains([floating], minimum=1)
        self.assertEqual(pulses, [])


if __name__ == "__main__":
    unittest.main()
