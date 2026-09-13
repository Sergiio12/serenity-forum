"""SemVer 2.0.0 en lo que el proyecto necesita: comparar y subir de versión.

Se implementa a mano —igual que el resto del proyecto evita dependencias
gratuitas— porque las reglas que hacen falta son pocas y muy concretas:
formato estricto ``MAJOR.MINOR.PATCH[-pre][+build]``, sin ceros a la izquierda,
comparación correcta de pre-releases y salto de una de las tres cifras.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

__all__ = ["BUMP_KINDS", "InvalidVersion", "Version"]

#: Tipos de salto admitidos, en el orden en que se documentan.
BUMP_KINDS = ("major", "minor", "patch")

_SEMVER = re.compile(
    r"^(?P<major>0|[1-9]\d*)\.(?P<minor>0|[1-9]\d*)\.(?P<patch>0|[1-9]\d*)"
    r"(?:-(?P<pre>[0-9A-Za-z.-]+))?(?:\+(?P<build>[0-9A-Za-z.-]+))?$"
)


class InvalidVersion(ValueError):
    """La cadena no es una versión SemVer válida."""


@dataclass(frozen=True, order=False)
class Version:
    """Una versión SemVer comparable y ordenable."""

    major: int
    minor: int
    patch: int
    prerelease: str = ""
    build: str = ""

    # ── Construcción ────────────────────────────────────────────────────────
    @classmethod
    def parse(cls, raw: str) -> Version:
        """Interpreta ``raw``; lanza :class:`InvalidVersion` si no encaja."""
        match = _SEMVER.match(raw.strip())
        if not match:
            raise InvalidVersion(
                f"'{raw}' no es una versión SemVer válida (se espera MAJOR.MINOR.PATCH)"
            )
        return cls(
            major=int(match.group("major")),
            minor=int(match.group("minor")),
            patch=int(match.group("patch")),
            prerelease=match.group("pre") or "",
            build=match.group("build") or "",
        )

    @classmethod
    def is_valid(cls, raw: str) -> bool:
        """¿Es ``raw`` una versión parseable?"""
        try:
            cls.parse(raw)
        except InvalidVersion:
            return False
        return True

    # ── Presentación ────────────────────────────────────────────────────────
    def __str__(self) -> str:
        text = f"{self.major}.{self.minor}.{self.patch}"
        if self.prerelease:
            text += f"-{self.prerelease}"
        if self.build:
            text += f"+{self.build}"
        return text

    def __repr__(self) -> str:  # pragma: no cover - apoyo a la depuración
        return f"Version('{self}')"

    @property
    def core(self) -> tuple[int, int, int]:
        """Las tres cifras, sin pre-release ni build."""
        return (self.major, self.minor, self.patch)

    @property
    def tag_name(self) -> str:
        """Nombre de la etiqueta Git de esta versión."""
        return f"v{self.core[0]}.{self.core[1]}.{self.core[2]}"

    # ── Orden ───────────────────────────────────────────────────────────────
    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Version):
            return NotImplemented
        return self.core == other.core and self.prerelease == other.prerelease

    def __hash__(self) -> int:
        return hash((self.core, self.prerelease))

    def __lt__(self, other: Version) -> bool:
        if not isinstance(other, Version):
            return NotImplemented
        return _compare(self, other) < 0

    def __le__(self, other: Version) -> bool:
        return self == other or self < other

    def __gt__(self, other: Version) -> bool:
        return not self <= other

    def __ge__(self, other: Version) -> bool:
        return not self < other

    # ── Saltos ──────────────────────────────────────────────────────────────
    def bump(self, kind: str) -> Version:
        """Devuelve la versión siguiente tras un salto ``major``/``minor``/``patch``.

        Subir de nivel resetea las cifras inferiores y limpia el sufijo de
        pre-release: ``1.4.2-rc.1`` + ``patch`` es ``1.4.3``.
        """
        if kind not in BUMP_KINDS:
            raise ValueError(f"salto desconocido: {kind!r} (usa {'/'.join(BUMP_KINDS)})")
        if kind == "major":
            return Version(self.major + 1, 0, 0)
        if kind == "minor":
            return Version(self.major, self.minor + 1, 0)
        return Version(self.major, self.minor, self.patch + 1)


def _compare(left: Version, right: Version) -> int:
    """Comparación estilo ``cmp`` de dos versiones (sin mirar el build)."""
    if left.core != right.core:
        return -1 if left.core < right.core else 1
    if left.prerelease == right.prerelease:
        return 0
    if not left.prerelease:
        return 1
    if not right.prerelease:
        return -1
    return _compare_prerelease(left.prerelease, right.prerelease)


def _compare_prerelease(left: str, right: str) -> int:
    """Compara pre-releases identificador a identificador, como manda SemVer."""
    for one, other in zip(left.split("."), right.split(".")):
        if one == other:
            continue
        numeric = one.isdigit() and other.isdigit()
        if numeric:
            return -1 if int(one) < int(other) else 1
        if one.isdigit() != other.isdigit():
            return -1 if one.isdigit() else 1
        return -1 if one < other else 1
    left_parts, right_parts = len(left.split(".")), len(right.split("."))
    return (left_parts > right_parts) - (left_parts < right_parts)
