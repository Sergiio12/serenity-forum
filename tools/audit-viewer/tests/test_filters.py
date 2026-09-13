"""Filtros: sintaxis, aplicación y errores explicados."""

from __future__ import annotations

import unittest

from serenity_audit_viewer.filters import FilterError, parse
from serenity_audit_viewer.model import AuditEvent

from .test_model import ROW


def event(**overrides) -> AuditEvent:
    return AuditEvent.from_row({**ROW, **overrides})


class ParseTest(unittest.TestCase):
    def test_empty_expression_matches_everything(self) -> None:
        spec = parse("")
        self.assertTrue(spec.is_empty)
        self.assertTrue(spec.matches(event()))
        self.assertEqual(spec.describe(), "sin filtro")

    def test_actor_and_action_are_substring_matches(self) -> None:
        self.assertTrue(parse("actor:adm").matches(event()))
        self.assertFalse(parse("actor:otro").matches(event()))
        self.assertTrue(parse("action:login").matches(event()))
        self.assertTrue(parse("accion:login_failed").matches(event()))

    def test_category_must_be_known(self) -> None:
        self.assertTrue(parse("category:auth").matches(event()))
        self.assertFalse(parse("category:moderation").matches(event()))
        with self.assertRaises(FilterError):
            parse("category:inventada")

    def test_severity_is_a_threshold(self) -> None:
        self.assertTrue(parse("severity>=warning").matches(event()))
        self.assertFalse(parse("severity>=critical").matches(event()))
        self.assertTrue(parse("severity>=notice").matches(event()))
        with self.assertRaises(FilterError):
            parse("severity>=altísima")

    def test_identifier_is_exact(self) -> None:
        self.assertTrue(parse("id:7").matches(event()))
        self.assertFalse(parse("id:8").matches(event()))
        with self.assertRaises(FilterError):
            parse("id:siete")

    def test_dates_include_the_whole_day_of_until(self) -> None:
        self.assertTrue(parse("since:2026-09-01 until:2026-09-12").matches(event()))
        self.assertFalse(parse("until:2026-09-11").matches(event()))
        self.assertTrue(parse("since:2026-09-12T09:15:00Z").matches(event()))
        self.assertFalse(parse("since:2026-09-12T09:15:01Z").matches(event()))

    def test_free_text_searches_the_three_fields(self) -> None:
        self.assertTrue(parse("rechazadas").matches(event()))
        self.assertTrue(parse('text:"credenciales rechazadas"').matches(event()))
        self.assertFalse(parse("inexistente").matches(event()))

    def test_errors_explain_themselves(self) -> None:
        with self.assertRaises(FilterError) as caught:
            parse('actor:"sin cerrar')
        self.assertIn("entrecomillada", str(caught.exception))

        with self.assertRaises(FilterError):
            parse("since:2026-09-10 until:2026-09-01")

    def test_describe_summarizes_the_filter(self) -> None:
        self.assertEqual(
            parse("actor:admin severity>=warning").describe(),
            "miembro≈admin · gravedad≥warning",
        )


class ApplyTest(unittest.TestCase):
    def test_filter_keeps_the_original_order(self) -> None:
        events = [
            event(id=1, action="register"),
            event(id=2, action="login_failed"),
            event(id=3, action="login_failed"),
        ]
        result = parse("action:failed").apply(events)
        self.assertEqual([item.id for item in result], [2, 3])

    def test_combined_filters_are_intersected(self) -> None:
        events = [event(actor="admin"), event(actor="nube_tinta")]
        self.assertEqual(len(parse("actor:admin action:login").apply(events)), 1)
        self.assertEqual(len(parse("actor:admin actor:nube").apply(events)), 0)


if __name__ == "__main__":
    unittest.main()
