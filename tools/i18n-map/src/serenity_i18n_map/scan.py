"""Lectura de plantillas y componentes: claves usadas y texto sin traducir.

Las claves son el texto español tal cual aparece en el código, con dos
normalizaciones que también aplica el frontend al escribirlas: las comillas
escapadas (``\\'``) se desescapan y los espacios interiores de un nodo de texto
se colapsan a uno. Nada de esto interpreta Angular de verdad; busca las dos
formas que usa el repositorio —``'texto' | t`` en plantillas y ``t('texto')``
en TypeScript— porque son las únicas que el pipe y el servicio aceptan.
"""

from __future__ import annotations

import html
import re
from dataclasses import dataclass, field
from pathlib import Path

#: ``'…' | t`` (con o sin parámetros detrás) en una plantilla.
TEMPLATE_KEY = re.compile(r"'((?:[^'\\\n]|\\.)*)'\s*\|\s*t\b")
#: ``t('…')`` o ``tk('…')`` en TypeScript: ``this.i18n.t('…', {…})``, ``label: tk('…')``…
TS_KEY = re.compile(r"\bt(?:k)?\(\s*'((?:[^'\\\n]|\\.)*)'")

#: Atributos cuyo valor lee una persona (o su lector de pantalla).
TEXT_ATTRIBUTES = ("aria-label", "aria-description", "placeholder", "title", "alt")
ATTRIBUTE = re.compile(
    r"(?<![\[\w.-])(" + "|".join(re.escape(a) for a in TEXT_ATTRIBUTES) + r')="([^"]*)"'
)
#: Un nodo de texto: lo que queda entre dos etiquetas sin interpolaciones ni bloques.
TEXT_NODE = re.compile(r">([^<>{}]*)<")
#: Lo mismo admitiendo interpolaciones y bloques de control, que `plain_text_nodes` descarta.
LOOSE_TEXT_NODE = re.compile(r">([^<>]*)<")
INTERPOLATION = re.compile(r"\{\{.*?\}\}", re.DOTALL)
CONTROL_KEYWORD = re.compile(r"@\w+")
#: Una cadena literal en un enlace o interpolación que no pasa por el pipe.
LITERAL = re.compile(r"'((?:[^'\\\n]|\\.)*)'(?!\s*\|\s*t\b)")
COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
IGNORE_MARK = "i18n-ignore"
LETTERS = re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]")
WORD = re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,}")

#: Texto que no se traduce: la marca, siglas y los nombres de los propios idiomas.
NEUTRAL_TEXT = frozenset({
    "serenity", "rss", "admin", "markdown", "español", "english", "es", "en", "pwa", "api",
})


def unescape_key(raw: str) -> str:
    """La clave tal y como la ve el servicio: sin escapes de la plantilla."""
    return raw.replace("\\'", "'").replace("\\\\", "\\")


def normalize_text(raw: str) -> str:
    """Un nodo de texto como clave: entidades resueltas y espacios colapsados."""
    return " ".join(html.unescape(raw).split())


def template_keys(text: str) -> list[str]:
    return [unescape_key(match) for match in TEMPLATE_KEY.findall(text)]


def typescript_keys(text: str) -> list[str]:
    return [unescape_key(match) for match in TS_KEY.findall(text)]


def is_translatable(text: str) -> bool:
    """¿Es un texto que una persona lee y que no es un nombre propio o una sigla?"""
    words = WORD.findall(text)
    if not words:
        return False
    stripped = " ".join(words).casefold()
    return stripped not in NEUTRAL_TEXT


def looks_like_prose(literal: str) -> bool:
    """¿Parece texto para personas y no un identificador (`'dark'`, `'chip on'`)?

    Una cadena con un acento, puntos suspensivos o signos de frase lo es; una
    de varias palabras que empieza por mayúscula también. Las claves de una
    palabra en minúscula (`'page'`, `'thread'`) se dejan pasar: la prosa de
    verdad casi nunca viene así y el ruido impediría usar la medida.
    """
    stripped = literal.strip()
    if not WORD.search(stripped):
        return False
    if re.search(r"[áéíóúüñÁÉÍÓÚÜÑ¿¡…]|[.!?:]$", stripped):
        return True
    return " " in stripped and stripped[0].isupper()


def strip_control_flow(text: str) -> str:
    """Quita ``@if (cond) {``, ``} @else {``, ``@for (…; track …) {``… y las llaves sueltas.

    La condición puede anidar paréntesis (``@if (quick() !== null)``), así que
    se salta el grupo equilibrado en lugar de confiar en una expresión regular.
    """
    out: list[str] = []
    index = 0
    while index < len(text):
        match = CONTROL_KEYWORD.match(text, index)
        if match:
            index = match.end()
            while index < len(text) and text[index].isspace():
                index += 1
            if match.group(0) == "@else" and text.startswith("if", index):
                index += 2
                while index < len(text) and text[index].isspace():
                    index += 1
            if index < len(text) and text[index] == "(":
                depth = 0
                while index < len(text):
                    depth += {"(": 1, ")": -1}.get(text[index], 0)
                    index += 1
                    if depth == 0:
                        break
            continue
        if text[index] in "{}":
            out.append(" ")
        else:
            out.append(text[index])
        index += 1
    return "".join(out)


def plain_text_nodes(text: str) -> list[str]:
    """Texto legible que no pasa por el pipe ``t``.

    Tres fuentes: nodos de texto (descontando interpolaciones y bloques de
    control), atributos que lee una persona y cadenas literales de los
    enlaces (`[title]="cond ? 'Uno' : 'Otro'"`). Es una heurística sobre el
    HTML crudo: suficiente para medir cobertura y para avisar de un párrafo
    olvidado, no un analizador de plantillas.
    """
    cleaned = COMMENT.sub(lambda m: "" if IGNORE_MARK not in m.group(0) else m.group(0), text)
    found: list[str] = []
    # Sin interpolaciones ni bloques de control, para que un `>` dentro de una
    # condición no corte un nodo de texto por la mitad.
    markup = strip_control_flow(INTERPOLATION.sub(" ", cleaned))
    for match in LOOSE_TEXT_NODE.finditer(markup):
        before = markup[max(0, match.start() - 160):match.start()]
        if IGNORE_MARK in before:
            continue
        value = normalize_text(match.group(1))
        if is_translatable(value):
            found.append(value)
    for _, value in ATTRIBUTE.findall(cleaned):
        normalized = normalize_text(value)
        if is_translatable(normalized):
            found.append(normalized)
    for literal in LITERAL.findall(cleaned):
        value = unescape_key(literal)
        if looks_like_prose(value) and is_translatable(value):
            found.append(value)
    return found


@dataclass
class FileUsage:
    """Lo que un fichero aporta al mapa."""

    path: Path
    keys: list[str] = field(default_factory=list)
    plain: list[str] = field(default_factory=list)
    #: Plantilla aparte (`.html`) o componente con plantilla en línea.
    is_template: bool = False

    @property
    def translated(self) -> bool:
        return bool(self.keys)

    @property
    def complete(self) -> bool:
        return self.translated and not self.plain


INLINE_TEMPLATE = re.compile(r"template:\s*`")


def inline_template_span(text: str) -> tuple[int, int] | None:
    """Dónde empieza y acaba la plantilla en línea de un componente (``template: `…```)."""
    match = INLINE_TEMPLATE.search(text)
    if not match:
        return None
    start = match.end()
    end = text.find("`", start)
    return (start, end) if end > start else None


def scan_file(path: Path) -> FileUsage:
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".html":
        return FileUsage(path, template_keys(text), plain_text_nodes(text), is_template=True)
    # Los componentes con plantilla en línea usan las dos formas; su texto sin
    # traducir se mide igual que el de una plantilla aparte.
    span = inline_template_span(text)
    plain = plain_text_nodes(text[span[0]:span[1]]) if span else []
    return FileUsage(path, typescript_keys(text) + template_keys(text), plain, span is not None)


def scan_tree(src: Path) -> list[FileUsage]:
    """Plantillas y componentes de ``src/app``, en orden estable; sin los specs."""
    files = sorted(
        p for p in src.rglob("*")
        if p.suffix in (".html", ".ts") and not p.name.endswith(".spec.ts")
    )
    return [scan_file(path) for path in files]
