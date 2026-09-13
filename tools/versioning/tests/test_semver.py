"""Pruebas del parseo, orden y saltos de versión."""

from __future__ import annotations

import unittest

from serenity_version.semver import InvalidVersion, Version


class ParseVersionTest(unittest.TestCase):
    """El formato estricto de SemVer 2.0.0."""

    def test_parses_the_three_numbers(self) -> None:
        version = Version.parse("2.13.1")
        self.assertEqual((version.major, version.minor, version.patch), (2, 13, 1))
        self.assertEqual(str(version), "2.13.1")
        self.assertEqual(version.tag_name, "v2.13.1")

    def test_accepts_prerelease_and_build_metadata(self) -> None:
        version = Version.parse("1.0.0-rc.1+build.7")
        self.assertEqual(version.prerelease, "rc.1")
        self.assertEqual(version.build, "build.7")
        self.assertEqual(version.core, (1, 0, 0))

    def test_tolerates_surrounding_spaces(self) -> None:
        self.assertEqual(Version.parse("  2.13.1 "), Version.parse("2.13.1"))

    def test_rejects_malformed_strings(self) -> None:
        for raw in ("2.13", "v2.13.1", "2.13.1.0", "02.1.0", "1.0.0-", "", "dos.trece.uno"):
            with self.subTest(raw=raw), self.assertRaises(InvalidVersion):
                Version.parse(raw)

    def test_is_valid_is_forgiving(self) -> None:
        self.assertTrue(Version.is_valid("1.2.3"))
        self.assertFalse(Version.is_valid("1.2"))


class CompareVersionTest(unittest.TestCase):
    """El orden que manda SemVer, con las pre-releases en su sitio."""

    def test_orders_by_number(self) -> None:
        self.assertLess(Version.parse("1.2.3"), Version.parse("1.2.4"))
        self.assertLess(Version.parse("1.2.9"), Version.parse("1.10.0"))
        self.assertLess(Version.parse("1.9.9"), Version.parse("2.0.0"))

    def test_prerelease_comes_before_the_release(self) -> None:
        self.assertLess(Version.parse("1.0.0-rc.1"), Version.parse("1.0.0"))
        self.assertLess(Version.parse("1.0.0-alpha"), Version.parse("1.0.0-beta"))
        self.assertLess(Version.parse("1.0.0-rc.2"), Version.parse("1.0.0-rc.10"))

    def test_build_metadata_does_not_affect_order(self) -> None:
        self.assertEqual(Version.parse("1.0.0+a"), Version.parse("1.0.0+b"))

    def test_sorting_puts_everything_in_order(self) -> None:
        versions = [Version.parse(raw) for raw in ("2.13.1", "1.0.0", "2.13.0", "2.13.1-rc.1")]
        ordered = sorted(versions)
        self.assertEqual(
            [str(item) for item in ordered],
            ["1.0.0", "2.13.0", "2.13.1-rc.1", "2.13.1"],
        )
        self.assertEqual(len(set(versions)), 4)


class BumpVersionTest(unittest.TestCase):
    """Cada salto sube su cifra, resetea las de abajo y limpia el sufijo."""

    def test_each_kind_resets_the_lower_numbers(self) -> None:
        self.assertEqual(str(Version.parse("2.13.1").bump("patch")), "2.13.2")
        self.assertEqual(str(Version.parse("2.13.1").bump("minor")), "2.14.0")
        self.assertEqual(str(Version.parse("2.13.1").bump("major")), "3.0.0")

    def test_bumping_clears_the_prerelease(self) -> None:
        self.assertEqual(str(Version.parse("2.14.0-rc.3").bump("patch")), "2.14.1")
        self.assertEqual(str(Version.parse("2.14.0-rc.3").bump("minor")), "2.15.0")
        self.assertEqual(str(Version.parse("2.14.0-rc.3").bump("major")), "3.0.0")

    def test_unknown_kind_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            Version.parse("1.0.0").bump("epic")


if __name__ == "__main__":
    unittest.main()
