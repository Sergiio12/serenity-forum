"""Pruebas del mapa de internacionalización: lectura, heurística y órdenes."""

from __future__ import annotations

import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

from serenity_i18n_map import cli
from serenity_i18n_map.scan import (
    inline_template_span,
    plain_text_nodes,
    scan_file,
    strip_control_flow,
    template_keys,
    typescript_keys,
    unescape_key,
)
from serenity_i18n_map.wrap import wrap_component, wrap_template

TEMPLATE = """
<h1>{{ 'Ayuda y recursos' | t }}</h1>
<p>{{ 'Hola, {name}' | t: { name: user() } }} <a routerLink="/x">{{ 'únete' | t }}</a>.</p>
<input [attr.placeholder]="'Buscar…' | t" />
<span [title]="busy() ? ('Guardando…' | t) : ('Guardar' | t)">{{ count() }}</span>
@if (quick() !== null && total() > 1) { <em>{{ 'Resultados' | t }}</em> } @else { <em>—</em> }
<button [attr.aria-label]="'No leída' | t">{{ 'Marcar {n}' | t: { n: 3 } }}</button>
<span>Serenity</span><abbr>RSS</abbr>
"""


class ScanTest(unittest.TestCase):
    def test_extracts_template_keys_with_params_and_escapes(self) -> None:
        self.assertEqual(
            template_keys(TEMPLATE),
            ["Ayuda y recursos", "Hola, {name}", "únete", "Buscar…", "Guardando…", "Guardar",
             "Resultados", "No leída", "Marcar {n}"],
        )
        self.assertEqual(template_keys(r"{{ 'L\'été' | t }}"), ["L'été"])

    def test_extracts_typescript_keys_from_t_and_tk(self) -> None:
        source = """
          this.toast.error(this.i18n.t('No se pudo guardar.'));
          const label = tk('Foros');
          const multi = this.i18n.t(
            'Con salto de línea', { n: 1 });
          const notKey = t2('nada');
        """
        self.assertEqual(typescript_keys(source),
                         ["No se pudo guardar.", "Foros", "Con salto de línea"])

    def test_a_fully_translated_template_has_no_plain_text(self) -> None:
        self.assertEqual(plain_text_nodes(TEMPLATE), [])

    def test_finds_text_nodes_attributes_and_prose_literals_left_behind(self) -> None:
        template = """
          <p>Texto sin pipe <strong>{{ x }}</strong> y cola.</p>
          <input placeholder="Escribe aquí…" aria-label="Buscar en el foro" />
          <span [title]="ok ? 'Guardado correctamente' : 'Error al guardar'">{{ n }}</span>
          <span [class]="on ? 'chip on' : 'chip'">{{ 'Hecho' | t }}</span>
          @if (a > 0 && b()) { Hay {{ n }} personas } @else if (c) { nadie }
          <!-- i18n-ignore --><code>npm run build</code>
        """
        self.assertEqual(
            plain_text_nodes(template),
            ["Texto sin pipe", "y cola.", "Hay personas nadie", "Escribe aquí…",
             "Buscar en el foro", "Guardado correctamente", "Error al guardar"],
        )

    def test_strip_control_flow_handles_nested_parentheses_and_else_if(self) -> None:
        text = ("@if (quick() !== null) { a } @else if (b(1)) { b } @else { c }"
                " @for (x of xs(); track x) { d }")
        self.assertEqual(strip_control_flow(text).split(), ["a", "b", "c", "d"])

    def test_inline_template_components_are_measured_like_templates(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "x.component.ts"
            path.write_text(
                "@Component({ template: `<h1>{{ 'Hola' | t }}</h1><p>Adiós</p>` })\n"
                "class X { m = this.i18n.t('Otra'); }\n",
                encoding="utf-8",
            )
            usage = scan_file(path)
        self.assertTrue(usage.is_template)
        self.assertEqual(usage.keys, ["Otra", "Hola"])
        self.assertEqual(usage.plain, ["Adiós"])
        self.assertFalse(usage.complete)


class WrapTest(unittest.TestCase):
    def test_wraps_text_nodes_and_readable_attributes_only(self) -> None:
        template = (
            '<a class="skip" href="#main">Saltar al contenido</a>\n'
            '<input placeholder="Buscar hilos…" aria-label="Buscar" class="x y" />\n'
            '<span>Serenity</span> <b>{{ n }} nuevos</b>\n'
            '<i title="Hola {{ name }}"></i>'
        )
        wrapped, keys = wrap_template(template)
        self.assertEqual(keys, ["Saltar al contenido", "Buscar hilos…", "Buscar"])
        self.assertIn(">{{ 'Saltar al contenido' | t }}<", wrapped)
        self.assertIn("[attr.placeholder]=\"'Buscar hilos…' | t\"", wrapped)
        self.assertIn("[attr.aria-label]=\"'Buscar' | t\"", wrapped)
        self.assertIn('class="x y"', wrapped)
        self.assertIn("<span>Serenity</span>", wrapped)
        self.assertIn("<b>{{ n }} nuevos</b>", wrapped)  # mezcla: a mano
        self.assertIn('title="Hola {{ name }}"', wrapped)

    def test_angle_brackets_inside_attribute_values_do_not_open_a_text_node(self) -> None:
        template = (
            '<span [class.on]="a > 0" [class.off]="a < 0">Puntuación: {{ a }}</span><b>Hola</b>'
        )
        wrapped, keys = wrap_template(template)
        self.assertEqual(keys, ["Hola"])
        self.assertIn('[class.on]="a > 0" [class.off]="a < 0">Puntuación: {{ a }}</span>', wrapped)
        self.assertEqual(plain_text_nodes(template), ["Puntuación:", "Hola"])

    def test_escapes_single_quotes_and_collapses_whitespace(self) -> None:
        wrapped, keys = wrap_template("<p>\n  Rock 'n'\n  roll\n</p>")
        self.assertEqual(keys, ["Rock 'n' roll"])
        self.assertIn("{{ 'Rock \\'n\\' roll' | t }}", wrapped)

    def test_wrap_component_touches_only_the_inline_template(self) -> None:
        source = ("const a = 'x';\n@Component({ template: `<p>Hola mundo</p>` })\n"
                  "class C { b = '<p>no</p>'; }\n")
        wrapped, keys = wrap_component(source)
        self.assertEqual(keys, ["Hola mundo"])
        self.assertIn("template: `<p>{{ 'Hola mundo' | t }}</p>`", wrapped)
        self.assertIn("b = '<p>no</p>'", wrapped)


class CliTest(unittest.TestCase):
    def make_web(self, template: str, dictionary: dict[str, str]) -> Path:
        root = Path(tempfile.mkdtemp())
        app = root / "src" / "app" / "features"
        app.mkdir(parents=True)
        (app / "x.component.html").write_text(template, encoding="utf-8")
        i18n = root / "src" / "assets" / "i18n"
        i18n.mkdir(parents=True)
        (i18n / "en.json").write_text(json.dumps(dictionary, ensure_ascii=False), encoding="utf-8")
        return root

    def run_cli(self, *args: str) -> tuple[int, str]:
        out = io.StringIO()
        with redirect_stdout(out):
            code = cli.main(list(args))
        return code, out.getvalue()

    def test_check_passes_when_keys_and_dictionary_match(self) -> None:
        web = self.make_web("<p>{{ 'Hola {name}' | t: { name: n } }}</p>",
                            {"Hola {name}": "Hello {name}"})
        code, out = self.run_cli("--web", str(web), "check")
        self.assertEqual(code, 0, out)
        self.assertIn("1 claves, 1/1 plantillas traducidas, 0 hallazgo(s)", out)

    def test_check_reports_missing_orphan_placeholder_and_half_screens(self) -> None:
        web = self.make_web(
            "<p>{{ 'Hola {name}' | t: { name: n } }}</p><p>{{ 'Adiós' | t }}</p>"
            "<p>Sin traducir</p>",
            {"Hola {name}": "Hello", "Vieja": "Old"},
        )
        code, out = self.run_cli("--web", str(web), "check")
        self.assertEqual(code, 1)
        self.assertIn("falta la clave «Adiós»", out)
        self.assertIn("entrada huérfana «Vieja»", out)
        self.assertIn("los marcadores de «Hola {name}» no coinciden", out)
        self.assertIn("pantalla a medias, 1 texto(s)", out)

    def test_keys_lists_what_the_dictionary_lacks_and_report_counts(self) -> None:
        web = self.make_web("<p>{{ 'Uno' | t }}</p><p>{{ 'Dos' | t }}</p>", {"Uno": "One"})
        code, out = self.run_cli("--web", str(web), "keys")
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out), {"Dos": "Dos"})
        (web / "src" / "app" / "features" / "icon.component.html").write_text(
            '<svg><use [attr.href]="icon" /></svg>', encoding="utf-8"
        )
        code, out = self.run_cli("--web", str(web), "report")
        self.assertEqual(code, 0)
        self.assertIn("completa", out)
        self.assertIn("sin texto", out)  # el icono no cuenta ni a favor ni en contra
        self.assertIn("1/1 plantillas completas; 0 textos pendientes; 1 sin texto.", out)

    def test_wrap_writes_the_template_in_place(self) -> None:
        web = self.make_web("<h1>Título</h1>", {})
        template = web / "src" / "app" / "features" / "x.component.html"
        code, out = self.run_cli("wrap", str(template), "--write")
        self.assertEqual(code, 0)
        self.assertIn("1 texto(s) envueltos", out)
        self.assertEqual(template.read_text(encoding="utf-8"), "<h1>{{ 'Título' | t }}</h1>")


if __name__ == "__main__":
    unittest.main()


class TemplateStatementsTest(unittest.TestCase):
    def test_let_statements_and_entities_are_not_text(self) -> None:
        template = (
            "@let msg = parts(notification.message);\n"
            "<a>{{ 'Autor' | t }}</a>&ngsp;<b>&nbsp;·&nbsp;</b>\n"
        )
        self.assertEqual(plain_text_nodes(template), [])
        wrapped, keys = wrap_template(template)
        self.assertEqual(keys, [])
        self.assertEqual(wrapped, template)

    def test_a_translated_key_does_not_leak_into_the_next_literal(self) -> None:
        template = "{{ 'Nuevo hilo en «{board}»' | t: { board: board()?.name ?? '…' } }}"
        self.assertEqual(plain_text_nodes(template), [])

    def test_an_escaped_backtick_does_not_close_the_inline_template(self) -> None:
        source = (
            "@Component({ template: `<button (click)=\"wrap('\\\\`')\">Código</button>"
            "<p>Texto después</p>` })"
        )
        start, end = inline_template_span(source)
        self.assertEqual(plain_text_nodes(source[start:end]), ["Código", "Texto después"])

    def test_component_inputs_are_bound_as_inputs_not_dom_attributes(self) -> None:
        wrapped, keys = wrap_template(
            '<app-report-dialog title="Denunciar mensaje" /><input placeholder="Tu nombre" />'
        )
        self.assertEqual(keys, ["Denunciar mensaje", "Tu nombre"])
        self.assertIn("""<app-report-dialog [title]="'Denunciar mensaje' | t" />""", wrapped)
        self.assertIn("""<input [attr.placeholder]="'Tu nombre' | t" />""", wrapped)

    def test_typescript_escapes_are_resolved_in_keys(self) -> None:
        self.assertEqual(
            unescape_key("Hoy aprendí que…\\n\\n**Lo que me funcionó:**"),
            "Hoy aprendí que…\n\n**Lo que me funcionó:**",
        )
        self.assertEqual(unescape_key("l\\'eau \\\\ fin"), "l'eau \\ fin")
