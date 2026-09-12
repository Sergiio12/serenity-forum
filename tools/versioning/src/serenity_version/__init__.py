"""Versionado SemVer del foro Serenity.

La versión del proyecto vive en cinco sitios (``pom.xml``, ``package.json``,
``package-lock.json``, ``CHANGELOG.md`` y la insignia del ``README.md``). Esta
herramienta es la única que los escribe: los lee todos, comprueba que no se han
desviado y los actualiza de una vez con ``bump``.
"""

from __future__ import annotations

__all__ = ["VERSION_LOCATIONS", "__version__"]

#: Versión de la *herramienta*, independiente de la versión del foro.
__version__ = "1.0.0"

#: Sitios donde vive la versión del foro, relativos a la raíz del repositorio.
VERSION_LOCATIONS = (
    "apps/api-java/pom.xml",
    "apps/web-angular/package.json",
    "apps/web-angular/package-lock.json",
    "CHANGELOG.md",
)
