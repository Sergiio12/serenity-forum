"""Campos de formulario sin nombre accesible en las plantillas de Angular.

Un `<input>`, `<textarea>`, `<select>` o `<app-post-editor>` necesita un nombre
que el lector de pantalla anuncie (WCAG 1.3.1 y 4.1.2): una `<label for>` que
apunte a su `id`, estar dentro de una `<label>`, o `aria-label` /
`aria-labelledby` / `title` (también enlazados: `[attr.aria-label]`). El
placeholder no vale: desaparece en cuanto se escribe. Es un análisis
estático de texto, deliberadamente simple: lo que mide la interfaz viva está
en `tools/ui-audit/audit.mjs` (`a11y-name`).
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

TAG = re.compile(r"<(input|textarea|select|app-post-editor)\b([^>]*?)/?>", re.S)
SKIPPED_TYPES = re.compile(r'type="(hidden|checkbox|radio|submit|button)"')
NAMED = re.compile(r"aria-label|aria-labelledby|(?:^|[\s\[.])title[\]=]")
ID = re.compile(r'(?:\bid|\[id\])="([^"]+)"')
NOTE = "sin etiqueta, aria-label ni aria-labelledby (el placeholder no es un nombre)"


@dataclass(frozen=True)
class UnnamedField:
    """Un campo que un lector de pantalla anunciaría solo por su tipo."""

    path: Path
    line: int
    tag: str
    snippet: str

    def __str__(self) -> str:
        return f"{self.path}:{self.line}: <{self.tag}> {NOTE}: {self.snippet}"


def _has_label_for(template: str, attrs: str) -> bool:
    found = ID.search(attrs)
    if not found:
        return False
    target = found.group(1)
    return f'for="{target}"' in template or "[for]=" in template or "[attr.for]=" in template


def _inside_label(before: str) -> bool:
    return before.rfind("<label") > before.rfind("</label>")


def unnamed_fields(template: str, path: Path) -> list[UnnamedField]:
    """Campos de una plantilla (HTML o TS con plantilla en línea) sin nombre."""
    findings: list[UnnamedField] = []
    for match in TAG.finditer(template):
        tag, attrs = match.group(1), match.group(2)
        if SKIPPED_TYPES.search(attrs):
            continue
        if tag == "app-post-editor":
            named = "label]" in attrs or "inputId" in attrs
        else:
            named = bool(NAMED.search(attrs)) or _has_label_for(template, attrs)
        before = template[: match.start()]
        if named or _inside_label(before):
            continue
        snippet = " ".join(attrs.split())[:80]
        findings.append(UnnamedField(path, before.count("\n") + 1, tag, snippet))
    return findings


def template_files(root: Path) -> Iterable[Path]:
    """Plantillas `.html` y componentes `.ts` (sin pruebas), en orden estable."""
    for path in sorted(root.rglob("*")):
        if path.suffix == ".html" or (path.suffix == ".ts" and not path.name.endswith(".spec.ts")):
            yield path


def scan_fields(root: Path) -> list[UnnamedField]:
    """Recorre el árbol de la SPA y devuelve todos los campos sin nombre."""
    findings: list[UnnamedField] = []
    for path in template_files(root):
        text = path.read_text(encoding="utf-8")
        if any(tag in text for tag in ("<input", "<textarea", "<select", "<app-post-editor")):
            findings.extend(unnamed_fields(text, path.relative_to(root)))
    return findings
