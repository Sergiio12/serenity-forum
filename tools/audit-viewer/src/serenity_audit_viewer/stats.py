"""Resúmenes del registro: qué pasó, cuándo, quién y de qué gravedad.

Los cálculos viven aquí —fuera de la ventana— para poder probarlos sin pantalla
y para que el mismo resumen alimente la interfaz, el informe Markdown y el JSON
que se adjunta a una incidencia.
"""

from __future__ import annotations

import datetime as dt
from collections import Counter
from dataclasses import dataclass, field

from .model import SEVERITIES, AuditEvent

__all__ = ["Summary", "busiest_hour", "summarize"]


@dataclass
class Summary:
    """Foto del registro filtrado."""

    total: int = 0
    first: dt.datetime | None = None
    last: dt.datetime | None = None
    by_severity: Counter[str] = field(default_factory=Counter)
    by_category: Counter[str] = field(default_factory=Counter)
    by_action: Counter[str] = field(default_factory=Counter)
    by_actor: Counter[str] = field(default_factory=Counter)
    by_hour: Counter[str] = field(default_factory=Counter)
    flagged_actors: Counter[str] = field(default_factory=Counter)
    actors_without_events: int = 0

    @property
    def span(self) -> str:
        """Rango temporal cubierto, en una línea."""
        if not self.first or not self.last:
            return "sin eventos"
        same_day = self.first.date() == self.last.date()
        start = self.first.strftime("%Y-%m-%d %H:%M")
        end = self.last.strftime("%H:%M" if same_day else "%Y-%m-%d %H:%M")
        return f"{start} → {end}"

    @property
    def critical_and_warning(self) -> int:
        """Cuántos eventos piden atención (graves o de aviso)."""
        return self.by_severity.get("critical", 0) + self.by_severity.get("warning", 0)

    def top(self, counter: Counter[str], limit: int = 5) -> list[tuple[str, int]]:
        """Los ``limit`` valores más frecuentes de un contador."""
        return counter.most_common(limit)


def summarize(events: list[AuditEvent]) -> Summary:
    """Calcula el resumen de una colección de eventos."""
    summary = Summary(total=len(events))
    if not events:
        return summary

    ordered = sorted(events, key=lambda event: event.created_at)
    summary.first = ordered[0].created_at
    summary.last = ordered[-1].created_at

    for event in ordered:
        summary.by_severity[event.severity] += 1
        summary.by_category[event.category] += 1
        summary.by_action[event.action] += 1
        summary.by_hour[busiest_key(event)] += 1
        if event.actor.strip():
            summary.by_actor[event.actor] += 1
            if event.severity in ("warning", "critical"):
                summary.flagged_actors[event.actor] += 1
        else:
            summary.actors_without_events += 1
    return summary


def busiest_key(event: AuditEvent) -> str:
    """Clave horaria de un evento (``YYYY-MM-DDTHH``) para el histograma."""
    return event.created_at.astimezone().strftime("%Y-%m-%dT%H")


def busiest_hour(summary: Summary) -> tuple[str, int] | None:
    """La hora con más eventos, o ``None`` si no hay datos."""
    return summary.by_hour.most_common(1)[0] if summary.by_hour else None


def severity_order() -> tuple[str, ...]:
    """Gravedades en su orden canónico, para pintar siempre igual."""
    return SEVERITIES
