"""Interfaz de escritorio (Tkinter) de la consola de auditoría.

La interfaz no calcula nada: filtra con :mod:`serenity_audit_viewer.filters` y
resume con :mod:`serenity_audit_viewer.stats`, que se prueban sin pantalla.
"""

from __future__ import annotations

from . import app, theme

__all__ = ["app", "theme"]
