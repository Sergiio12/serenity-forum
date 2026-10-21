"""Cada frente del doctor sobre árboles temporales controlados."""

import tempfile
import unittest
from pathlib import Path

from serenity_doctor import checks, model
from serenity_doctor.model import Status


class EnvTest(unittest.TestCase):
    def test_version_finding_ok_when_major_reaches_floor(self) -> None:
        finding = checks._version_finding("java", 'openjdk version "21.0.5" 2025-10-21',
                                          21, "Java", "x", "java")
        self.assertEqual(finding.status, Status.OK)

    def test_version_finding_warns_when_output_is_garbage(self) -> None:
        finding = checks._version_finding(
            "node", "hablar con el vacío", 22, "Node.js", "x", "node")
        self.assertEqual(finding.status, Status.WARN)

    def test_version_finding_fails_without_command_or_old_major(self) -> None:
        missing = checks._version_finding("java", None, 21, "Java", "instala esto", "java")
        self.assertEqual(missing.status, Status.FAIL)
        old = checks._version_finding("node", "v20.1.0", 22, "Node.js", "x", "node")
        self.assertEqual(old.status, Status.FAIL)

    def test_environment_section_covers_the_four_tools(self) -> None:
        section = checks.check_environment()
        self.assertEqual(len(section.findings), 4)  # java, node, npm, python
        python = section.findings[-1]
        self.assertEqual(python.status, Status.OK)  # el intérprete corre >= 3.10 sí o sí


class MigrationsTest(unittest.TestCase):
    def _folder(self, names: list[str], postgres: list[str] | None = None) -> Path:
        folder = Path(tempfile.mkdtemp())
        migration = folder / "apps/api-java/src/main/resources/db/migration"
        migration.mkdir(parents=True)
        for name in names:
            (migration / name).write_text("-- demo\n", encoding="utf-8")
        if postgres is not None:
            mirror = migration.with_name("migration-postgres")
            mirror.mkdir()
            for name in postgres:
                (mirror / name).write_text("-- demo pg\n", encoding="utf-8")
        return folder

    def test_postgres_mirror_must_hold_the_same_names(self) -> None:
        same = checks.check_migrations(self._folder(["V1__base.sql", "V2__mas.sql"],
                                                    postgres=["V1__base.sql", "V2__mas.sql"]))
        self.assertEqual(same.worst, Status.OK)
        self.assertIn("refleja las 2", same.findings[-1].detail)
        short = checks.check_migrations(self._folder(["V1__base.sql", "V2__mas.sql"],
                                                     postgres=["V1__base.sql"]))
        self.assertEqual(short.worst, Status.FAIL)
        self.assertIn("V2__mas.sql", short.findings[-1].detail)
        absent = checks.check_migrations(self._folder(["V1__base.sql"]))
        self.assertEqual(absent.findings[-1].status, Status.FAIL)
        self.assertIn("migration-postgres", absent.findings[-1].detail)

    def test_closed_sequence_is_ok(self) -> None:
        names = ["V1__base.sql", "V2__mas.sql", "V3__ultima.sql"]
        section = checks.check_migrations(self._folder(names, postgres=names))
        self.assertEqual(section.worst, Status.OK)
        self.assertIn("V1…V3", section.findings[0].detail)

    def test_gap_is_fail_and_names_the_missing(self) -> None:
        folder = self._folder(["V1__base.sql", "V3__ultima.sql"])
        section = checks.check_migrations(folder)
        self.assertEqual(section.worst, Status.FAIL)
        self.assertIn("V2", section.findings[0].detail)

    def test_duplicate_is_fail_and_odd_name_warns(self) -> None:
        folder = self._folder(["V1__base.sql", "V1__otro.sql", "cosa-rara.sql"])
        section = checks.check_migrations(folder)
        statuses = [f.status for f in section.findings]
        self.assertIn(Status.FAIL, statuses)
        self.assertIn(Status.WARN, statuses)

    def test_missing_folder_is_fail_with_remedy(self) -> None:
        folder = Path(tempfile.mkdtemp())
        section = checks.check_migrations(folder)
        self.assertEqual(section.worst, Status.FAIL)
        self.assertIn("--repo", section.findings[0].remedy or "")


class OfflineBundleTest(unittest.TestCase):
    _POM = """<project>
  <dependencies>
    <dependency><groupId>org.postgresql</groupId><artifactId>postgresql</artifactId>
      <scope>runtime</scope></dependency>
    <dependency>
      <groupId>com.h2database</groupId>
      <artifactId>h2</artifactId>
    </dependency>
  </dependencies>
  <build><plugins><plugin><dependencies>
    <dependency><artifactId>no-cuenta</artifactId></dependency>
  </dependencies></plugin></plugins></build>
</project>
"""

    def _repo(self) -> Path:
        folder = Path(tempfile.mkdtemp())
        pom = folder / "apps/api-java/pom.xml"
        pom.parent.mkdir(parents=True)
        pom.write_text(self._POM, encoding="utf-8")
        return folder

    def test_reads_only_the_direct_dependencies(self) -> None:
        self.assertEqual(checks.pom_artifacts(self._repo() / "apps/api-java/pom.xml"),
                         ["postgresql", "h2"])

    def test_without_bundle_is_only_informative(self) -> None:
        section = checks.check_offline_bundle(self._repo(), Path(tempfile.mkdtemp()) / "nada")
        self.assertEqual(section.worst, Status.INFO)

    def test_stale_bundle_names_what_it_lacks(self) -> None:
        libs = Path(tempfile.mkdtemp())
        (libs / "h2-2.3.232.jar").write_bytes(b"")
        section = checks.check_offline_bundle(self._repo(), libs)
        self.assertEqual(section.worst, Status.FAIL)
        self.assertIn("postgresql", section.findings[0].detail)
        self.assertIn("deps-cache", section.findings[0].remedy or "")
        (libs / "postgresql-42.7.7.jar").write_bytes(b"")
        self.assertEqual(checks.check_offline_bundle(self._repo(), libs).worst, Status.OK)


class ConfigTest(unittest.TestCase):
    def _repo_with_yml(self, text: str) -> Path:
        folder = Path(tempfile.mkdtemp())
        target = folder / "apps/api-java/src/main/resources/application.yml"
        target.parent.mkdir(parents=True)
        target.write_text(text, encoding="utf-8")
        return folder

    def _healthy_yml(self, secret: str) -> str:
        keys = "\n".join(f"  {key.rsplit('.', 1)[-1]}: 10" for key, _why in checks._EXPECTED_KEYS)
        return f"serenity:\n  jwt:\n    secret: {secret}\n    expiration-minutes: 60\n{keys}\n"

    def test_missing_config_is_fail(self) -> None:
        section = checks.check_config(Path(tempfile.mkdtemp()))
        self.assertEqual(section.worst, Status.FAIL)

    def test_healthy_config_passes_secret(self) -> None:
        folder = self._repo_with_yml(self._healthy_yml("s" * 48))
        section = checks.check_config(folder)
        secrets = [f for f in section.findings if "secret" in f.name]
        self.assertEqual(len(secrets), 1)
        self.assertEqual(secrets[0].status, Status.OK)

    def test_weak_secret_fails_with_remedy(self) -> None:
        folder = self._repo_with_yml(self._healthy_yml("clave-de-prueba"))
        section = checks.check_config(folder)
        weak = [f for f in section.findings if f.name == "jwt.secret"]
        self.assertEqual(weak[0].status, Status.FAIL)
        self.assertIn("variable de entorno", weak[0].remedy or "")


class ArtifactsTest(unittest.TestCase):
    def test_empty_repo_reports_where_to_build(self) -> None:
        folder = Path(tempfile.mkdtemp())
        (folder / "apps/web-angular").mkdir(parents=True)
        section = checks.check_build_artifacts(folder)
        warn = [f for f in section.findings if f.name == "node_modules"]
        self.assertEqual(warn[0].status, Status.WARN)
        self.assertIn("npm ci", warn[0].remedy or "")

    def test_present_node_modules_is_ok(self) -> None:
        folder = Path(tempfile.mkdtemp())
        (folder / "apps/web-angular/node_modules").mkdir(parents=True)
        section = checks.check_build_artifacts(folder)
        entry = [f for f in section.findings if f.name == "node_modules"]
        self.assertEqual(entry[0].status, Status.OK)


class ModelTest(unittest.TestCase):
    def test_worse_picks_the_stronger_side(self) -> None:
        self.assertEqual(Status.INFO.worse(Status.WARN), Status.WARN)
        self.assertEqual(Status.FAIL.worse(Status.OK), Status.FAIL)

    def test_worst_of_sections(self) -> None:
        sections = [
            model.Section(title="a", findings=[model.Finding.ok("x", "bien")]),
            model.Section(title="b", findings=[model.Finding.fail("y", "mal", "arreglo")]),
        ]
        self.assertEqual(model.worst_of(sections), Status.FAIL)

    def test_render_text_marks_findings_and_verdict(self) -> None:
        sections = [model.Section(title="env", findings=[model.Finding.ok("java", "21")])]
        text = model.render_text(sections, Status.OK)
        self.assertIn("== env ==", text)
        self.assertIn("Todo en orden", text)

    def test_render_json_is_machine_readable(self) -> None:
        sections = [model.Section(title="env", findings=[model.Finding.warn("n", "d", "r")])]
        import json

        payload = json.loads(model.render_json(sections, Status.WARN))
        self.assertEqual(payload["worst"], "warn")
        self.assertEqual(payload["sections"][0]["findings"][0]["remedy"], "r")


if __name__ == "__main__":
    unittest.main()
