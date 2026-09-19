"""El doctor de punta a punta: el repo real como el caso sano."""

import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

from serenity_doctor.cli import main

REPO_ROOT = Path(__file__).resolve().parents[3]


class CliTest(unittest.TestCase):
    def test_repo_actual_secciones_reales_sin_fallos_de_repo(self) -> None:
        out = io.StringIO()
        with redirect_stdout(out):
            code = main(["--repo", str(REPO_ROOT)])
        self.assertIn("Migraciones Flyway", out.getvalue())
        self.assertIn("Veredicto", out.getvalue())
        # Los frentes controlados por el repositorio (migraciones, configuración)
        # no pueden estar rotos jamás si el checkout es sano; el entorno (p. ej.
        # un sandbox sin JDK) es lo único que puede sumar fallos al código final.
        import json as _json

        out = io.StringIO()
        with redirect_stdout(out):
            code2 = main(["--repo", str(REPO_ROOT), "--format", "json"])
        self.assertEqual(code2, code)
        payload = _json.loads(out.getvalue())
        for section in payload["sections"]:
            if section["title"] in ("Migraciones Flyway", "Configuración de la API"):
                self.assertEqual(section["worst"], "ok", section)

    def test_json_output_lists_every_front(self) -> None:
        out = io.StringIO()
        with redirect_stdout(out):
            main(["--repo", str(REPO_ROOT), "--format", "json"])
        payload = json.loads(out.getvalue())
        titles = [section["title"] for section in payload["sections"]]
        for expected in ("Entorno (ejecutables y versiones)", "Migraciones Flyway",
                         "Configuración de la API", "Artefactos construidos"):
            self.assertIn(expected, titles)

    def test_missing_repo_is_usage_error(self) -> None:
        code = main(["--repo", str(Path(tempfile.gettempdir()) / "no-existe-seguramente")])
        self.assertEqual(code, 2)

    def test_broken_repo_fails_the_run(self) -> None:
        empty = tempfile.mkdtemp()
        out = io.StringIO()
        with redirect_stdout(out):
            code = main(["--repo", empty])
        self.assertEqual(code, 1)

    def test_live_check_nevers_run_without_flag(self) -> None:
        # Sin --live no sale la sección ni se toca la red.
        out = io.StringIO()
        with redirect_stdout(out):
            main(["--repo", str(REPO_ROOT)])
        self.assertNotIn("Foro en vivo", out.getvalue())

    def test_ports_section_appears_only_when_asked(self) -> None:
        out = io.StringIO()
        with redirect_stdout(out):
            main(["--repo", str(REPO_ROOT), "--ports"])
        self.assertIn("Puertos libres", out.getvalue())


if __name__ == "__main__":
    unittest.main()
