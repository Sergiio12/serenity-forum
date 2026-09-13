"""Consola de escritorio para auditar el foro Serenity.

Lee el registro de seguridad del foro —el volcado NDJSON que sirve la API
(``GET /api/admin/audit/export``) o un fichero exportado antes— y lo muestra
filtrado, resumido y exportable, con anonimización opcional de datos personales.

Sin dependencias externas: solo la librería estándar de Python (Tkinter incluido).
"""

from __future__ import annotations

__all__ = ["__version__"]

#: Versión de la herramienta, independiente de la versión del foro.
__version__ = "1.0.0"
