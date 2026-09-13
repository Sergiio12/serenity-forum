"""Pruebas de la línea de órdenes, de punta a punta sobre el repositorio de prueba."""

from __future__ import annotations

import contextlib
import io
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from serenity_version.cli import main

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "mini-repo"


class CliTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / "mini-repo"
        shutil.copytree(FIXTURE, self.root)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def run_cli(self, *args: str) -> tuple[int, str]:
        """Ejecuta la herramienta y devuelve (código de salida, salida estándar)."""
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = main(["--root", str(self.root), *args])
        return code, out.getvalue()


class ShowCommandTest(CliTestCase):
    def test_show_lists_the_version_and_every_location(self) -> None:
        code, output = self.run_cli("show")
        self.assertEqual(code, 0)
        self.assertIn("2.13.1", output)
        for location in (
            "apps/api-java/pom.xml",
            "apps/web-angular/package.json",
            "apps/web-angular/package-lock.json",
            "CHANGELOG.md",
            "README.md",
        ):
            self.assertIn(location, output)

    def test_show_can_speak_json(self) -> None:
        code, output = self.run_cli("--format", "json", "show")
        payload = json.loads(output)
        self.assertEqual(code, 0)
        self.assertEqual(payload["version"], "2.13.1")
        self.assertEqual(payload["locations"]["README.md"], "2.13.1")


class CheckCommandTest(CliTestCase):
    def test_check_passes_when_everything_agrees(self) -> None:
        code, output = self.run_cli("check")
        self.assertEqual(code, 0)
        self.assertIn("✔", output)

    def test_check_fails_and_points_at_the_offender(self) -> None:
        package = self.root / "apps" / "web-angular" / "package.json"
        package.write_text(package.read_text(encoding="utf-8").replace("2.13.1", "2.9.0"), encoding="utf-8")

        code, output = self.run_cli("check")
        self.assertEqual(code, 1)
        self.assertIn("package.json", output)
        self.assertIn("2.9.0", output)

    def test_check_emits_github_annotations(self) -> None:
        (self.root / "CHANGELOG.md").write_text("# Changelog\n", encoding="utf-8")
        code, output = self.run_cli("--format", "github", "check")
        self.assertEqual(code, 1)
        self.assertIn("::error file=", output)

    def test_check_require_ahead_needs_a_repository(self) -> None:
        code, _ = self.run_cli("check", "--require-ahead")
        self.assertEqual(code, 2)

    def test_check_require_ahead_fails_when_the_version_is_the_published_one(self) -> None:
        """La regla que vigila la CI: código nuevo, versión nueva."""
        subprocess.run(["git", "init", "--quiet"], cwd=self.root, check=True)
        subprocess.run(["git", "add", "-A"], cwd=self.root, check=True)
        subprocess.run(
            ["git", "-c", "user.email=t@t.local", "-c", "user.name=prueba", "commit", "-qm", "base"],
            cwd=self.root,
            check=True,
        )
        subprocess.run(["git", "tag", "v2.13.1"], cwd=self.root, check=True)

        code, output = self.run_cli("check", "--require-ahead")
        self.assertEqual(code, 1)
        self.assertIn("sigue siendo la", output)

        # Y con la versión subida, la comprobación pasa.
        (self.root / "CHANGELOG.md").write_text(
            "# Changelog\n\n## [2.13.2] — 2026-09-12\n\nCambio.\n\n"
            "## [2.13.1] — 2026-09-10\n\nArreglo del arnés de pruebas.\n",
            encoding="utf-8",
        )
        for path, old in (
            (self.root / "apps/api-java/pom.xml", "<version>2.13.1</version>"),
            (self.root / "apps/web-angular/package.json", "\"version\": \"2.13.1\""),
            (self.root / "apps/web-angular/package-lock.json", "\"version\": \"2.13.1\""),
            (self.root / "README.md", "badge/version-2.13.1-"),
        ):
            path.write_text(path.read_text(encoding="utf-8").replace(old, old.replace("2.13.1", "2.13.2")), encoding="utf-8")
        code, output = self.run_cli("check", "--require-ahead")
        self.assertEqual(code, 0)
        self.assertIn("✔", output)

    def test_check_json_reports_every_problem(self) -> None:
        (self.root / "CHANGELOG.md").write_text("# Changelog\n", encoding="utf-8")
        code, output = self.run_cli("--format", "json", "check")
        payload = json.loads(output)
        self.assertEqual(code, 1)
        self.assertFalse(payload["ok"])
        self.assertTrue(payload["problems"])


class BumpCommandTest(CliTestCase):
    def test_next_does_not_write_anything(self) -> None:
        before = (self.root / "apps" / "api-java" / "pom.xml").read_text(encoding="utf-8")
        code, output = self.run_cli("next", "minor")
        self.assertEqual(code, 0)
        self.assertIn("2.14.0", output)
        self.assertEqual((self.root / "apps" / "api-java" / "pom.xml").read_text(encoding="utf-8"), before)

    def test_dry_run_explains_and_leaves_the_tree_clean(self) -> None:
        code, output = self.run_cli("bump", "patch", "--dry-run")
        self.assertEqual(code, 0)
        self.assertIn("2.13.2", output)
        self.assertIn("Se escribirían", output)
        code, _ = self.run_cli("check")
        self.assertEqual(code, 0)

    def test_bump_writes_the_new_version_everywhere(self) -> None:
        code, output = self.run_cli(
            "bump", "minor", "--date", "2026-09-12", "--summary", "Herramientas del repositorio."
        )
        self.assertEqual(code, 0)
        self.assertIn("2.14.0", output)

        code, _ = self.run_cli("check")
        self.assertEqual(code, 0)

        changelog = (self.root / "CHANGELOG.md").read_text(encoding="utf-8")
        self.assertIn("## [2.14.0] — 2026-09-12", changelog)
        self.assertIn("Herramientas del repositorio.", changelog)
        self.assertLess(changelog.index("2.14.0"), changelog.index("2.13.1"))

    def test_bump_refuses_to_repeat_a_published_version(self) -> None:
        (self.root / "CHANGELOG.md").write_text(
            "# Changelog\n\n## [2.13.2] — 2026-09-10\n\nYa publicada.\n", encoding="utf-8"
        )
        code, _ = self.run_cli("bump", "patch")
        self.assertEqual(code, 2)

    def test_bump_with_tag_needs_a_repository(self) -> None:
        code, _ = self.run_cli("bump", "patch", "--tag")
        self.assertEqual(code, 2)


class NotesCommandTest(CliTestCase):
    def test_notes_prints_the_body_of_the_latest_version(self) -> None:
        code, output = self.run_cli("notes")
        self.assertEqual(code, 0)
        self.assertIn("Arreglo del arnés de pruebas.", output)
        self.assertNotIn("Página de miembro.", output)

    def test_notes_accepts_an_explicit_version(self) -> None:
        code, output = self.run_cli("notes", "2.13.0")
        self.assertEqual(code, 0)
        self.assertIn("Página de miembro.", output)

    def test_notes_can_be_written_to_a_file(self) -> None:
        target = Path(self.tmp.name) / "notas.md"
        code, output = self.run_cli("notes", "--out", str(target))
        self.assertEqual(code, 0)
        self.assertIn("Notas escritas", output)
        self.assertIn("Arreglo del arnés de pruebas.", target.read_text(encoding="utf-8"))

    def test_unknown_version_fails_cleanly(self) -> None:
        code, _ = self.run_cli("notes", "9.9.9")
        self.assertEqual(code, 2)


class TagCommandTest(CliTestCase):
    def test_tag_requires_git(self) -> None:
        code, _ = self.run_cli("tag")
        self.assertEqual(code, 2)


if __name__ == "__main__":
    unittest.main()
