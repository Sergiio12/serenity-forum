"""Dónde vive la versión del foro y cómo se mantiene en un solo valor.

Cinco sitios, un único valor. Cada uno se lee con la precisión que exige su
formato —el ``pom.xml`` se interpreta como XML para no confundir la versión del
proyecto con la del *parent*— y se escribe tocando solo el dato, nunca
reformateando el fichero.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

from .changelog import Changelog
from .semver import InvalidVersion, Version

__all__ = ["VERSION_FILES", "Problem", "Project", "ProjectError"]

POM_NS = "{http://maven.apache.org/POM/4.0.0}"

#: Ficheros donde el número debe coincidir, en el orden en que se informa.
VERSION_FILES = (
    "apps/api-java/pom.xml",
    "apps/web-angular/package.json",
    "apps/web-angular/package-lock.json",
    "CHANGELOG.md",
    "README.md",
)

_BADGE = re.compile(r"badge/version-(?P<version>\d+\.\d+\.\d+(?:[-+][\w.]+)?)-")


class ProjectError(RuntimeError):
    """El árbol del repositorio no tiene la forma esperada."""


@dataclass(frozen=True)
class Problem:
    """Un desajuste detectado, con su gravedad y su sitio."""

    level: str  # "error" | "warning"
    location: str
    message: str

    @property
    def is_error(self) -> bool:
        """¿Bloquea la verificación?"""
        return self.level == "error"

    def __str__(self) -> str:
        return f"[{self.level}] {self.location}: {self.message}"


class Project:
    """El repositorio, visto como los cinco sitios donde vive la versión."""

    def __init__(self, root: Path) -> None:
        self.root = Path(root).resolve()

    # ── Localización de la raíz ─────────────────────────────────────────────
    @staticmethod
    def locate(start: Path | None = None) -> Project:
        """Sube desde ``start`` hasta encontrar la raíz del repositorio."""
        current = (start or Path.cwd()).resolve()
        for candidate in (current, *current.parents):
            if (candidate / "CHANGELOG.md").is_file() and (candidate / "apps").is_dir():
                return Project(candidate)
        raise ProjectError(
            "no se encontró la raíz del repositorio (se busca un directorio con "
            "CHANGELOG.md y apps/)"
        )

    def path(self, relpath: str) -> Path:
        """Ruta absoluta de un fichero del repositorio."""
        return self.root / relpath

    # ── Lectura ─────────────────────────────────────────────────────────────
    def changelog(self) -> Changelog:
        """El CHANGELOG parseado."""
        path = self.path("CHANGELOG.md")
        if not path.is_file():
            raise ProjectError(f"no existe {path}")
        return Changelog(path.read_text(encoding="utf-8"), "CHANGELOG.md")

    def pom_version(self) -> Version:
        """Versión declarada por el proyecto Maven (no la del *parent*)."""
        path = self.path("apps/api-java/pom.xml")
        root = ET.fromstring(path.read_text(encoding="utf-8"))
        element = root.find(f"{POM_NS}version")
        if element is None or not (element.text or "").strip():
            raise ProjectError("el pom.xml no declara <version> en el proyecto")
        return Version.parse(element.text.strip())

    def package_version(self, relpath: str = "apps/web-angular/package.json") -> Version:
        """Campo ``version`` de un paquete npm."""
        data = json.loads(self.path(relpath).read_text(encoding="utf-8"))
        raw = data.get("version")
        if not isinstance(raw, str):
            raise ProjectError(f"{relpath} no declara version")
        return Version.parse(raw)

    def readme_version(self) -> Version | None:
        """Versión de la insignia del README, o ``None`` si no hay insignia."""
        match = _BADGE.search(self.path("README.md").read_text(encoding="utf-8"))
        return Version.parse(match.group("version")) if match else None

    def versions(self) -> dict[str, Version | None]:
        """Versión leída en cada sitio, para informar y comparar."""
        changelog = self.changelog()
        return {
            "apps/api-java/pom.xml": self.pom_version(),
            "apps/web-angular/package.json": self.package_version(),
            "apps/web-angular/package-lock.json": self.package_version(
                "apps/web-angular/package-lock.json"
            ),
            "CHANGELOG.md": changelog.current_version(),
            "README.md": self.readme_version(),
        }

    # ── Verificación ────────────────────────────────────────────────────────
    def check(self, latest_tag: str | None = None, require_ahead: bool = False) -> list[Problem]:
        """Todos los desajustes, con la gravedad que les corresponde.

        Son errores los desacuerdos entre ficheros; es un aviso que la versión
        vaya por delante de la última etiqueta (aún sin publicar) y un error que
        vaya por detrás (una versión ya publicada no se reescribe).

        Con ``require_ahead`` se exige además que la versión **no** siga en la
        última etiqueta: es la regla de «un cambio de código no se sube sin
        subir la versión», pensada para ejecutarse en la CI cuando el push toca
        la aplicación. En ese caso, estar por delante de la etiqueta es lo
        normal (aún sin publicar) y deja de avisarse.
        """
        problems: list[Problem] = []
        changelog = self.changelog()
        problems.extend(
            Problem("error", "CHANGELOG.md", text) for text in changelog.problems()
        )

        versions = self.versions()
        reference = versions["apps/api-java/pom.xml"]
        for location, found in versions.items():
            if found is None:
                problems.append(
                    Problem("error", location, "no se pudo leer la versión (¿falta el dato?)")
                )
                continue
            if found != reference:
                problems.append(
                    Problem(
                        "error",
                        location,
                        f"declara {found}, pero apps/api-java/pom.xml declara {reference}",
                    )
                )

        top = changelog.top()
        if top is not None and not top.body.strip():
            problems.append(
                Problem(
                    "warning",
                    "CHANGELOG.md",
                    f"la entrada de {top.label} está vacía: cuéntale al lector qué cambió",
                )
            )

        if latest_tag:
            tag_version = _parse_tag(latest_tag)
            if tag_version is not None:
                if reference < tag_version:
                    problems.append(
                        Problem(
                            "error",
                            "git",
                            f"la versión {reference} es anterior a la etiqueta {latest_tag}",
                        )
                    )
                elif reference == tag_version and require_ahead:
                    problems.append(
                        Problem(
                            "error",
                            "git",
                            f"el código ha cambiado y la versión {reference} sigue siendo la "
                            f"última publicada ({latest_tag}): súbela antes de subir el cambio",
                        )
                    )
                elif reference > tag_version and not require_ahead:
                    problems.append(
                        Problem(
                            "warning",
                            "git",
                            f"la versión {reference} aún no tiene etiqueta ({latest_tag} es la última)",
                        )
                    )
        return problems

    # ── Escritura ───────────────────────────────────────────────────────────
    def apply(
        self,
        version: Version,
        date: dt.date | None = None,
        summary: str | None = None,
        body: str = "",
        changelog_entry: bool = True,
    ) -> list[str]:
        """Escribe ``version`` en todos los sitios y devuelve los cambios hechos.

        Es la operación atómica del versionado: o se actualizan los cinco
        sitios, o no se toca ninguno (cualquier excepción se propaga antes de
        que el llamante escriba nada en Git).
        """
        day = date or dt.date.today()  # noqa: DTZ011 — la fecha de la entrega, no la del reloj UTC
        written: list[str] = []

        written.append(self._write_pom(version))
        written.append(self._write_package(version, "apps/web-angular/package.json"))
        written.append(self._write_package(version, "apps/web-angular/package-lock.json"))
        written.append(self._write_readme_badge(version))

        if changelog_entry:
            changelog = self.changelog()
            updated = changelog.insert(version, day, body=body, summary=summary)
            self.path("CHANGELOG.md").write_text(updated.text, encoding="utf-8")
            written.append("CHANGELOG.md")
        return written

    def _write_pom(self, version: Version) -> str:
        relpath = "apps/api-java/pom.xml"
        path = self.path(relpath)
        text = path.read_text(encoding="utf-8")
        parent = re.search(r"<parent>.*?</parent>", text, flags=re.DOTALL)
        search_from = parent.end() if parent else 0
        match = re.compile(r"<version>[^<]*</version>").search(text, search_from)
        if not match:
            raise ProjectError(f"no se encontró el <version> del proyecto en {relpath}")
        path.write_text(
            text[: match.start()] + f"<version>{version}</version>" + text[match.end() :],
            encoding="utf-8",
        )
        return relpath

    def _write_package(self, version: Version, relpath: str) -> str:
        path = self.path(relpath)
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("version") == str(version) and _lock_root_matches(data, version):
            return relpath
        data["version"] = str(version)
        packages = data.get("packages")
        if isinstance(packages, dict) and isinstance(packages.get(""), dict):
            packages[""]["version"] = str(version)
        path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        return relpath

    def _write_readme_badge(self, version: Version) -> str:
        relpath = "README.md"
        path = self.path(relpath)
        text = path.read_text(encoding="utf-8")
        updated, replaced = _BADGE.subn(
            lambda match: match.group(0).replace(match.group("version"), str(version)), text
        )
        if replaced and updated != text:
            path.write_text(updated, encoding="utf-8")
        return relpath


def _lock_root_matches(data: dict, version: Version) -> bool:
    """¿El paquete raíz del lockfile ya lleva esta versión?"""
    packages = data.get("packages")
    if not isinstance(packages, dict) or not isinstance(packages.get(""), dict):
        return True
    return bool(packages[""]["version"] == str(version))


def _parse_tag(tag: str) -> Version | None:
    """Interpreta una etiqueta ``vX.Y.Z``; devuelve ``None`` si no lo es."""
    try:
        return Version.parse(tag.lstrip("v"))
    except InvalidVersion:
        return None
