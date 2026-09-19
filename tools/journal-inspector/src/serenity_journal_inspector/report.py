"""Exportación del lote seleccionado: NDJSON, CSV o Markdown."""

from __future__ import annotations

import csv
import io
import json

from serenity_journal_inspector.model import JournalEvent, format_instant

CSV_FIELDS = ["createdAt", "level", "channel", "action", "actor", "ip", "correlationId", "detail"]


def export_ndjson(events: list[JournalEvent]) -> str:
    """Un evento por línea: el formato que lee el propio inspector después."""
    return "".join(
        json.dumps(event.to_json(), ensure_ascii=False, separators=(",", ":")) + "\n"
        for event in events
    )


def export_csv(events: list[JournalEvent]) -> str:
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=CSV_FIELDS, lineterminator="\n")
    writer.writeheader()
    for event in events:
        row = event.to_json()
        row["createdAt"] = format_instant(event.created_at)
        writer.writerow({field: row.get(field) for field in CSV_FIELDS})
    return buffer.getvalue()


def export_markdown(events: list[JournalEvent]) -> str:
    lines = [
        "| Momento | Nivel | Canal | Acción | Actor | IP | Detalle |",
        "| ------- | ----- | ----- | ------ | ----- | -- | ------- |",
    ]
    for event in events:
        lines.append(
            "| {when} | {level} | {channel} | {action} | {actor} | {ip} | {detail} |".format(
                when=format_instant(event.created_at) or "-",
                level=event.level,
                channel=event.channel,
                action=_cell(event.action),
                actor=_cell(event.actor),
                ip=_cell(event.ip),
                detail=_cell(event.detail),
            )
        )
    return "\n".join(lines) + "\n"


def _cell(value: str | None) -> str:
    if not value:
        return "-"
    return value.replace("|", "\\|").replace("\n", " ⏎ ")
