"""Lector de tokens de color de las hojas de estilo (SCSS) del proyecto.

No pretende ser un parser de CSS completo: entiende justo la porción que usa
el foro —bloques tope por selector, definiciones `--token: valor` y valores
que referencian `var(--otro)`— y averigua a qué TEMA pertenece cada bloque
(`light` para `:root`, `dark` para `html[data-theme='dark']`).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

# `--token: valor;` (los comentarios de línea ya están filtrados antes)
_TOKEN = re.compile(r"^\s*(--[\w-]+)\s*:\s*([^;]+);")
_VAR = re.compile(r"^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$")
_OPEN_BLOCK = re.compile(r"^([^{}]+)\{")


@dataclass
class Theme:
    """Los tokens de un tema, con el valor HEX/RGB resuelto cuando existe."""

    name: str
    tokens: dict[str, str] = field(default_factory=dict)

    def resolve(self, token: str) -> str | None:
        """Sigue la cadena de var(--x) dentro del propio tema (8 saltos máx.)."""
        seen: set[str] = set()
        current = token
        for _ in range(8):
            if current in seen:
                return None
            seen.add(current)
            raw = self.tokens.get(current)
            if raw is None:
                return None
            ref = _VAR.match(raw.strip())
            if ref is None:
                return raw.strip()
            current = ref.group(1)
            fallback = ref.group(2)
            if current not in self.tokens:
                return fallback.strip() if fallback else None
        return None


def _strip_comments(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
    return re.sub(r"//[^\n]*", "", text)


def _theme_of(selector: str) -> str | None:
    """Tema al que aplica un selector de bloque tope, o None si no es un tema.

    Reconoce los tres bloques de la casa: light (`:root`), dark y el modo
    calma —incluida su variante explícita para el tema oscuro—, que luego
    `load_themes` compone como temas derivados.
    """
    selector = selector.strip()
    if selector.startswith("html.calm-mode") and "data-theme" in selector:
        return "calm-dark-override"
    if selector == "html.calm-mode":
        return "calm"
    if "data-theme='dark'" in selector or 'data-theme="dark"' in selector:
        return "dark"
    if selector == ":root":
        return "light"
    return None


def parse_themes(text: str) -> dict[str, Theme]:
    """Extrae los temas (`light`, `dark`) con sus tokens en bruto de un SCSS."""
    clean = _strip_comments(text)
    themes: dict[str, Theme] = {}
    selector: str | None = None
    depth = 0
    for line in clean.splitlines():
        stripped = line.strip()
        if selector is None:
            opening = _OPEN_BLOCK.match(stripped)
            if opening:
                selector = opening.group(1)
                depth = stripped.count("{") - stripped.count("}")
                if depth <= 0:
                    selector = None
        else:
            depth += stripped.count("{") - stripped.count("}")
            theme_name = _theme_of(selector) if depth > 0 else None
            if theme_name:
                token = _TOKEN.match(line)
                if token:
                    themes.setdefault(theme_name, Theme(theme_name)).tokens[
                        token.group(1)
                    ] = token.group(2).strip()
            if depth <= 0:
                selector = None
    return themes


def load_themes(paths: list) -> dict[str, Theme]:
    """Une los temas de varios ficheros (los tokens se pisan en orden).

    El modo calma no vive solo: se compone con el tema vigente. Por eso aquí
    se materializan los temas derivados `calm-light` y `calm-dark` (base +
    calm + su variante oscura), con la misma prioridad que tendría el CSS.
    """
    merged: dict[str, Theme] = {}
    for path in paths:
        from pathlib import Path

        for name, theme in parse_themes(Path(path).read_text(encoding="utf-8")).items():
            target = merged.setdefault(name, Theme(name))
            target.tokens.update(theme.tokens)

    calm = merged.pop("calm", None)
    calm_dark = merged.pop("calm-dark-override", None)
    if calm is not None:
        calm_light = Theme("calm-light")
        calm_light.tokens.update(merged.get("light", Theme("light")).tokens)
        calm_light.tokens.update(calm.tokens)
        merged["calm-light"] = calm_light

        calm_dark_theme = Theme("calm-dark")
        calm_dark_theme.tokens.update(merged.get("dark", Theme("dark")).tokens)
        calm_dark_theme.tokens.update(calm.tokens)
        if calm_dark is not None:
            calm_dark_theme.tokens.update(calm_dark.tokens)
        merged["calm-dark"] = calm_dark_theme
    return merged
