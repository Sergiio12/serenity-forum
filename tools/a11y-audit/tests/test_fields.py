"""Campos sin nombre accesible: qué cuenta como nombre y qué no."""

from __future__ import annotations

import contextlib
import io
import tempfile
import unittest
from pathlib import Path

from serenity_a11y_audit.cli import main
from serenity_a11y_audit.fields import unnamed_fields

NAMED = """
<label for="title">Título</label><input id="title" type="text" />
<label>Correo <input type="email" /></label>
<input type="search" [attr.aria-label]="'Buscar' | t" placeholder="Buscar…" />
<select aria-labelledby="h1"><option>a</option></select>
<select [title]="'Rol de ' + u"><option>a</option></select>
<input type="checkbox" /><input type="hidden" /><input type="submit" />
<app-post-editor inputId="body" />
<app-post-editor [label]="'Tu respuesta' | t" />
<button type="button"><app-icon name="x" /> Cerrar</button>
<button type="button">{{ 'Guardar' | t }}</button>
<button type="button">@if (busy()) { Guardando… } @else { Guardar }</button>
<button class="icon" [attr.aria-label]="'Cerrar' | t"><app-icon name="x" /></button>
<button class="switch" role="switch" aria-labelledby="l1"><span class="knob"></span></button>
<button type="button"><ng-content /></button>
<div role="dialog" [attr.aria-label]="'Denunciar' | t"></div>
<table class="console-table" [attr.aria-label]="'Miembros' | t"><tr><th>a</th></tr></table>
<table><caption>Sanciones</caption><tr><th>a</th></tr></table>
"""

UNNAMED = """
<p>texto</p>
<input type="text" placeholder="Solo placeholder" />
<textarea rows="3"
          [value]="draft()"></textarea>
<app-post-editor [(value)]="composer" />
<button class="switch" type="button" role="switch"
        [attr.aria-checked]="on()"><span class="knob"></span></button>
<div class="modal-card" role="dialog" aria-modal="true"></div>
<table class="console-table">
  <thead><tr><th>Miembro</th></tr></thead>
</table>
"""


class FieldsTest(unittest.TestCase):
    def test_every_way_of_naming_a_field_counts(self) -> None:
        self.assertEqual(unnamed_fields(NAMED, Path("ok.html")), [])

    def test_placeholder_alone_is_reported_with_its_line(self) -> None:
        findings = unnamed_fields(UNNAMED, Path("bad.html"))
        self.assertEqual([(f.line, f.tag) for f in findings],
                         [(3, "input"), (4, "textarea"), (6, "app-post-editor"), (7, "button"),
                          (9, "dialog"), (10, "table")])
        self.assertIn("placeholder no es un nombre", str(findings[0]))
        self.assertIn("un icono o un pomo no es un nombre", str(findings[3]))
        self.assertIn("se anuncia sin título", str(findings[4]))
        self.assertIn("lista «tabla» a secas", str(findings[5]))

    def test_cli_scans_html_and_components_but_not_specs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "a.component.html").write_text(UNNAMED, encoding="utf-8")
            (root / "b.component.ts").write_text("template: `" + UNNAMED + "`", encoding="utf-8")
            (root / "c.component.spec.ts").write_text(UNNAMED, encoding="utf-8")
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                code = main(["fields", "--templates", tmp])
            self.assertEqual(code, 1)
            self.assertIn("sin nombre accesible: 12", out.getvalue())
            (root / "a.component.html").write_text(NAMED, encoding="utf-8")
            (root / "b.component.ts").write_text(NAMED, encoding="utf-8")
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(main(["fields", "--templates", tmp]), 0)

    def test_missing_directory_is_a_usage_error(self) -> None:
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(main(["fields", "--templates", "/no/existe"]), 2)
