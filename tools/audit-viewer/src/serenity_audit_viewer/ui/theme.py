"""El tema de la consola de escritorio.

Los colores están copiados a propósito del tema web
(``apps/web-angular/src/styles/styles.scss``): la consola de auditoría debe
parecer parte del foro, no una herramienta ajena. Si allí cambia la paleta, aquí
se cambia en un sitio.
"""

from __future__ import annotations

__all__ = ["DARK", "FONTS", "LIGHT", "SEVERITY_COLORS", "Palette", "palette"]

# ── Paleta serena (gris-grafito con verde de acento) ────────────────────────
DARK = {
    "bg": "#171c19",
    "panel": "#1f2622",
    "panel_raised": "#262e29",
    "panel_header": "#232a26",
    "line": "#2b342f",
    "text": "#c7cfc9",
    "text_soft": "#97a29b",
    "text_faint": "#6e7973",
    "accent": "#4fae83",
    "accent_soft": "#24382e",
    "danger": "#d1383d",
    "warn": "#bb9f05",
    "orange": "#d9a441",
    "brand": "#3f9d6d",
}

LIGHT = {
    "bg": "#eef1ef",
    "panel": "#ffffff",
    "panel_raised": "#f6f8f7",
    "panel_header": "#f2f5f3",
    "line": "#dce2de",
    "text": "#262c28",
    "text_soft": "#55605a",
    "text_faint": "#7a847e",
    "accent": "#1e7a54",
    "accent_soft": "#e2efe9",
    "danger": "#c22e32",
    "warn": "#a98a01",
    "orange": "#b3872b",
    "brand": "#2e7d32",
}

#: Color del texto de cada gravedad, sobre el fondo del panel.
SEVERITY_COLORS = {
    "info": "text_soft",
    "notice": "accent",
    "warning": "orange",
    "critical": "danger",
}

#: Tipografías: la del sistema para la interfaz y una monoespaciada para datos.
FONTS = {
    "body": ("Segoe UI", 10),
    "small": ("Segoe UI", 9),
    "heading": ("Segoe UI Semibold", 12),
    "mono": ("Consolas", 10),
}


class Palette:
    """Acceso por nombre a la paleta activa."""

    def __init__(self, colors: dict[str, str]) -> None:
        self.colors = dict(colors)

    def __getitem__(self, name: str) -> str:
        try:
            return self.colors[name]
        except KeyError as error:  # pragma: no cover - defensivo
            raise KeyError(f"color desconocido: {name}") from error

    def severity(self, severity: str) -> str:
        """Color del texto de una gravedad."""
        return self[SEVERITY_COLORS.get(severity, "text")]


def palette(dark: bool = True) -> Palette:
    """Paleta oscura (por defecto, como el foro) o clara."""
    return Palette(DARK if dark else LIGHT)
