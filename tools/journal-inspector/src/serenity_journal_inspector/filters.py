"""Filtrado uniforme de eventos del diario.

Una única clase criterio para todas las órdenes (`tail`, `stats`, `export`,
`correlate --also`) y para los tests: la lógica de pertenencia vive en un
único sitio y se computa del lado del cliente, así funciona igual contra un
volcado NDJSON y contra la API en vivo.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from serenity_journal_inspector.model import JournalEvent


@dataclass(slots=True)
class JournalCriteria:
    """Todo es opcional; lo vacío no filtra."""

    channel: str | None = None
    level: str | None = None
    """Nivel exacto o umbral: ``WARN`` admite ``WARN`` y ``ERROR``."""
    exact_level: bool = False
    actor: str | None = None
    ip: str | None = None
    term: str | None = None
    """Subcadena buscada en acción, detalle y actor, sin distinguir mayúsculas."""
    since: datetime | None = None
    until: datetime | None = None

    def accepts(self, event: JournalEvent) -> bool:
        if self.channel and event.channel != self.channel:
            return False
        if self.level:
            if self.exact_level:
                if event.level != self.level:
                    return False
            else:
                order = {"INFO": 0, "WARN": 1, "ERROR": 2}
                if order.get(event.level, 0) < order.get(self.level, 0):
                    return False
        if self.actor and (event.actor or "").lower() != self.actor.lower():
            return False
        if self.ip and event.ip != self.ip:
            return False
        if self.since and event.created_at and event.created_at < self.since:
            return False
        if self.until and event.created_at and event.created_at > self.until:
            return False
        if self.term:
            needle = self.term.lower()
            hay = " ".join(
                part for part in (event.action, event.detail, event.actor) if part
            ).lower()
            if needle not in hay:
                return False
        return True


def select(events: list[JournalEvent], criteria: JournalCriteria) -> list[JournalEvent]:
    """Selección inmutable en el tiempo de entrada (ya ordenada en la fuente)."""
    return [event for event in events if criteria.accepts(event)]
