"""Resúmenes del diario para terminal e informe."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime

from serenity_journal_inspector.model import JournalEvent


@dataclass(slots=True)
class Summary:
    """Las cifras de un lote de eventos: tipadas para no adivinar."""

    total: int = 0
    channels: list[tuple[str, int]] = field(default_factory=list)
    levels: list[tuple[str, int]] = field(default_factory=list)
    top_actors: list[tuple[str, int]] = field(default_factory=list)
    top_actions: list[tuple[str, int]] = field(default_factory=list)
    first: datetime | None = None
    last: datetime | None = None


def summarize(events: list[JournalEvent], top: int = 5) -> Summary:
    """Canales y niveles completos; actores y acciones recortadas al top."""
    if not events:
        return Summary()
    moments = [event.created_at for event in events if event.created_at]
    return Summary(
        total=len(events),
        channels=Counter(event.channel for event in events).most_common(),
        levels=Counter(event.level for event in events).most_common(),
        top_actors=Counter(event.actor for event in events if event.actor).most_common(top),
        top_actions=Counter(event.action for event in events if event.action).most_common(top),
        first=min(moments) if moments else None,
        last=max(moments) if moments else None,
    )


def render_summary(events: list[JournalEvent], top: int = 5) -> str:
    data = summarize(events, top)
    lines: list[str] = [f"Eventos analizados: {data.total}"]
    if data.total == 0:
        lines.append("Nada que mostrar con este criterio.")
        return "\n".join(lines)
    if data.first and data.last:
        window = f"{_instant(data.first)} → {_instant(data.last)} ({_span(data.first, data.last)})"
        lines.append(f"Ventana: {window}")
    lines.append("")
    lines.append("Por canal:     " + _pairs(data.channels))
    lines.append("Por nivel:     " + _pairs(data.levels))
    lines.append("Actores top:   " + _pairs(data.top_actors))
    lines.append("Acciones top:  " + _pairs(data.top_actions))
    return "\n".join(lines)


def _pairs(items: list[tuple[str, int]]) -> str:
    if not items:
        return "-"
    return " · ".join(f"{key} ×{count}" for key, count in items)


def _instant(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%d %H:%M:%S")


def _span(first: datetime, last: datetime) -> str:
    seconds = int((last - first).total_seconds())
    if seconds < 60:
        return f"{seconds} s"
    if seconds < 3600:
        return f"{seconds // 60} min"
    hours, minutes = divmod(seconds // 60, 60)
    return f"{hours} h {minutes} min"
