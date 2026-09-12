"""Lectura y escritura del ``CHANGELOG.md`` (formato Keep a Changelog).

La herramienta no reescribe la historia: solo entiende los encabezados
``## [x.y.z] — YYYY-MM-DD``, localiza qué rango de líneas ocupa cada versión y
es capaz de insertar una nueva entrada justo encima de la versión publicada más
reciente, sin tocar una sola línea de las entradas anteriores.
"""

from __future__ import annotations

import datetime as dt
import re
from dataclasses import dataclass, field
from itertools import pairwise

from .semver import InvalidVersion, Version

__all__ = ["Changelog", "ChangelogError", "Release", "format_heading"]

#: Formato de fecha de cada versión publicada.
DATE_FORMAT = "%Y-%m-%d"

#: Separador tipográfico del encabezado (el proyecto usa raya, no guion).
DASH = "—"

_HEADING = re.compile(
    r"^##\s+\[(?P<label>[^\]]+)\]\s*(?:[—–-]\s*(?P<date>\d{4}-\d{2}-\d{2}))?\s*$"
)


class ChangelogError(ValueError):
    """El CHANGELOG no tiene la forma que exige la política del proyecto."""


def format_heading(version: Version | str, date: dt.date | str) -> str:
    """Construye el encabezado canónico, con raya y fecha ISO."""
    if str(version) == "Unreleased":
        return "## [Unreleased]"
    day = date if isinstance(date, str) else date.strftime(DATE_FORMAT)
    return f"## [{version}] {DASH} {day}"


@dataclass
class Release:
    """Una entrada del historial: su encabezado, su rango y su cuerpo."""

    title: str
    version: Version | None
    date: str | None
    start: int
    end: int
    body: str = ""
    problems: list[str] = field(default_factory=list)

    @property
    def label(self) -> str:
        """Etiqueta de la entrada: ``2.13.1`` o ``Unreleased``."""
        return "Unreleased" if self.version is None else str(self.version)

    @property
    def is_unreleased(self) -> bool:
        """¿Es la sección de trabajo en curso?"""
        return self.version is None


class Changelog:
    """Un ``CHANGELOG.md`` parseado, con sus entradas en el orden del fichero."""

    def __init__(self, text: str, path: str = "CHANGELOG.md") -> None:
        self.text = text
        self.path = path
        self.releases: list[Release] = self._parse(text)

    # ── Parseo ──────────────────────────────────────────────────────────────
    @staticmethod
    def _parse(text: str) -> list[Release]:
        lines = text.splitlines(keepends=True)
        offsets: list[int] = []
        cursor = 0
        for line in lines:
            offsets.append(cursor)
            cursor += len(line)
        offsets.append(cursor)  # centinela de fin de fichero

        headings: list[tuple[int, re.Match[str]]] = [
            (index, match)
            for index, line in enumerate(lines)
            if (match := _HEADING.match(line.rstrip("\n")))
        ]

        releases: list[Release] = []
        for position, (index, match) in enumerate(headings):
            next_index = headings[position + 1][0] if position + 1 < len(headings) else len(lines)
            label = match.group("label").strip()
            date = match.group("date")
            problems: list[str] = []
            version: Version | None = None
            if label.lower() == "unreleased":
                if date:
                    problems.append("'Unreleased' no lleva fecha")
            else:
                try:
                    version = Version.parse(label)
                except InvalidVersion:
                    problems.append(f"'{label}' no es una versión SemVer")
            releases.append(
                Release(
                    title=lines[index].rstrip("\n"),
                    version=version,
                    date=date,
                    start=offsets[index],
                    end=offsets[next_index],
                    body="".join(lines[index + 1 : next_index]).strip("\n"),
                    problems=problems,
                )
            )
        return releases

    # ── Consultas ───────────────────────────────────────────────────────────
    @property
    def versioned(self) -> list[Release]:
        """Solo las entradas con versión publicada."""
        return [release for release in self.releases if not release.is_unreleased]

    def top(self) -> Release | None:
        """La primera entrada con versión (la más reciente)."""
        versioned = self.versioned
        return versioned[0] if versioned else None

    def current_version(self) -> Version | None:
        """La versión más reciente documentada, o ``None`` si no hay ninguna."""
        top = self.top()
        return top.version if top else None

    def find(self, version: Version | str) -> Release | None:
        """Busca una versión concreta."""
        wanted = str(version)
        return next((release for release in self.releases if release.label == wanted), None)

    def notes(self, version: Version | str | None = None) -> str:
        """El cuerpo de una versión (por defecto, la más reciente)."""
        release = self.find(version) if version is not None else self.top()
        if release is None:
            raise ChangelogError(f"no hay entrada para la versión {version}")
        return release.body

    # ── Validación ──────────────────────────────────────────────────────────
    def problems(self) -> list[str]:
        """Defectos detectables sin salir del fichero."""
        found: list[str] = []
        for release in self.releases:
            found.extend(f"{release.title}: {problem}" for problem in release.problems)

        seen: set[str] = set()
        for release in self.releases:
            if release.label in seen:
                found.append(f"la versión {release.label} aparece dos veces")
            seen.add(release.label)

        dates: list[str] = []
        for release in self.versioned:
            if release.date is None:
                found.append(f"{release.label}: falta la fecha (formato YYYY-MM-DD)")
                continue
            try:
                dt.date.fromisoformat(release.date)
            except ValueError:
                found.append(f"{release.label}: la fecha '{release.date}' no es válida")
            dates.append(release.date)

        for newer, older in pairwise(dates):
            if older > newer:
                found.append(
                    f"las entradas no van de más nueva a más antigua ({newer} aparece antes que {older})"
                )
                break

        published = [release.version for release in self.versioned if release.version]
        for newer, older in pairwise(published):
            if older >= newer:
                found.append(f"el orden de versiones se rompe entre {newer} y {older}")
                break
        return found

    # ── Escritura ───────────────────────────────────────────────────────────
    def insert(
        self,
        version: Version | str,
        date: dt.date | str,
        body: str = "",
        summary: str | None = None,
    ) -> Changelog:
        """Devuelve un CHANGELOG nuevo con la entrada de ``version`` arriba.

        Se inserta delante de la versión publicada más reciente y detrás de la
        sección ``[Unreleased]`` si existe: el trabajo en curso queda arriba,
        las versiones ya publicadas, intactas debajo.
        """
        label = str(version)
        if label != "Unreleased" and self.find(label) is not None:
            raise ChangelogError(f"el CHANGELOG ya tiene una entrada para {label}")

        block = [format_heading(version, date)]
        if summary:
            block += ["", summary.rstrip()]
        if body:
            block += ["", body.strip()]

        lines = self.text.splitlines(keepends=True)
        insert_at = self._insertion_line(lines)
        head, tail = lines[:insert_at], lines[insert_at:]
        while head and head[-1].strip() == "":
            head.pop()
        while tail and tail[0].strip() == "":
            tail.pop(0)

        blocks = ["".join(head).rstrip("\n"), "\n".join(block)]
        if tail:
            blocks.append("".join(tail))
        return Changelog("\n\n".join(blocks) + "\n", self.path)

    def _insertion_line(self, lines: list[str]) -> int:
        """Línea donde debe empezar la entrada nueva.

        Es la de la primera versión publicada; si aún no hay ninguna, la de la
        sección ``[Unreleased]``; y si el fichero solo tiene cabecera, el final.
        """
        first_heading: int | None = None
        for index, line in enumerate(lines):
            match = _HEADING.match(line.rstrip("\n"))
            if not match:
                continue
            if first_heading is None:
                first_heading = index
            if match.group("label").strip().lower() != "unreleased":
                return index
        return first_heading if first_heading is not None else len(lines)
