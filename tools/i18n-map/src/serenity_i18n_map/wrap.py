"""Envuelve el texto de una plantilla con el pipe ``t``.

Primer paso al traducir una pantalla: convierte cada nodo de texto en
``{{ 'texto' | t }}`` y cada atributo legible en ``[attr.nombre]="'texto' | t"``,
para que la persona que traduce revise un diff y no teclee comillas. Lo que no
es mecánico —texto mezclado con interpolaciones, atributos ya enlazados— se
deja tal cual y lo señala ``report``.
"""

from __future__ import annotations

import re

from serenity_i18n_map.scan import (
    ATTRIBUTE,
    TAG,
    inline_template_span,
    is_translatable,
    normalize_text,
    text_segments,
)

#: Un tramo de texto sin interpolaciones ni bloques: lo único que se envuelve a ciegas.
PLAIN_SEGMENT = re.compile(r"^(\s*)([^{}]*?)(\s*)$", re.DOTALL)


def expression(text: str) -> str:
    """La clave como literal de plantilla Angular (comilla simple escapada)."""
    return "'" + text.replace("\\", "\\\\").replace("'", "\\'") + "'"


def wrap_component(text: str) -> tuple[str, list[str]]:
    """Un componente con plantilla en línea: solo se toca lo que hay entre los acentos graves."""
    span = inline_template_span(text)
    if span is None:
        return text, []
    wrapped, keys = wrap_template(text[span[0]:span[1]])
    return text[:span[0]] + wrapped + text[span[1]:], keys


def wrap_template(text: str) -> tuple[str, list[str]]:
    """La plantilla con los textos envueltos y la lista de claves que ha creado."""
    keys: list[str] = []

    def wrap_node(segment: str) -> str:
        match = PLAIN_SEGMENT.match(segment)
        if not match:
            return segment
        lead, body, tail = match.group(1), match.group(2), match.group(3)
        value = normalize_text(body)
        if not is_translatable(value):
            return segment
        keys.append(value)
        return f"{lead}{{{{ {expression(value)} | t }}}}{tail}"

    def wrap_attribute(match: re.Match[str], component: bool) -> str:
        name, body = match.group(1), match.group(2)
        value = normalize_text(body)
        if "{{" in body or not is_translatable(value):
            return match.group(0)  # con interpolación: a mano, con un marcador
        keys.append(value)
        # En un componente propio (`<app-…>`) el atributo es un `input`, no un
        # atributo del DOM: `[attr.title]` nunca llegaría al componente.
        target = name if component else f"attr.{name}"
        return f'[{target}]="{expression(value)} | t"'

    def wrap_tag(match: re.Match[str]) -> str:
        tag = match.group(0)
        component = tag.startswith("<app-")
        return ATTRIBUTE.sub(lambda m: wrap_attribute(m, component), tag)

    pieces: list[str] = []
    cursor = 0
    for start, end in text_segments(text):
        pieces.append(text[cursor:start])
        pieces.append(wrap_node(text[start:end]))
        cursor = end
    pieces.append(text[cursor:])
    wrapped = TAG.sub(wrap_tag, "".join(pieces))
    return wrapped, keys
