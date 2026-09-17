"""Reconstrucción de la cadena de incidentes.

El foro marca cada petición y reacción con un ``correlation_id`` único: la
visita fallida del visitante, el vistazo del panel, la sanción después de
ella… todo parece partes sueltas en el diario hasta que se agrupa con la
misma marca. Esta utilidad devuelve **la secuencia completa, en el orden en
que ocurrió y cruzando canales**, que es la vista que no existe en la
consola web.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

from serenity_journal_inspector.model import JournalEvent


@dataclass(slots=True)
class IncidenceChain:
    """Una cadena de correlación ya ordenada."""

    correlation_id: str
    events: list[JournalEvent] = field(default_factory=list)

    @property
    def first(self) -> datetime | None:
        return self.events[0].created_at if self.events else None

    @property
    def last(self) -> datetime | None:
        return self.events[-1].created_at if self.events else None

    @property
    def channels(self) -> list[str]:
        seen: list[str] = []
        for event in self.events:
            if event.channel not in seen:
                seen.append(event.channel)
        return seen

    @property
    def actors(self) -> list[str]:
        seen: list[str] = []
        for event in self.events:
            if event.actor and event.actor not in seen:
                seen.append(event.actor)
        return seen

    @property
    def ips(self) -> list[str]:
        seen: list[str] = []
        for event in self.events:
            if event.ip and event.ip not in seen:
                seen.append(event.ip)
        return seen

    def span_seconds(self) -> int | None:
        if self.first and self.last:
            return int((self.last - self.first).total_seconds())
        return None


def chain(events: list[JournalEvent], correlation_id: str) -> IncidenceChain:
    """Filtra una marca y la ordena por tiempo (los que no tienen fecha, al final)."""

    def sortable(event: JournalEvent) -> tuple[int, str, int]:
        if event.created_at:
            return (0, event.created_at.isoformat(), event.id or 0)
        return (1, "", event.id or 0)

    selected = [event for event in events if event.correlation_id == correlation_id]
    return IncidenceChain(correlation_id=correlation_id, events=sorted(selected, key=sortable))


def top_chains(events: list[JournalEvent], minimum: int = 2, top: int = 10) -> list[IncidenceChain]:
    """Las marcas con más eventos (al menos ``minimum``), para detectar pulsos."""
    grouped: dict[str, list[JournalEvent]] = {}
    for event in events:
        if event.correlation_id:
            grouped.setdefault(event.correlation_id, []).append(event)
    chains: list[IncidenceChain] = []
    for correlation_id in grouped:
        candidate = chain(events, correlation_id)
        if len(candidate.events) >= minimum:
            chains.append(candidate)
    chains.sort(key=lambda c: len(c.events), reverse=True)
    return chains[:top]


def render_chain(incidence: IncidenceChain) -> str:
    """Texto de la cadena: cabecera con el tramo y cada paso en orden."""
    lines: list[str] = [f"Cadena {incidence.correlation_id} — {len(incidence.events)} evento(s)"]
    if not incidence.events:
        lines.append("Sin eventos con esa marca en la selección actual.")
        return "\n".join(lines)
    span = incidence.span_seconds()
    lines.append(
        f"Tramo:  {incidence.first:%Y-%m-%d %H:%M:%S} → "
        + (f"{incidence.last:%Y-%m-%d %H:%M:%S}" if incidence.last else "?")
        + (f" ({span} s)" if span is not None else "")
    )
    lines.append(f"Canales: {' → '.join(incidence.channels)}")
    if incidence.actors:
        lines.append(f"Actores: {', '.join(incidence.actors)}")
    if incidence.ips:
        lines.append(f"IPs:     {', '.join(incidence.ips)}")
    lines.append("")
    for step, event in enumerate(incidence.events, start=1):
        lines.append(f"{step:>2}. {event.one_line()}")
    return "\n".join(lines)
