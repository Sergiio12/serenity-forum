"""De dónde salen los eventos: un fichero volcado o la propia API del foro.

La consola funciona **sin el foro en marcha** (un ``.ndjson`` exportado antes) y
también contra la API en vivo (``GET /api/admin/audit/export`` con el token de
administración). Solo se usa la librería estándar: ``json``, ``csv`` y
``urllib.request``.
"""

from __future__ import annotations

import csv
import io
import json
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterable
from pathlib import Path

from .model import AuditEvent

__all__ = [
    "ApiOptions",
    "Progress",
    "SourceError",
    "fetch_actions",
    "fetch_api",
    "load",
    "load_file",
    "load_text",
]

#: Firma del aviso de progreso (mensaje) que la interfaz muestra mientras carga.
Progress = Callable[[str], None]


class SourceError(RuntimeError):
    """No se pudieron leer los eventos del origen pedido."""


def load(source: str, progress: Progress | None = None) -> list[AuditEvent]:
    """Carga eventos de ``source``: una URL de la API o la ruta de un fichero."""
    if source.startswith(("http://", "https://")):
        options = ApiOptions.from_url(source)
        return fetch_api(options, progress=progress)
    return load_file(Path(source), progress=progress)


def load_file(path: Path, progress: Progress | None = None) -> list[AuditEvent]:
    """Carga eventos de un fichero, según su extensión."""
    if not path.is_file():
        raise SourceError(f"no existe el fichero {path}")
    _report(progress, f"Leyendo {path}…")
    text = path.read_text(encoding="utf-8")
    events = load_text(path.suffix.lower(), text, source=str(path))
    _report(progress, f"{len(events)} eventos cargados")
    return events


def load_text(suffix: str, text: str, source: str = "") -> list[AuditEvent]:
    """Interpreta el contenido de un volcado (NDJSON, JSON o CSV)."""
    if suffix in (".ndjson", ".jsonl", ".log"):
        return _from_ndjson(text, source)
    if suffix == ".json":
        return _from_json(text, source)
    if suffix == ".csv":
        return _from_csv(text, source)
    # Sin extensión reconocible: se intenta NDJSON, que es el formato del foro.
    return _from_ndjson(text, source)


# ── Formatos ────────────────────────────────────────────────────────────────
def _from_ndjson(text: str, source: str) -> list[AuditEvent]:
    events: list[AuditEvent] = []
    for number, line in enumerate(text.splitlines(), start=1):
        stripped = line.strip()
        if not stripped:
            continue
        try:
            events.append(AuditEvent.from_row(json.loads(stripped), source=source))
        except (json.JSONDecodeError, ValueError) as error:
            raise SourceError(f"línea {number} ilegible: {error}") from error
    return sorted(events, key=lambda event: event.created_at)


def _from_json(text: str, source: str) -> list[AuditEvent]:
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as error:
        raise SourceError(f"JSON ilegible: {error}") from error
    rows: Iterable[dict] = payload.get("items", payload) if isinstance(payload, dict) else payload
    try:
        events = [AuditEvent.from_row(row, source=source) for row in rows]
    except (TypeError, ValueError) as error:
        raise SourceError(f"evento ilegible en el JSON: {error}") from error
    return sorted(events, key=lambda event: event.created_at)


def _from_csv(text: str, source: str) -> list[AuditEvent]:
    reader = csv.DictReader(io.StringIO(text))
    events: list[AuditEvent] = []
    for number, row in enumerate(reader, start=2):
        try:
            events.append(
                AuditEvent.from_row(
                    {
                        "id": row.get("id", "0"),
                        "actor": row.get("actor", ""),
                        "action": row.get("action", ""),
                        "detail": row.get("detail", ""),
                        "createdAt": row.get("createdAt", ""),
                    },
                    source=source,
                )
            )
        except (TypeError, ValueError) as error:
            raise SourceError(f"fila {number} ilegible: {error}") from error
    return sorted(events, key=lambda event: event.created_at)


# ── API en vivo ─────────────────────────────────────────────────────────────
class ApiOptions:
    """Cómo llegar al volcado de la API y qué pedirle."""

    def __init__(
        self,
        base_url: str = "http://localhost:8080",
        token: str = "",
        actor: str = "",
        action: str = "",
        since: str = "",
        until: str = "",
        limit: int = 1000,
        timeout: float = 10.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.token = token
        self.actor = actor
        self.action = action
        self.since = since
        self.until = until
        self.limit = limit
        self.timeout = timeout

    @classmethod
    def from_url(cls, url: str, token: str = "", **extra: object) -> ApiOptions:
        """Acepta tanto ``http://host:8080`` como la URL completa del volcado."""
        parsed = urllib.parse.urlsplit(url)
        base = f"{parsed.scheme}://{parsed.netloc}"
        query = dict(urllib.parse.parse_qsl(parsed.query))
        options = cls(base_url=base, token=token or query.pop("token", ""), **extra)  # type: ignore[arg-type]
        options.actor = query.get("actor", options.actor)
        options.action = query.get("action", options.action)
        options.since = query.get("since", options.since)
        options.until = query.get("until", options.until)
        if "limit" in query and query["limit"].isdigit():
            options.limit = int(query["limit"])
        return options

    def export_url(self) -> str:
        """URL del volcado con los filtros aplicados."""
        query = {"limit": str(self.limit)}
        for key in ("actor", "action", "since", "until"):
            value = getattr(self, key)
            if value:
                query[key] = value
        return f"{self.base_url}/api/admin/audit/export?{urllib.parse.urlencode(query)}"

    def actions_url(self) -> str:
        """URL del catálogo de acciones con su número de eventos."""
        return f"{self.base_url}/api/admin/audit/actions"


def _request(url: str, token: str, timeout: float) -> str:
    request = urllib.request.Request(url, headers={"Accept": "application/x-ndjson, application/json"})
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.read().decode("utf-8")
    except urllib.error.HTTPError as error:
        if error.code == 401:
            raise SourceError("la API rechazó el token (401): revisa --token") from error
        if error.code == 403:
            raise SourceError("la cuenta no es administradora (403): el volcado es solo para admins") from error
        raise SourceError(f"la API respondió {error.code} en {url}") from error
    except urllib.error.URLError as error:
        raise SourceError(f"no se pudo contactar con la API en {url}: {error.reason}") from error


def fetch_api(options: ApiOptions, progress: Progress | None = None) -> list[AuditEvent]:
    """Descarga el volcado NDJSON de la API."""
    _report(progress, f"Pidiendo el volcado a {options.base_url}…")
    text = _request(options.export_url(), options.token, options.timeout)
    events = _from_ndjson(text, source=options.base_url)
    _report(progress, f"{len(events)} eventos descargados")
    return events


def fetch_actions(options: ApiOptions) -> list[tuple[str, int]]:
    """Catálogo de códigos de acción que ofrece la API, con su número de eventos."""
    try:
        payload = json.loads(_request(options.actions_url(), options.token, options.timeout))
    except (json.JSONDecodeError, SourceError):
        return []
    if not isinstance(payload, list):
        return []
    return [
        (str(row.get("action", "")), int(row.get("count", 0)))
        for row in payload
        if isinstance(row, dict)
    ]


def _report(progress: Progress | None, message: str) -> None:
    if progress is not None:
        progress(message)
