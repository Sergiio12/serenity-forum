"""Avisos de seguridad de dependencias, normalizados desde el informe de `npm audit --json`.

El formato de npm cambia de vez en cuando y no es un contrato estable: aquí se
lee una sola vez, se convierte a un tipo propio y a partir de ahí nadie más
depende de él. Si mañana el proyecto usa Maven o pip, se añade un lector más y
la política y la línea de órdenes no cambian.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass

__all__ = ["SEVERITIES", "Advisory", "NpmAuditError", "load_npm_audit", "parse_npm_audit"]

#: Gravedades de menor a mayor, como las nombra npm.
SEVERITIES = ("info", "low", "moderate", "high", "critical")

_GITHUB_ADVISORY = re.compile(r"GHSA-[\w-]+")


class NpmAuditError(ValueError):
    """El informe no tiene la forma esperada (no es un informe de npm audit)."""


@dataclass(frozen=True)
class Advisory:
    """Un aviso concreto sobre un paquete concreto."""

    identifier: str
    package: str
    severity: str
    title: str
    url: str = ""
    vulnerable: str = ""

    @property
    def rank(self) -> int:
        """Posición en la escala de gravedad (para umbrales y orden)."""
        return SEVERITIES.index(self.severity)

    def __str__(self) -> str:
        return f"{self.severity:<8} {self.package:<28} {self.identifier:<22} {self.title}"


def _severity(value: object) -> str:
    text = str(value or "").strip().lower()
    if text not in SEVERITIES:
        raise NpmAuditError(f"gravedad desconocida: {value!r} (se esperaba {'/'.join(SEVERITIES)})")
    return text


def parse_npm_audit(text: str) -> list[Advisory]:
    """Convierte el JSON de ``npm audit`` en avisos, sin repetir.

    npm agrupa los avisos por paquete y repite el mismo aviso en cada paquete
    afectado, así que la lista se deduplica por (aviso, paquete). Las entradas
    ``via`` que son solo el nombre de otro paquete no son avisos: son la cadena
    de dependencia que lleva hasta uno, y ese ya viene por su cuenta.
    """
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as error:
        raise NpmAuditError(f"el informe no es JSON válido: {error}") from error
    if not isinstance(payload, dict) or "vulnerabilities" not in payload:
        raise NpmAuditError("el informe no trae la sección 'vulnerabilities' (¿es de `npm audit --json`?)")
    vulnerabilities = payload["vulnerabilities"]
    if not isinstance(vulnerabilities, dict):
        raise NpmAuditError("la sección 'vulnerabilities' no es un objeto")

    found: dict[tuple[str, str], Advisory] = {}
    for package, entry in vulnerabilities.items():
        if not isinstance(entry, dict):
            continue
        for via in entry.get("via", []):
            if not isinstance(via, dict):
                continue
            identifier = _identifier(via, package)
            advisory = Advisory(
                identifier=identifier,
                package=package,
                severity=_severity(via.get("severity")),
                title=str(via.get("title") or "").strip(),
                url=str(via.get("url") or "").strip(),
                vulnerable=str(via.get("range") or "").strip(),
            )
            found.setdefault((advisory.identifier, advisory.package), advisory)

    return sorted(found.values(), key=lambda a: (-a.rank, a.package, a.identifier))


def _identifier(via: dict, package: str) -> str:
    """Identificador estable del aviso: el GHSA de la URL o el paquete.

    Sin identificador estable no se puede aceptar un aviso «con nombre y
    apellidos», y aceptarlos todos en bloque es justo lo que no se quiere.
    """
    match = _GITHUB_ADVISORY.search(str(via.get("url") or ""))
    if match:
        return match.group(0)
    title = str(via.get("title") or "").strip()
    return f"{package}:{title[:40]}" if title else f"{package}:{via.get('source', '?')}"


def load_npm_audit(path: str) -> list[Advisory]:
    """Lee el informe de un fichero (``-`` para la entrada estándar)."""
    if path == "-":
        import sys

        return parse_npm_audit(sys.stdin.read())
    with open(path, encoding="utf-8") as handle:
        return parse_npm_audit(handle.read())
