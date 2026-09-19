"""Fuentes de datos: volcado NDJSON local o la API en vivo del foro.

Un volcado ``.ndjson`` guarda **un evento por línea** con los nombres de la API
(`createdAt`, `correlationId`…), exactamente lo que escribe ``export``.
La API en vivo usa las vistas públicas del panel de administración
(``/api/system/events`` y ``/api/system/logs``) con un token de administradora
en cabecera ``Authorization: Bearer``.

Sin librerías externas: ``urllib`` de la biblioteca estándar con timeout duro y
mensajes de error de dominio.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Iterator
from pathlib import Path
from typing import Any

from serenity_journal_inspector.model import JournalEvent, SystemIncident

PAGE_SIZE = 100  # el techo duro del foro: pedir más no da más
DEFAULT_LIMIT = 500
HTTP_TIMEOUT = 15


class SourceError(RuntimeError):
    """La fuente no se puede leer: mensaje orientado a quien opera."""


class LiveClient:
    """Cliente mínimo de la API administrativa del foro."""

    def __init__(self, base_url: str, token: str) -> None:
        self.base = base_url.rstrip("/")
        self.token = token

    def _get_json(self, path: str, params: dict[str, Any]) -> Any:
        query = urllib.parse.urlencode(
            {key: value for key, value in params.items() if value is not None}
        )
        url = f"{self.base}/api{path}" + (f"?{query}" if query else "")
        request = urllib.request.Request(url, headers=self._headers())
        try:
            with urllib.request.urlopen(request, timeout=HTTP_TIMEOUT) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            if error.code == 401:
                raise SourceError(
                    "401 — el token no vale o caducó; inicia sesión de nuevo y reintenta."
                ) from error
            if error.code == 403:
                raise SourceError(
                    "403 — el inspector solo puede leer el diario con una cuenta ADMIN."
                ) from error
            raise SourceError(f"HTTP {error.code} leyendo {path}.") from error
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            raise SourceError(f"Sin respuesta de {self.base}: {error}") from error

    def _post_json(self, path: str) -> Any:
        request = urllib.request.Request(
            f"{self.base}/api{path}", data=b"", method="POST", headers=self._headers()
        )
        try:
            with urllib.request.urlopen(request, timeout=HTTP_TIMEOUT) as response:
                body = response.read().decode("utf-8")
                return json.loads(body) if body.strip() else {}
        except urllib.error.HTTPError as error:
            raise SourceError(f"HTTP {error.code} escribiendo {path}.") from error

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/json",
            "User-Agent": "serenity-journal-inspector/1.0",
        }

    def events(
        self,
        channel: str | None = None,
        level: str | None = None,
        actor: str | None = None,
        ip: str | None = None,
        term: str | None = None,
        correlation: str | None = None,
        limit: int = DEFAULT_LIMIT,
    ) -> list[JournalEvent]:
        """Pega la pila de páginas del diario hasta cubrir ``limit``."""
        found: list[JournalEvent] = []
        page = 0
        while len(found) < limit:
            payload = self._get_json(
                "/system/events",
                {
                    "level": level,
                    "channel": channel,
                    "actor": actor,
                    "ip": ip,
                    "term": term,
                    "correlation": correlation,
                    "page": page,
                    "size": PAGE_SIZE,
                },
            )
            items = payload.get("items", []) if isinstance(payload, dict) else []
            if not items:
                break
            found.extend(JournalEvent.from_json(item) for item in items)
            total_pages = payload.get("totalPages", page + 1)
            page += 1
            if page >= total_pages:
                break
        return found[:limit]

    def incidents(
        self,
        level: str | None = None,
        source: str | None = None,
        open_only: bool = False,
        limit: int = DEFAULT_LIMIT,
    ) -> list[SystemIncident]:
        found: list[SystemIncident] = []
        page = 0
        while len(found) < limit:
            payload = self._get_json(
                "/system/logs",
                {
                    "level": level,
                    "source": source,
                    "openOnly": "true" if open_only else None,
                    "page": page,
                    "size": PAGE_SIZE,
                },
            )
            items = payload.get("items", []) if isinstance(payload, dict) else []
            if not items:
                break
            found.extend(SystemIncident.from_json(item) for item in items)
            total_pages = payload.get("totalPages", page + 1)
            page += 1
            if page >= total_pages:
                break
        return found[:limit]

    def resolve_incident(self, incident_id: int) -> None:
        self._post_json(f"/system/logs/{incident_id}/resolve")

    def resolve_all(self) -> int:
        payload = self._post_json("/system/logs/resolve-all")
        return int(payload.get("resolved", 0)) if isinstance(payload, dict) else 0


def read_ndjson(path: Path) -> Iterator[dict[str, Any]]:
    """Lee líneas JSON tolerando líneas vacías; la mala línea informa su número."""
    try:
        with path.open("r", encoding="utf-8") as handle:
            for number, line in enumerate(handle, start=1):
                if not line.strip():
                    continue
                try:
                    value = json.loads(line)
                except json.JSONDecodeError as error:
                    message = f"{path.name}:{number}: JSON inválido ({error.msg})."
                    raise SourceError(message) from error
                if isinstance(value, dict):
                    yield value
    except OSError as error:
        raise SourceError(f"No se puede leer {path}: {error}") from error


def events_from_file(path: Path) -> list[JournalEvent]:
    return [JournalEvent.from_json(raw) for raw in read_ndjson(path)]


def incidents_from_file(path: Path) -> list[SystemIncident]:
    return [SystemIncident.from_json(raw) for raw in read_ndjson(path)]
