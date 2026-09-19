"""Modelo del diario de eventos y de las incidencias del registro de sistema.

Los campos siguen el contrato de la API del foro (2.19.0):

- ``JournalEventDto``:   ``id, createdAt, level, channel, actor, ip,
  correlationId, action, detail``
- ``SystemLogDto``:      ``id, level, source, message, detail, username, path,
  httpMethod, httpStatus, resolved, resolvedBy, createdAt``

El parseo es tolerante: campos que falten quedan en ``None``/cadena vacía y las
fechas que no se entiendan también, nunca rompe por una fila rara.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

CHANNELS = ("audit", "security", "moderation", "system")
LEVELS = ("INFO", "WARN", "ERROR")


def parse_instant(raw: Any) -> datetime | None:
    """ISO-8601 con o sin zona; devuelve ``None`` ante lo inesperado."""
    if not isinstance(raw, str) or not raw.strip():
        return None
    text = raw.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def format_instant(value: datetime | None) -> str:
    """Fecha humana y ordenable; cadena vacía cuando no hay."""
    if value is None:
        return ""
    return value.astimezone(UTC).strftime("%Y-%m-%d %H:%M:%S")


def _text(value: Any) -> str | None:
    return value if isinstance(value, str) and value != "" else None


@dataclass(slots=True)
class JournalEvent:
    """Una fila del diario unificado."""

    id: int | None = None
    created_at: datetime | None = None
    level: str = "INFO"
    channel: str = "audit"
    action: str = ""
    actor: str | None = None
    ip: str | None = None
    correlation_id: str | None = None
    detail: str | None = None

    @classmethod
    def from_json(cls, raw: dict[str, Any]) -> JournalEvent:
        return cls(
            id=raw.get("id") if isinstance(raw.get("id"), int) else None,
            created_at=parse_instant(raw.get("createdAt") or raw.get("created_at")),
            level=str(raw.get("level") or "INFO").upper(),
            channel=str(raw.get("channel") or "audit"),
            action=str(raw.get("action") or ""),
            actor=_text(raw.get("actor")),
            ip=_text(raw.get("ip")),
            correlation_id=_text(raw.get("correlationId") or raw.get("correlation_id")),
            detail=_text(raw.get("detail") or raw.get("message")),
        )

    def to_json(self) -> dict[str, Any]:
        """Forma JSON del volcado: nombres de la API, fechas ISO."""
        return {
            "id": self.id,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "level": self.level,
            "channel": self.channel,
            "action": self.action,
            "actor": self.actor,
            "ip": self.ip,
            "correlationId": self.correlation_id,
            "detail": self.detail,
        }

    def one_line(self) -> str:
        """Presentación de la fila en una línea de terminal."""
        when = format_instant(self.created_at) or "????-??-?? ??:??:??"
        actor = self.actor or "-"
        detail = f" — {self.detail}" if self.detail else ""
        return f"{when} {self.level:<5} {self.channel:<10} {self.action:<40} {actor}{detail}"


@dataclass(slots=True)
class SystemIncident:
    """Una incidencia del registro del sistema (``/api/system/logs``)."""

    id: int | None = None
    created_at: datetime | None = None
    level: str = "ERROR"
    source: str = "api"
    message: str = ""
    detail: str | None = None
    username: str | None = None
    path: str | None = None
    http_method: str | None = None
    http_status: int | None = None
    resolved: bool = False
    resolved_by: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)

    @classmethod
    def from_json(cls, raw: dict[str, Any]) -> SystemIncident:
        status = raw.get("httpStatus")
        return cls(
            id=raw.get("id") if isinstance(raw.get("id"), int) else None,
            created_at=parse_instant(raw.get("createdAt") or raw.get("created_at")),
            level=str(raw.get("level") or "ERROR").upper(),
            source=str(raw.get("source") or "api"),
            message=str(raw.get("message") or ""),
            detail=_text(raw.get("detail")),
            username=_text(raw.get("username")),
            path=_text(raw.get("path")),
            http_method=_text(raw.get("httpMethod") or raw.get("http_method")),
            http_status=status if isinstance(status, int) else None,
            resolved=bool(raw.get("resolved", False)),
            resolved_by=_text(raw.get("resolvedBy") or raw.get("resolved_by")),
        )

    def one_line(self) -> str:
        when = format_instant(self.created_at) or "????-??-?? ??:??:??"
        state = "cerrada" if self.resolved else "abierta"
        route = f" {self.http_method or ''} {self.path or ''}".rstrip()
        status = f" [{self.http_status}]" if self.http_status else ""
        head = f"#{self.id or '?'} {when} {self.level:<5} {self.source:<15} {state:<8}"
        return f"{head}{route}{status} {self.message}"
