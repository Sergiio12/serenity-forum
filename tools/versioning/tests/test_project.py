"""Pruebas de la lectura/escritura de la versión en los cinco sitios."""

from __future__ import annotations

import datetime as dt
import json
import shutil
import tempfile
import unittest
from pathlib import Path

from serenity_version.project import Project, ProjectError
from serenity_version.semver import Version

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "mini-repo"


class ProjectTestCase(unittest.TestCase):
    """Copia el repositorio en miniatura a un directorio temporal por prueba."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / "mini-repo"
        shutil.copytree(FIXTURE, self.root)
        self.project = Project(self.root)

    def tearDown(self) -> None:
        self.tmp.cleanup()


class ReadVersionTest(ProjectTestCase):
    def test_pom_version_ignores_the_parent_version(self) -> None:
        self.assertEqual(self.project.pom_version(), Version.parse("2.13.1"))

    def test_reads_npm_and_lockfile(self) -> None:
        self.assertEqual(self.project.package_version(), Version.parse("2.13.1"))
        self.assertEqual(
            self.project.package_version("apps/web-angular/package-lock.json"),
            Version.parse("2.13.1"),
        )

    def test_reads_the_readme_badge(self) -> None:
        self.assertEqual(self.project.readme_version(), Version.parse("2.13.1"))

    def test_locate_walks_up_to_the_root(self) -> None:
        found = Project.locate(self.root / "apps" / "api-java")
        self.assertEqual(found.root, self.root.resolve())

    def test_locate_fails_outside_the_repository(self) -> None:
        with tempfile.TemporaryDirectory() as lonely, self.assertRaises(ProjectError):
            Project.locate(Path(lonely))

    def test_empty_badge_is_reported_as_missing(self) -> None:
        readme = self.root / "README.md"
        readme.write_text("# Sin insignia\n", encoding="utf-8")
        self.assertIsNone(self.project.readme_version())


class CheckVersionTest(ProjectTestCase):
    def test_consistent_repository_has_no_errors(self) -> None:
        problems = [problem for problem in self.project.check() if problem.is_error]
        self.assertEqual(problems, [])

    def test_detects_drift_in_any_location(self) -> None:
        package = self.root / "apps" / "web-angular" / "package.json"
        data = json.loads(package.read_text(encoding="utf-8"))
        data["version"] = "2.12.0"
        package.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")

        messages = [str(problem) for problem in self.project.check()]
        self.assertTrue(any("package.json" in message and "2.12.0" in message for message in messages))

    def test_warns_about_an_empty_release_entry(self) -> None:
        changelog = self.root / "CHANGELOG.md"
        changelog.write_text(
            "# Changelog\n\n## [2.13.1] — 2026-09-10\n\n## [2.13.0] — 2026-09-09\n\nAlgo.\n",
            encoding="utf-8",
        )
        problems = self.project.check()
        self.assertTrue(any(problem.level == "warning" and "vacía" in problem.message for problem in problems))
        self.assertFalse(any(problem.is_error for problem in problems))

    def test_compares_against_the_latest_tag(self) -> None:
        ahead = self.project.check(latest_tag="v2.12.0")
        self.assertTrue(any(problem.level == "warning" for problem in ahead))

        behind = self.project.check(latest_tag="v3.0.0")
        self.assertTrue(any(problem.is_error and problem.location == "git" for problem in behind))

        same = self.project.check(latest_tag="v2.13.1")
        self.assertEqual([problem for problem in same if problem.location == "git"], [])

    def test_require_ahead_demands_a_new_version(self) -> None:
        """La regla de la CI: con código nuevo, la versión no puede quedarse igual."""
        same = self.project.check(latest_tag="v2.13.1", require_ahead=True)
        self.assertTrue(any(problem.is_error and problem.location == "git" for problem in same))

        ahead = self.project.check(latest_tag="v2.12.0", require_ahead=True)
        # Subir la versión es lo correcto: ni error ni aviso por estar sin publicar.
        self.assertEqual([problem for problem in ahead if problem.location == "git"], [])

        behind = self.project.check(latest_tag="v3.0.0", require_ahead=True)
        self.assertTrue(any(problem.is_error and problem.location == "git" for problem in behind))


class ApplyVersionTest(ProjectTestCase):
    def test_writes_every_location_at_once(self) -> None:
        written = self.project.apply(
            Version.parse("2.14.0"), date=dt.date(2026, 9, 12), summary="Herramientas del repositorio."
        )
        self.assertEqual(
            set(written),
            {
                "apps/api-java/pom.xml",
                "apps/web-angular/package.json",
                "apps/web-angular/package-lock.json",
                "CHANGELOG.md",
                "README.md",
            },
        )

        versions = self.project.versions()
        self.assertEqual(set(map(str, versions.values())), {"2.14.0"})
        self.assertEqual(self.project.check(), [])
        self.assertEqual(
            self.project.changelog().current_version(), Version.parse("2.14.0")
        )
        self.assertIn("Herramientas del repositorio.", self.project.changelog().notes())

    def test_pom_keeps_the_parent_version_untouched(self) -> None:
        self.project.apply(Version.parse("3.0.0"), date=dt.date(2026, 9, 12), changelog_entry=False)
        pom = (self.root / "apps" / "api-java" / "pom.xml").read_text(encoding="utf-8")
        self.assertIn("<artifactId>spring-boot-starter-parent</artifactId>", pom)
        self.assertIn("<version>3.5.4</version>", pom)
        self.assertIn("<version>3.0.0</version>", pom)

    def test_package_json_keeps_its_shaping(self) -> None:
        self.project.apply(Version.parse("2.14.0"), date=dt.date(2026, 9, 12), changelog_entry=False)
        package = json.loads((self.root / "apps" / "web-angular" / "package.json").read_text(encoding="utf-8"))
        self.assertEqual(package["version"], "2.14.0")
        self.assertEqual(package["scripts"]["build"], "ng build")
        self.assertIn("serenity-forum-web-angular", package["name"])

        lock = json.loads(
            (self.root / "apps" / "web-angular" / "package-lock.json").read_text(encoding="utf-8")
        )
        self.assertEqual(lock["version"], "2.14.0")
        self.assertEqual(lock["packages"][""]["version"], "2.14.0")

    def test_badge_is_updated_in_place(self) -> None:
        self.project.apply(Version.parse("2.14.0"), date=dt.date(2026, 9, 12), changelog_entry=False)
        readme = (self.root / "README.md").read_text(encoding="utf-8")
        self.assertIn("version-2.14.0-blue", readme)
        self.assertIn("ci.yml/badge.svg", readme)

    def test_changelog_entry_can_be_skipped(self) -> None:
        self.project.apply(Version.parse("2.14.0"), date=dt.date(2026, 9, 12), changelog_entry=False)
        self.assertIsNone(self.project.changelog().find("2.14.0"))

    def test_apply_reports_the_sites_it_touched(self) -> None:
        self.project.apply(Version.parse("2.14.0"), date=dt.date(2026, 9, 12), changelog_entry=False)
        again = self.project.apply(
            Version.parse("2.14.0"), date=dt.date(2026, 9, 12), changelog_entry=False
        )
        self.assertEqual(set(again), set(written_sites()))


def written_sites() -> list[str]:
    """Los sitios que ``apply`` informa siempre, aunque el valor ya estuviera puesto."""
    return [
        "apps/api-java/pom.xml",
        "apps/web-angular/package.json",
        "apps/web-angular/package-lock.json",
        "README.md",
    ]


if __name__ == "__main__":
    unittest.main()
