"""Suite del inspector del diario.

Se ejecuta con la librería estándar, sin instalar nada:

    python3 -m unittest discover -s tools/journal-inspector -t tools/journal-inspector

Este módulo deja ``src/`` en el *path* para que las pruebas importen el paquete
tal cual está en el repositorio, sin depender de una instalación previa.
"""

from __future__ import annotations

import sys
from pathlib import Path

_SRC = Path(__file__).resolve().parent.parent / "src"
if str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))
