"""Suite de ``serenity-version``.

Se ejecuta con la librería estándar, sin instalar nada:

    python3 -m unittest discover -s tools/versioning -t tools/versioning

Este módulo deja ``src/`` en el *path* para que las pruebas importen el paquete
tal cual está en el repositorio, sin depender de una instalación previa.
"""

from __future__ import annotations

import sys
from pathlib import Path

_SRC = Path(__file__).resolve().parents[1] / "src"
if str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))
