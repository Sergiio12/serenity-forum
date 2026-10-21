"""Avisos de seguridad de las dependencias Maven, consultados a la GitHub Advisory Database.

El backend no tiene un ``npm audit``: Maven no trae un comando equivalente y
las herramientas habituales (OWASP dependency-check, Snyk…) son dependencias
nuevas o servicios externos. Lo que sí existe es la base de avisos de GitHub,
la misma que alimenta Dependabot, con una API pública que acepta una lista de
``grupo:artefacto@versión`` y devuelve los avisos que afectan a esas versiones
exactas. Aquí se usa esa API: la lista la produce ``mvn dependency:list``
(o cualquier fichero con una coordenada por línea), esta lectura la convierte
en :class:`~serenity_deps_audit.model.Advisory` y la política decide.

La auditoría de 2026-10 (``docs/security/AUDITORIA-2026-10.md``) nació
precisamente de que nadie miraba estos avisos: el backend llevaba quince
parches de Spring Boot de retraso con dos avisos críticos abiertos mientras la
puerta de npm estaba en verde.
"""

from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterable
from dataclasses import dataclass

from .model import Advisory

__all__ = [
    "ADVISORY_API",
    "Coordinate",
    "MavenAuditError",
    "fetch_advisories",
    "load_coordinates",
    "parse_coordinates",
]

#: Punto de la API de GitHub que lista avisos por paquete y versión.
ADVISORY_API = "https://api.github.com/advisories"

#: Coordenadas por petición. La API admite hasta mil paquetes en ``affects``,
#: pero la URL tiene un límite práctico y una respuesta por lotes pequeños se
#: lee mejor cuando algo falla.
BATCH_SIZE = 40

#: Variables de entorno de las que se toma un token (opcional: sin él la API
#: responde igual, con una cuota de peticiones por hora más corta).
TOKEN_VARIABLES = ("GITHUB_TOKEN", "GH_TOKEN")

# Gravedades de GitHub → escala de npm que usa el resto de la herramienta.
_SEVERITY = {"critical": "critical", "high": "high", "medium": "moderate", "moderate": "moderate",
             "low": "low", "unknown": "info", "": "info"}

#: Ámbitos de Maven que no viajan en el despliegue: lo que falla en ellos no
#: ataca al foro en marcha.
_SKIPPED_SCOPES = {"test", "provided", "system"}

Fetcher = Callable[[str], str]


class MavenAuditError(ValueError):
    """La lista de coordenadas o la consulta de avisos no sirven."""


@dataclass(frozen=True, order=True)
class Coordinate:
    """Una dependencia Maven resuelta: grupo, artefacto y versión exacta."""

    group: str
    artifact: str
    version: str

    @property
    def package(self) -> str:
        return f"{self.group}:{self.artifact}"

    @property
    def affects(self) -> str:
        """La forma ``grupo:artefacto@versión`` que entiende la API."""
        return f"{self.package}@{self.version}"


def parse_coordinates(text: str) -> list[Coordinate]:
    """Lee las coordenadas de la salida de ``mvn dependency:list`` o de un listado llano.

    Las líneas que no son coordenadas (cabeceras, «The following files have
    been resolved», avisos del propio Maven) se ignoran; las de ámbito
    ``test``/``provided``/``system`` también, porque no llegan al jar. Las
    coordenadas repetidas se cuentan una vez.
    """
    found: set[Coordinate] = set()
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith(("#", "[")):
            continue
        coordinate = _coordinate(line.split()[0])
        if coordinate is not None:
            found.add(coordinate)
    if not found:
        raise MavenAuditError(
            "la lista no trae ninguna coordenada Maven (se esperaba la salida de "
            "`mvn dependency:list` o líneas grupo:artefacto:versión)"
        )
    return sorted(found)


def _coordinate(token: str) -> Coordinate | None:
    """Interpreta un token de ``dependency:list`` o una coordenada escueta.

    Formas admitidas, por número de campos: ``g:a:v`` y ``g:a@v``;
    ``g:a:tipo:v``; ``g:a:tipo:v:ámbito``; ``g:a:tipo:clasificador:v:ámbito``.
    Las de ámbito ``test``/``provided``/``system`` devuelven ``None``.
    """
    if "@" in token and token.count(":") == 1:
        package, _, version = token.partition("@")
        group, _, artifact = package.partition(":")
        return Coordinate(group, artifact, version) if group and artifact and version else None
    parts = token.split(":")
    if len(parts) == 3:
        group, artifact, version = parts
        scope = ""
    elif len(parts) == 4:
        group, artifact, _, version = parts
        scope = ""
    elif len(parts) == 5:
        group, artifact, _, version, scope = parts
    elif len(parts) == 6:
        group, artifact, _, _, version, scope = parts
    else:
        return None
    if not (group and artifact and version) or "." not in group:
        return None
    if scope.lower() in _SKIPPED_SCOPES:
        return None
    return Coordinate(group, artifact, version)


def load_coordinates(path: str) -> list[Coordinate]:
    """Lee la lista de un fichero (``-`` para la entrada estándar)."""
    if path == "-":
        import sys

        return parse_coordinates(sys.stdin.read())
    with open(path, encoding="utf-8") as handle:
        return parse_coordinates(handle.read())


def fetch_advisories(
    coordinates: Iterable[Coordinate],
    fetch: Fetcher | None = None,
    token: str | None = None,
) -> list[Advisory]:
    """Pregunta a la GitHub Advisory Database por cada coordenada y devuelve los avisos.

    ``fetch`` recibe una URL y devuelve el cuerpo JSON; por defecto se usa
    ``urllib`` con el token de ``GITHUB_TOKEN``/``GH_TOKEN`` si existe. Un
    aviso que afecta a varias coordenadas aparece una vez por coordenada, igual
    que hace npm por paquete, para que el informe diga qué jar hay que mover.
    """
    coords = sorted(set(coordinates))
    reader = fetch or _github_fetcher(token)
    found: dict[tuple[str, str], Advisory] = {}
    for start in range(0, len(coords), BATCH_SIZE):
        batch = coords[start:start + BATCH_SIZE]
        query = urllib.parse.urlencode(
            {"ecosystem": "maven", "per_page": 100, "affects": ",".join(c.affects for c in batch)}
        )
        payload = _parse_payload(reader(f"{ADVISORY_API}?{query}"))
        for entry in payload:
            for advisory in _advisories_from(entry, batch):
                found.setdefault((advisory.identifier, advisory.package), advisory)
    return sorted(found.values(), key=lambda a: (-a.rank, a.package, a.identifier))


# ── Interno ─────────────────────────────────────────────────────────────────


def _github_fetcher(token: str | None) -> Fetcher:
    bearer = token or next((os.environ[name] for name in TOKEN_VARIABLES if os.environ.get(name)), "")

    def fetch(url: str) -> str:
        request = urllib.request.Request(url, headers=_headers(bearer))
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.read().decode("utf-8")
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", "replace")[:200]
            raise MavenAuditError(f"la API de avisos respondió {error.code}: {detail}") from error
        except (urllib.error.URLError, TimeoutError) as error:
            raise MavenAuditError(f"no se pudo consultar la API de avisos: {error}") from error

    return fetch


def _headers(token: str) -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "serenity-deps-audit",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _parse_payload(text: str) -> list[dict]:
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as error:
        raise MavenAuditError(f"la respuesta de la API de avisos no es JSON: {error}") from error
    if isinstance(payload, dict) and "message" in payload:
        raise MavenAuditError(f"la API de avisos rechazó la consulta: {payload['message']}")
    if not isinstance(payload, list):
        raise MavenAuditError("la API de avisos no devolvió una lista")
    return [entry for entry in payload if isinstance(entry, dict)]


def _advisories_from(entry: dict, batch: list[Coordinate]) -> list[Advisory]:
    """Un aviso de la API, repartido entre las coordenadas del lote a las que afecta.

    La API filtra por versión del lado del servidor, pero devuelve el aviso
    entero (todos sus rangos, todos sus paquetes): aquí se vuelve a cruzar con
    las coordenadas pedidas para que cada fila diga el paquete afectado y su
    rango, no «algún paquete del lote».
    """
    identifier = str(entry.get("ghsa_id") or entry.get("cve_id") or "").strip()
    if not identifier:
        return []
    severity = _SEVERITY.get(str(entry.get("severity") or "").lower(), "info")
    title = str(entry.get("summary") or "").strip()
    url = str(entry.get("html_url") or f"https://github.com/advisories/{identifier}")
    packages_in_batch = {coordinate.package for coordinate in batch}
    results: list[Advisory] = []
    for vulnerable in entry.get("vulnerabilities") or []:
        package = str((vulnerable.get("package") or {}).get("name") or "")
        if package not in packages_in_batch:
            continue
        version_range = str(vulnerable.get("vulnerable_version_range") or "").strip()
        patched = str(vulnerable.get("first_patched_version") or "").strip()
        for coordinate in batch:
            if coordinate.package != package or not _in_range(coordinate.version, version_range):
                continue
            detail = version_range + (f" → corregido en {patched}" if patched else " → sin corrección")
            results.append(
                Advisory(
                    identifier=identifier,
                    package=coordinate.affects,
                    severity=severity,
                    title=title,
                    url=url,
                    vulnerable=detail,
                )
            )
    return results


# ── Comparación de versiones ────────────────────────────────────────────────

_RANGE_PART = re.compile(r"^(<=|>=|<|>|=)\s*(\S+)$")


def _in_range(version: str, expression: str) -> bool:
    """¿Cumple ``version`` el rango de GitHub («>= 2.19.0, <= 2.21.6»)?

    Sin rango se asume que afecta (la API ya lo filtró). La comparación es la
    de Maven a grandes rasgos: números por posición, cadenas después; vale
    para los rangos de los avisos, que siempre son versiones corrientes.
    """
    if not expression:
        return True
    for part in expression.split(","):
        match = _RANGE_PART.match(part.strip())
        if not match:
            continue
        operator, bound = match.groups()
        order = _compare(version, bound)
        if (
            (operator == "<" and order >= 0)
            or (operator == "<=" and order > 0)
            or (operator == ">" and order <= 0)
            or (operator == ">=" and order < 0)
            or (operator == "=" and order != 0)
        ):
            return False
    return True


def _compare(left: str, right: str) -> int:
    a, b = list(_key(left)), list(_key(right))
    # Se igualan en longitud con «ceros»: 7.0.0-M1 queda por debajo de 7.0.0
    # porque su calificador compara con un (1, 0) implícito, no con el vacío.
    size = max(len(a), len(b))
    a += [(1, 0)] * (size - len(a))
    b += [(1, 0)] * (size - len(b))
    return (a > b) - (a < b)


def _key(version: str) -> tuple:
    parts: list[tuple[int, object]] = []
    for token in re.split(r"[.\-+]", version.strip()):
        if token.isdigit():
            parts.append((1, int(token)))
        else:
            # «Final», «RELEASE» o «M1»: detrás de todo número de su posición y
            # entre sí por nombre (M1 < RC1 < Final, que es lo habitual).
            lowered = token.lower()
            if lowered in {"final", "release", "ga", ""}:
                parts.append((1, 0))
            else:
                parts.append((0, lowered))
    while parts and parts[-1] == (1, 0):
        parts.pop()
    return tuple(parts)
