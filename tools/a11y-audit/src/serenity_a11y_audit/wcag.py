"""Contraste WCAG 2.x: luminancia relativa y ratio de contraste, stdlib pura.

Las fórmulas son las del estándar (WCAG 2.1 «relative luminance» y
«contrast ratio»), reproducidas sin dependencias para que la auditoría corra
en cualquier intérprete de la casa.
"""

from __future__ import annotations

import re

# Umbrales AA: texto ordinario frente a texto grande y elementos de UI.
AA_TEXT = 4.5
AA_LARGE_OR_UI = 3.0

_HEX = re.compile(r"^#([0-9a-f]{3}|[0-9a-f]{6})$", re.IGNORECASE)
_RGB = re.compile(
    r"^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)"
    r"(?:\s*,\s*(\d?(?:\.\d+)?|1(?:\.0+)?))?\s*\)$",
    re.IGNORECASE,
)


def parse_color(raw: str) -> tuple[float, float, float, float] | None:
    """Devuelve (r, g, b, alfa) con canales 0-1, o None si no es computable.

    Soporta #rgb, #rrggbb, rgb() y rgba(); cualquier otra notación del CSS del
    proyecto (color-mix, degradados…) es informativamente no computable.
    """
    text = raw.strip()
    hex_match = _HEX.match(text)
    if hex_match:
        digits = hex_match.group(1)
        if len(digits) == 3:
            digits = "".join(char * 2 for char in digits)
        red = int(digits[0:2], 16) / 255
        green = int(digits[2:4], 16) / 255
        blue = int(digits[4:6], 16) / 255
        return (red, green, blue, 1.0)
    rgb_match = _RGB.match(text)
    if rgb_match:
        red = min(1.0, float(rgb_match.group(1)) / 255)
        green = min(1.0, float(rgb_match.group(2)) / 255)
        blue = min(1.0, float(rgb_match.group(3)) / 255)
        alpha = 1.0 if rgb_match.group(4) is None else min(1.0, float(rgb_match.group(4)))
        return (red, green, blue, alpha)
    return None


def _linear(channel: float) -> float:
    if channel <= 0.04045:
        return channel / 12.92
    return ((channel + 0.055) / 1.055) ** 2.4


def relative_luminance(color: tuple[float, float, float, float]) -> float:
    """Luminancia relativa WCAG del color opaco (alfa ya resuelto fuera)."""
    red, green, blue, _ = color
    return 0.2126 * _linear(red) + 0.7152 * _linear(green) + 0.0722 * _linear(blue)


def composite(
    color: tuple[float, float, float, float],
    background: tuple[float, float, float, float],
) -> tuple[float, float, float, float]:
    """Composita un color con alfa sobre un fondo opaco (mezcla normal)."""
    red, green, blue, alpha = color
    b_red, b_green, b_blue, _ = background
    return (
        red * alpha + b_red * (1 - alpha),
        green * alpha + b_green * (1 - alpha),
        blue * alpha + b_blue * (1 - alpha),
        1.0,
    )


def contrast_ratio(
    foreground: tuple[float, float, float, float],
    background: tuple[float, float, float, float],
) -> float:
    """Ratio WCAG entre dos colores; si el texto tiene alfa, se composita
    sobre el fondo, que es exactamente lo que hará el navegador."""
    if foreground[3] < 1.0:
        foreground = composite(foreground, background)
    lighter = max(relative_luminance(foreground), relative_luminance(background))
    darker = min(relative_luminance(foreground), relative_luminance(background))
    return (lighter + 0.05) / (darker + 0.05)
