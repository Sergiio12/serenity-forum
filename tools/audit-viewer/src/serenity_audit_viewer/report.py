"""Salidas del registro: CSV para la hoja de cálculo, NDJSON para otra máquina,
Markdown para adjuntar a una incidencia.

Todo pasa por aquí, así que la anonimización (``redact=True``) se aplica igual
se exporte como se exporte.
"""

from __future__ import annotations

import csv
import io
import json

from .model import AuditEvent
from .redact import hits
from .stats import Summary

__all__ = ["FORMATS", "to_csv", "to_json", "to_markdown", "to_ndjson"]

#: Formatos ofrecidos por ``--format``.
FORMATS = ("csv", "ndjson", "json", "md")

_CSV_COLUMNS = ("id", "createdAt", "severity", "category", "actor", "action", "label", "detail")


def to_csv(events: list[AuditEvent], redact: bool = False) -> str:
    """El registro filtrado como CSV (una fila por evento)."""
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=list(_CSV_COLUMNS), lineterminator="\n")
    writer.writeheader()
    for event in events:
        writer.writerow(event.as_row(redact=redact))
    return buffer.getvalue()


def to_ndjson(events: list[AuditEvent], redact: bool = False) -> str:
    """El registro filtrado como NDJSON (el mismo contrato que sirve la API)."""
    return "".join(
        json.dumps(event.to_dict(redact=redact), ensure_ascii=False) + "\n" for event in events
    )


def to_json(events: list[AuditEvent], redact: bool = False) -> str:
    """El registro filtrado como un único documento JSON."""
    payload = [event.to_dict(redact=redact) for event in events]
    return json.dumps(payload, ensure_ascii=False, indent=2) + "\n"


def to_markdown(
    events: list[AuditEvent],
    summary: Summary,
    redact: bool = False,
    limit: int = 200,
    title: str = "Informe de auditoría",
) -> str:
    """Informe listo para pegar en una incidencia o en un correo interno."""
    lines = [
        f"# {title}",
        "",
        f"- **Eventos:** {summary.total}",
        f"- **Periodo:** {summary.span}",
        (
            f"- **Piden atención:** {summary.critical_and_warning} "
            f"({summary.by_severity.get('critical', 0)} graves, "
            f"{summary.by_severity.get('warning', 0)} de aviso)"
        ),
        f"- **Anonimizado:** {'sí' if redact else 'no'}",
        "",
        "## Por gravedad",
        "",
        _table([(name, str(count)) for name, count in sorted(summary.by_severity.items())]),
        "",
        "## Acciones más frecuentes",
        "",
        _table([(action, str(count)) for action, count in summary.top(summary.by_action, 10)]),
        "",
        "## Miembros con más eventos de riesgo",
        "",
        _table([(actor, str(count)) for actor, count in summary.top(summary.flagged_actors, 10)])
        if summary.flagged_actors
        else "_Ninguno._",
        "",
        "## Detalle",
        "",
        "| Cuándo | Gravedad | Miembro | Acción | Detalle |",
        "| --- | --- | --- | --- | --- |",
    ]
    for event in events[:limit]:
        row = event.as_row(redact=redact)
        detail = row["detail"].replace("|", "\\|").replace("\n", " ")
        lines.append(
            f"| {row['createdAt']} | {row['severity']} | {row['actor']} | {row['action']} | {detail} |"
        )
    if len(events) > limit:
        lines += ["", f"_…y {len(events) - limit} eventos más (el detalle se corta en {limit})._"]
    lines.append("")
    return "\n".join(lines)


def audit_notes(events: list[AuditEvent]) -> list[str]:
    """Avisos sobre datos personales que hay en los eventos (sin taparlos)."""
    found: list[str] = []
    for event in events:
        for hit in hits(event.detail):
            found.append(f"evento {event.id}: {hit}")
    return found


def _table(rows: list[tuple[str, str]]) -> str:
    if not rows:
        return "_Sin datos._"
    lines = [f"| {len(rows)} filas | eventos |", "| --- | --- |"]
    lines += [f"| {name} | {count} |" for name, count in rows]
    return "\n".join(lines)
