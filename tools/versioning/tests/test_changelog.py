"""Pruebas del parseo y la escritura del CHANGELOG."""

from __future__ import annotations

import datetime as dt
import unittest

from serenity_version.changelog import Changelog, ChangelogError, format_heading
from serenity_version.semver import Version

SAMPLE = """# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [2.13.1] — 2026-09-10

Arreglo del arnés de pruebas.

### Corregido

- El job de E2E repite ahora el fallo como anotación.

## [2.13.0] — 2026-09-09

Página de miembro.
"""


class ParseChangelogTest(unittest.TestCase):
    def setUp(self) -> None:
        self.changelog = Changelog(SAMPLE)

    def test_reads_every_release_in_order(self) -> None:
        self.assertEqual([release.label for release in self.changelog.releases], ["2.13.1", "2.13.0"])

    def test_knows_the_current_version(self) -> None:
        self.assertEqual(self.changelog.current_version(), Version.parse("2.13.1"))

    def test_extracts_the_body_of_a_release(self) -> None:
        notes = self.changelog.notes()
        self.assertIn("Arreglo del arnés de pruebas.", notes)
        self.assertIn("### Corregido", notes)
        self.assertNotIn("2.13.0", notes)

    def test_notes_of_an_unknown_version_raise(self) -> None:
        with self.assertRaises(ChangelogError):
            self.changelog.notes("9.9.9")

    def test_unreleased_section_has_no_version(self) -> None:
        changelog = Changelog("# Changelog\n\n## [Unreleased]\n\n- Algo en curso.\n")
        self.assertIsNone(changelog.current_version())
        self.assertTrue(changelog.releases[0].is_unreleased)
        self.assertEqual(changelog.releases[0].body, "- Algo en curso.")

    def test_heading_format_is_canonical(self) -> None:
        self.assertEqual(
            format_heading(Version.parse("3.0.0"), dt.date(2026, 9, 12)),
            "## [3.0.0] — 2026-09-12",
        )
        self.assertEqual(format_heading("Unreleased", dt.date(2026, 9, 12)), "## [Unreleased]")


class ProblemsTest(unittest.TestCase):
    def test_clean_changelog_has_no_problems(self) -> None:
        self.assertEqual(Changelog(SAMPLE).problems(), [])

    def test_detects_duplicates_and_desorden(self) -> None:
        text = SAMPLE.replace("## [2.13.0] — 2026-09-09", "## [2.13.1] — 2026-09-01")
        problems = Changelog(text).problems()
        self.assertTrue(any("dos veces" in problem for problem in problems))

    def test_detects_missing_date_and_bad_labels(self) -> None:
        text = "# Changelog\n\n## [2.0.0]\n\nSin fecha.\n\n## [v1.0.0] — 2026-01-01\n\nEtiqueta inválida.\n"
        problems = Changelog(text).problems()
        self.assertTrue(any("falta la fecha" in problem for problem in problems))
        self.assertTrue(any("no es una versión SemVer" in problem for problem in problems))

    def test_detects_entries_out_of_order(self) -> None:
        text = SAMPLE.replace("## [2.13.1] — 2026-09-10", "## [2.13.1] — 2026-08-01")
        self.assertTrue(any("más nueva a más antigua" in problem for problem in Changelog(text).problems()))

    def test_detects_version_going_backwards(self) -> None:
        text = "# Changelog\n\n## [2.0.0] — 2026-01-02\n\nNueva.\n\n## [3.0.0] — 2026-01-01\n\nVieja.\n"
        self.assertTrue(any("orden de versiones" in problem for problem in Changelog(text).problems()))


class InsertReleaseTest(unittest.TestCase):
    def test_new_entry_goes_on_top_without_rewriting_history(self) -> None:
        updated = Changelog(SAMPLE).insert(Version.parse("2.14.0"), dt.date(2026, 9, 12), summary="Herramientas.")
        self.assertTrue(updated.text.startswith("# Changelog"))
        self.assertLess(updated.text.index("## [2.14.0] — 2026-09-12"), updated.text.index("## [2.13.1]"))
        self.assertIn("- El job de E2E repite ahora el fallo como anotación.", updated.text)
        self.assertEqual(updated.problems(), [])

    def test_insert_keeps_unreleased_on_top(self) -> None:
        text = "# Changelog\n\n## [Unreleased]\n\n- En curso.\n\n## [1.0.0] — 2026-01-01\n\nPrimera.\n"
        updated = Changelog(text).insert(Version.parse("1.0.1"), dt.date(2026, 1, 2))
        self.assertLess(updated.text.index("[Unreleased]"), updated.text.index("## [1.0.1]"))
        self.assertLess(updated.text.index("## [1.0.1]"), updated.text.index("## [1.0.0]"))

    def test_insert_into_a_bare_changelog(self) -> None:
        updated = Changelog("# Changelog\n").insert(Version.parse("1.0.0"), dt.date(2026, 1, 1))
        self.assertIn("## [1.0.0] — 2026-01-01", updated.text)
        self.assertEqual(updated.current_version(), Version.parse("1.0.0"))

    def test_refuses_to_repeat_a_version(self) -> None:
        with self.assertRaises(ChangelogError):
            Changelog(SAMPLE).insert(Version.parse("2.13.1"), dt.date(2026, 9, 12))

    def test_summary_and_body_are_written(self) -> None:
        updated = Changelog("# Changelog\n").insert(
            Version.parse("1.0.0"), dt.date(2026, 1, 1), summary="Resumen.", body="### Añadido\n\n- Algo."
        )
        self.assertIn("Resumen.", updated.text)
        self.assertIn("- Algo.", updated.text)
        self.assertEqual(updated.notes(), "Resumen.\n\n### Añadido\n\n- Algo.")


if __name__ == "__main__":
    unittest.main()
