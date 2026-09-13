"""Pruebas de la política: umbral, aceptados, motivos y caducidad."""

from __future__ import annotations

import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path

from serenity_deps_audit.model import Advisory
from serenity_deps_audit.policy import Policy, PolicyError

TODAY = dt.date(2026, 9, 12)


def advisory(identifier: str, severity: str = "high", package: str = "paquete") -> Advisory:
    return Advisory(identifier=identifier, package=package, severity=severity, title="algo")


def policy_file(payload: dict) -> Path:
    folder = tempfile.mkdtemp()
    path = Path(folder) / "politica.json"
    path.write_text(json.dumps(payload), encoding="utf-8")
    return path


class LoadTest(unittest.TestCase):
    def test_minimal_policy(self) -> None:
        policy = Policy.load(policy_file({}))
        self.assertEqual(policy.fail_at, "high")
        self.assertEqual(policy.accepted, {})
        self.assertIsNone(policy.review_by)

    def test_reads_threshold_and_groups(self) -> None:
        policy = Policy.load(
            policy_file(
                {
                    "fail-at": "critical",
                    "accepted": [
                        {
                            "reason": "es una herramienta de desarrollo",
                            "review-by": "2027-01-01",
                            "advisories": ["GHSA-1", "GHSA-2"],
                        }
                    ],
                }
            )
        )
        self.assertEqual(policy.fail_at, "critical")
        self.assertEqual(sorted(policy.accepted), ["GHSA-1", "GHSA-2"])
        self.assertEqual(policy.accepted["GHSA-1"].review_by, dt.date(2027, 1, 1))
        self.assertEqual(policy.accepted["GHSA-1"].reason, "es una herramienta de desarrollo")

    def test_group_without_reason_is_rejected(self) -> None:
        path = policy_file({"accepted": [{"advisories": ["GHSA-1"]}]})
        with self.assertRaises(PolicyError):
            Policy.load(path)

    def test_group_without_advisories_is_rejected(self) -> None:
        path = policy_file({"accepted": [{"reason": "porque sí"}]})
        with self.assertRaises(PolicyError):
            Policy.load(path)

    def test_unknown_threshold_is_rejected(self) -> None:
        with self.assertRaises(PolicyError):
            Policy.load(policy_file({"fail-at": "altísimo"}))

    def test_bad_date_is_rejected(self) -> None:
        path = policy_file({"accepted": [{"reason": "x", "review-by": "el año que viene", "advisories": ["GHSA-1"]}]})
        with self.assertRaises(PolicyError):
            Policy.load(path)

    def test_missing_file_explains_itself(self) -> None:
        with self.assertRaises(PolicyError):
            Policy.load("/no/existe/politica.json")


class EvaluateTest(unittest.TestCase):
    def test_blocks_only_at_or_above_the_threshold(self) -> None:
        policy = Policy(fail_at="high")
        result = policy.evaluate(
            [advisory("GHSA-CRIT", "critical"), advisory("GHSA-HIGH"), advisory("GHSA-MOD", "moderate")],
            TODAY,
        )
        self.assertEqual([a.identifier for a in result.blocking], ["GHSA-CRIT", "GHSA-HIGH"])
        self.assertEqual([a.identifier for a in result.below], ["GHSA-MOD"])
        self.assertFalse(result.ok)

    def test_accepted_does_not_block_and_keeps_the_reason(self) -> None:
        policy = Policy(fail_at="low", accepted={"GHSA-X": _accepted("solo afecta a las herramientas de compilación")})
        result = policy.evaluate([advisory("GHSA-X")], TODAY)
        self.assertTrue(result.ok)
        self.assertEqual(len(result.accepted), 1)
        self.assertIn("herramientas", result.accepted[0][1].reason)

    def test_accepted_with_expired_review_blocks(self) -> None:
        policy = Policy(fail_at="low", accepted={"GHSA-X": _accepted("pendiente de actualizar", dt.date(2026, 9, 11))})
        result = policy.evaluate([advisory("GHSA-X")], TODAY)
        self.assertFalse(result.ok)
        self.assertEqual([a.identifier for a, _ in result.expired], ["GHSA-X"])
        self.assertFalse(result.ok)

    def test_accepted_still_valid_on_the_last_day(self) -> None:
        policy = Policy(fail_at="low", accepted={"GHSA-X": _accepted("caduca hoy", TODAY)})
        self.assertTrue(policy.evaluate([advisory("GHSA-X")], TODAY).ok)

    def test_stale_accepted_is_reported_but_does_not_block(self) -> None:
        policy = Policy(fail_at="high", accepted={"GHSA-VIEJO": _accepted("ya no aplica")})
        result = policy.evaluate([], TODAY)
        self.assertTrue(result.ok)
        self.assertEqual(result.stale, ["GHSA-VIEJO"])

    def test_stale_accepted_with_expired_review_blocks(self) -> None:
        policy = Policy(fail_at="high", accepted={"GHSA-VIEJO": _accepted("x", dt.date(2026, 1, 1))})
        result = policy.evaluate([], TODAY)
        self.assertFalse(result.ok)
        self.assertEqual(result.stale_expired, ["GHSA-VIEJO"])

    def test_expired_policy_blocks_even_with_a_clean_report(self) -> None:
        policy = Policy(fail_at="high", review_by=dt.date(2026, 9, 1))
        result = policy.evaluate([], TODAY)
        self.assertFalse(result.ok)
        self.assertTrue(result.policy_expired)

    def test_policy_without_date_never_expires(self) -> None:
        result = Policy(fail_at="critical").evaluate([], TODAY)
        self.assertTrue(result.ok)
        self.assertFalse(result.policy_expired)


def _accepted(reason: str, review_by: dt.date | None = None):
    from serenity_deps_audit.policy import Accepted

    return Accepted(reason=reason, review_by=review_by)


if __name__ == "__main__":
    unittest.main()
