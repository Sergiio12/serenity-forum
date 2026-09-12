"""Anonimización de datos personales."""

from __future__ import annotations

import unittest

from serenity_audit_viewer.redact import RULES, hits, redact_text


class RedactTest(unittest.TestCase):
    def test_masks_emails(self) -> None:
        self.assertEqual(
            redact_text("Correo de ana.perez+foro@ejemplo.org recibido."),
            "Correo de <correo> recibido.",
        )

    def test_masks_ipv4_and_ipv6(self) -> None:
        self.assertEqual(redact_text("desde 203.0.113.24"), "desde <ip>")
        self.assertEqual(redact_text("desde 2001:db8::1"), "desde <ip>")

    def test_masks_invite_codes_and_tokens(self) -> None:
        self.assertEqual(redact_text("Invitación ABCD-2345-KLMN"), "Invitación <código>")
        self.assertIn("<token>", redact_text("Bearer abcdefghijklmnop123456"))

    def test_masks_long_digit_runs(self) -> None:
        self.assertEqual(redact_text("teléfono 612345678"), "teléfono <número>")
        self.assertEqual(redact_text("id 42"), "id 42")

    def test_keeps_the_meaning_of_the_message(self) -> None:
        text = "Intento de acceso con credenciales rechazadas desde 203.0.113.24."
        self.assertEqual(
            redact_text(text),
            "Intento de acceso con credenciales rechazadas desde <ip>.",
        )

    def test_empty_text_is_returned_as_is(self) -> None:
        self.assertEqual(redact_text(""), "")

    def test_every_rule_has_a_reason(self) -> None:
        for rule in RULES:
            with self.subTest(rule=rule.name):
                self.assertTrue(rule.why)
                self.assertTrue(rule.replacement.startswith("<"))


class HitsTest(unittest.TestCase):
    def test_reports_what_would_be_masked(self) -> None:
        found = hits("ana@ejemplo.org desde 203.0.113.24 con ABCD-2345-KLMN")
        self.assertEqual([hit.rule for hit in found], ["correo", "ip", "codigo_invitacion"])
        self.assertEqual(str(found[0]), "correo: ana@ejemplo.org")

    def test_clean_text_has_no_hits(self) -> None:
        self.assertEqual(hits("Acceso rechazado por credenciales inválidas."), [])
        self.assertEqual(hits(""), [])


if __name__ == "__main__":
    unittest.main()
