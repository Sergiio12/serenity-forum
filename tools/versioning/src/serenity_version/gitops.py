"""Lo poco que hace falta de Git: etiquetas, rama actual y árbol limpio.

Se habla con el binario ``git`` en vez de con una librería porque el proyecto
ya exige Git para trabajar y así la herramienta no añade ni una dependencia.
Si no hay repositorio, todo esto degrada con un error claro en vez de con un
*stack trace*.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

__all__ = ["Git", "GitError"]


class GitError(RuntimeError):
    """Git no está disponible, o el directorio no es un repositorio."""


class Git:
    """Fachada mínima sobre el binario ``git``."""

    def __init__(self, root: Path) -> None:
        self.root = Path(root)

    # ── Infraestructura ─────────────────────────────────────────────────────
    def run(self, *args: str, check: bool = True) -> str:
        """Ejecuta ``git <args>`` y devuelve la salida estándar sin espacios."""
        try:
            result = subprocess.run(
                ["git", *args],
                cwd=self.root,
                capture_output=True,
                text=True,
                check=False,
            )
        except FileNotFoundError as error:  # pragma: no cover - depende del entorno
            raise GitError("git no está instalado o no está en el PATH") from error
        if check and result.returncode != 0:
            detail = result.stderr.strip() or result.stdout.strip()
            raise GitError(f"git {' '.join(args)} falló: {detail}")
        return result.stdout.strip()

    def is_repository(self) -> bool:
        """¿``root`` está dentro de un repositorio Git?"""
        try:
            return self.run("rev-parse", "--is-inside-work-tree", check=False) == "true"
        except GitError:  # pragma: no cover - defensivo
            return False

    # ── Consultas ───────────────────────────────────────────────────────────
    def branch(self) -> str:
        """Rama actual (``HEAD`` si está desacoplada)."""
        return self.run("rev-parse", "--abbrev-ref", "HEAD")

    def head_sha(self, short: bool = True) -> str:
        """SHA del commit actual."""
        return self.run("rev-parse", "--short" if short else "--verify", "HEAD")

    def tags(self, pattern: str = "v*") -> list[str]:
        """Etiquetas que encajan con el patrón, ordenadas por versión."""
        output = self.run("tag", "--list", pattern, "--sort=v:refname")
        return [line for line in output.splitlines() if line.strip()]

    def latest_tag(self, pattern: str = "v*") -> str | None:
        """Última etiqueta de versión, o ``None`` si todavía no hay ninguna."""
        found = self.tags(pattern)
        return found[-1] if found else None

    def is_clean(self) -> bool:
        """¿El árbol de trabajo está sin cambios?"""
        return not self.run("status", "--porcelain")

    def has_tag(self, tag: str) -> bool:
        """¿Existe ya esa etiqueta?"""
        return bool(self.run("tag", "--list", tag))

    # ── Escritura ───────────────────────────────────────────────────────────
    def create_tag(self, tag: str, message: str) -> None:
        """Crea una etiqueta anotada (falla si ya existe)."""
        self.run("tag", "--annotate", tag, "--message", message)
