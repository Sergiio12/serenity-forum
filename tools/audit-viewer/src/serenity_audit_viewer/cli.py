"""Línea de órdenes de la consola de auditoría.

    serenity-audit-viewer --demo                      # ábrela con datos de ejemplo
    serenity-audit-viewer --source volcado.ndjson     # ábrela con un volcado
    serenity-audit-viewer --source http://localhost:8080 --token $TOKEN
    serenity-audit-viewer stats --source volcado.ndjson --format md
    serenity-audit-viewer export --source … --out informe.md --redact
    serenity-audit-viewer demo --out volcado.ndjson
    serenity-audit-viewer selftest                    # comprueba que la ventana se construye

La ventana es opcional: ``stats``, ``export`` y ``pii`` funcionan sin pantalla, así
que valen para la CI y para una máquina sin entorno gráfico.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import __version__
from .demo import sample_ndjson
from .filters import FilterError, parse
from .model import AuditEvent
from .redact import hits
from .report import FORMATS, to_csv, to_json, to_markdown, to_ndjson
from .sources import ApiOptions, SourceError, fetch_actions, load
from .stats import summarize

__all__ = ["build_parser", "main"]

_PROGRAM = "serenity-audit-viewer"


def build_parser() -> argparse.ArgumentParser:
    """Construye el analizador de argumentos."""
    parser = argparse.ArgumentParser(
        prog=_PROGRAM,
        description="Consola de escritorio para auditar el foro Serenity: lee el registro de "
        "seguridad de la API o de un volcado NDJSON y lo filtra, resume y exporta.",
    )
    parser.add_argument("command", nargs="?", default="gui", choices=("gui", "stats", "export", "pii", "demo", "selftest"))
    parser.add_argument("--source", default="", help="volcado NDJSON/JSON/CSV o URL de la API")
    parser.add_argument("--token", default="", help="token de administración para la API en vivo")
    parser.add_argument("--filter", default="", help="expresión de filtro (ver README)")
    parser.add_argument("--demo", action="store_true", help="usa el volcado de ejemplo")
    parser.add_argument("--redact", action="store_true", help="anonimiza los datos personales al exportar")
    parser.add_argument("--out", type=Path, default=None, help="fichero de salida (export/demo)")
    parser.add_argument("--format", choices=FORMATS + ("text",), default="text", help="formato de salida")
    parser.add_argument("--limit", type=int, default=1000, help="máximo de eventos a pedir a la API")
    parser.add_argument("--count", type=int, default=60, help="eventos del volcado de ejemplo")
    parser.add_argument("--light", action="store_true", help="usa el tema claro en la ventana")
    parser.add_argument("--title", default="Serenity · Auditoría", help="título de la ventana")
    parser.add_argument("--version", action="version", version=f"{_PROGRAM} {__version__}")
    return parser


def main(argv: list[str] | None = None) -> int:
    """Punto de entrada."""
    args = build_parser().parse_args(argv)
    try:
        return _dispatch(args)
    except (SourceError, FilterError) as error:
        print(f"{_PROGRAM}: {error}", file=sys.stderr)
        return 2


def _dispatch(args: argparse.Namespace) -> int:
    if args.command == "demo":
        return _cmd_demo(args)
    if args.command == "selftest":
        return _cmd_selftest(args)

    events = _load_events(args)
    spec = parse(args.filter)
    selected = spec.apply(events)

    if args.command == "stats":
        return _cmd_stats(selected, args)
    if args.command == "export":
        return _cmd_export(selected, args)
    if args.command == "pii":
        return _cmd_pii(selected)
    return _cmd_gui(selected, args, events)


# ── Órdenes ─────────────────────────────────────────────────────────────────
def _cmd_gui(selected: list[AuditEvent], args: argparse.Namespace, all_events: list[AuditEvent]) -> int:
    try:
        from .ui.app import run
    except ImportError as error:  # pragma: no cover - depende del Python del sistema
        print(
            f"{_PROGRAM}: esta instalación de Python no trae Tkinter ({error}).\n"
            "           Instálalo (Debian/Ubuntu: python3-tk) o usa `stats`/`export`, que no "
            "necesitan pantalla.",
            file=sys.stderr,
        )
        return 2

    def reload_source(expression: str) -> None:
        print(f"(recarga pedida con el filtro: {expression or 'ninguno'})")

    print(f"Abriendo la consola con {len(selected)} de {len(all_events)} eventos…")
    run(selected, title=args.title, dark=not args.light, search=reload_source)
    return 0


def _cmd_stats(events: list[AuditEvent], args: argparse.Namespace) -> int:
    summary = summarize(events)
    if args.format == "json":
        print(json.dumps(_summary_payload(summary), ensure_ascii=False, indent=2))
    elif args.format == "md":
        sys.stdout.write(to_markdown(events, summary, redact=args.redact, limit=0))
    else:
        print(f"Eventos:            {summary.total}")
        print(f"Periodo:            {summary.span}")
        print(f"Piden atención:     {summary.critical_and_warning}")
        print(f"Por gravedad:       {_pairs(summary.by_severity)}")
        print(f"Por área:           {_pairs(summary.by_category)}")
        print(f"Acciones frecuentes: {_pairs(summary.by_action, 6)}")
        print(f"Miembros activos:   {_pairs(summary.by_actor, 6)}")
        print(f"Miembros en riesgo: {_pairs(summary.flagged_actors, 6) or '—'}")
        print(f"Hora más cargada:   {summary.by_hour.most_common(1)[0] if summary.by_hour else '—'}")
    return 0


def _cmd_export(events: list[AuditEvent], args: argparse.Namespace) -> int:
    if args.out is None:
        print(f"{_PROGRAM}: `export` necesita --out FICHERO", file=sys.stderr)
        return 2
    fmt = "md" if args.format == "text" and args.out.suffix == ".md" else (
        args.out.suffix.lstrip(".") if args.format == "text" else args.format
    )
    if fmt == "md":
        content = to_markdown(events, summarize(events), redact=args.redact)
    elif fmt == "csv":
        content = to_csv(events, redact=args.redact)
    elif fmt == "json":
        content = to_json(events, redact=args.redact)
    else:
        content = to_ndjson(events, redact=args.redact)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(content, encoding="utf-8")
    print(f"✔ {len(events)} eventos escritos en {args.out} ({fmt}{', anonimizado' if args.redact else ''})")
    return 0


def _cmd_pii(events: list[AuditEvent]) -> int:
    found = 0
    for event in events:
        for hit in hits(event.detail):
            found += 1
            print(f"evento {event.id:>6}  {event.created_at:%Y-%m-%d %H:%M}  {hit}")
    if not found:
        print("Sin datos personales detectables en los eventos seleccionados.")
        return 0
    print(f"\n{found} coincidencias. Expórtalos con --redact para anonimizarlos.")
    return 0


def _cmd_demo(args: argparse.Namespace) -> int:
    content = sample_ndjson(count=args.count)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(content, encoding="utf-8")
        print(f"✔ Volcado de ejemplo ({args.count} eventos) escrito en {args.out}")
    else:
        sys.stdout.write(content)
    return 0


def _cmd_selftest(args: argparse.Namespace) -> int:
    """Comprueba que la ventana se puede construir (y la cierra enseguida)."""
    events = _load_events(args)
    try:
        import tkinter  # noqa: F401
    except ImportError as error:
        print(f"Tkinter no está disponible en este Python ({error})")
        return 1

    try:
        from .ui.app import AuditWindow
    except ImportError as error:  # pragma: no cover
        print(f"La interfaz no se pudo importar: {error}")
        return 1

    try:
        window = AuditWindow(events[:50], title="selftest")
    except Exception as error:  # noqa: BLE001 — sin pantalla Tk falla de muchas formas
        print(f"Sin pantalla utilizable: {error}")
        return 0
    window.refresh()
    rows = len(window.table.get_children())
    window.root.update_idletasks()
    window.root.destroy()
    print(f"✔ La ventana se construyó y pintó {rows} filas")
    return 0


# ── Apoyo ───────────────────────────────────────────────────────────────────
def _load_events(args: argparse.Namespace) -> list[AuditEvent]:
    if args.demo:
        from .sources import load_text

        return load_text(".ndjson", sample_ndjson(count=args.count), source="demo")
    if not args.source:
        raise SourceError(
            "indica --source (un volcado .ndjson/.json/.csv o la URL de la API) o --demo"
        )
    if args.source.startswith(("http://", "https://")):
        options = ApiOptions.from_url(args.source, token=args.token, limit=args.limit)
        from .sources import fetch_api

        events = fetch_api(options, progress=_progress)
        catalogue = fetch_actions(options)
        if catalogue:
            print(f"· catálogo de la API: {len(catalogue)} códigos de acción")
        return events
    return load(args.source, progress=_progress)


def _progress(message: str) -> None:
    """Aviso de progreso: siempre por stderr, para no ensuciar la salida de datos."""
    print(f"· {message}", file=sys.stderr)


def _summary_payload(summary) -> dict:
    return {
        "total": summary.total,
        "span": summary.span,
        "first": summary.first.isoformat() if summary.first else None,
        "last": summary.last.isoformat() if summary.last else None,
        "bySeverity": dict(summary.by_severity),
        "byCategory": dict(summary.by_category),
        "byAction": dict(summary.by_action),
        "byActor": dict(summary.by_actor),
        "flaggedActors": dict(summary.flagged_actors),
        "requiresAttention": summary.critical_and_warning,
    }


def _pairs(counter, limit: int = 4) -> str:
    return ", ".join(f"{name} ({count})" for name, count in counter.most_common(limit)) or "—"


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
