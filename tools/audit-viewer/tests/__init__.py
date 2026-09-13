"""Suite de la consola de auditoría.

Se ejecuta con la librería estándar, sin instalar nada:

    python3 -m unittest discover -s tools/audit-viewer -t tools/audit-viewer
"""

from __future__ import annotations

import sys
from pathlib import Path

_SRC = Path(__file__).resolve().parents[1] / "src"
if str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))
