"""Interfaz de línea de órdenes del inspector del diario.

Todas las órdenes comparten el mismo contrato de fuente:

- ``--source archivo.ndjson``            volcado local (el que escribe
  ``export --format ndjson`` o ``demo``).
- ``--source http://localhost:8080 --token $TOKEN``   el foro en vivo, con una
  cuenta **ADMIN** (el diario no baja al staff, por diseño del ADR 0007).

Códigos de salida: ``0`` todo bien, ``1`` nada que mostrar o incidencia en la
orden (p. ej. cadena no encontrada), ``2`` uso incorrecto o fuente ilegible.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from serenity_journal_inspector import __version__, correlate, demo, report, stats
from serenity_journal_inspector.filters import JournalCriteria, select
from serenity_journal_inspector.model import (
    JournalEvent,
    parse_instant,
)
from serenity_journal_inspector.sources import (
    DEFAULT_LIMIT,
    LiveClient,
    SourceError,
    events_from_file,
    incidents_from_file,
)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="serenity-journal-inspector",
        description="Inspector del diario de eventos unificado del foro (2.19.0+).",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    def add_source(target: argparse.ArgumentParser) -> None:
        group = target.add_argument_group("fuente (obligatoria salvo en demo/selftest)")
        group.add_argument("--source", metavar="ARCHIVO|URL",
                           help="volcado .ndjson local o base de la API en vivo (http://…)")
        group.add_argument("--token", metavar="TOKEN",
                           help="token Bearer de una cuenta ADMIN (solo fuente en vivo)")
        group.add_argument("--limit", type=int, default=DEFAULT_LIMIT,
                           help=f"máximo de filas leídas (por defecto {DEFAULT_LIMIT})")

    def add_filters(target: argparse.ArgumentParser) -> None:
        group = target.add_argument_group(
            "filtros (del lado del cliente, iguales en vivo y en volcado)")
        group.add_argument("--channel", choices=["audit", "security", "moderation", "system"])
        group.add_argument("--level", choices=["INFO", "WARN", "ERROR"],
                           help="umbral: WARN también enseña ERROR")
        group.add_argument("--exact-level", action="store_true",
                           help="el nivel filtra exacto en vez de por umbral")
        group.add_argument("--actor")
        group.add_argument("--ip")
        group.add_argument("--term", help="subcadena en acción, detalle y actor")
        group.add_argument("--since", help="ISO-8601, p. ej. 2026-09-10T00:00:00Z")
        group.add_argument("--until", help="ISO-8601")

    tail = sub.add_parser("tail", help="cola del diario con filtros, en una línea por evento")
    add_source(tail)
    add_filters(tail)

    summary = sub.add_parser("stats", help="resumen del lote: canales, niveles, actores, acciones")
    add_source(summary)
    add_filters(summary)

    chain_parser = sub.add_parser("correlate", help="cadena completa de un correlation_id")
    add_source(chain_parser)
    add_filters(chain_parser)
    mode = chain_parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--correlation", metavar="ID", help="la marca exacta a reconstruir")
    mode.add_argument("--pulses", action="store_true",
                      help="las cadenas más largas de la selección, una tras otra")
    chain_parser.add_argument("--minimum", type=int, default=3,
                              help="eventos mínimos por pulso con --pulses (por defecto 3)")

    export = sub.add_parser("export", help="escribe la selección en ndjson, csv o markdown")
    add_source(export)
    add_filters(export)
    export.add_argument("--format", choices=["ndjson", "csv", "md"], default="ndjson")
    export.add_argument("--out", metavar="ARCHIVO", help="sin --out, por la salida estándar")

    incidents = sub.add_parser("incidents", help="registro de incidencias del sistema")
    incidents.add_argument("--source", required=True, metavar="ARCHIVO|URL")
    incidents.add_argument("--token", metavar="TOKEN")
    incidents.add_argument("--level", choices=["INFO", "WARN", "ERROR"])
    incidents.add_argument("--origin", metavar="ORIGEN",
                           help="fuente de la incidencia (api, security…)")
    incidents.add_argument("--open", dest="open_only", action="store_true",
                           help="solo las abiertas")
    incidents.add_argument("--limit", type=int, default=DEFAULT_LIMIT)

    close = sub.add_parser("resolve", help="cierra incidencias abiertas (solo en vivo)")
    close.add_argument("--source", required=True, metavar="URL")
    close.add_argument("--token", required=True, metavar="TOKEN")
    target = close.add_mutually_exclusive_group(required=True)
    target.add_argument("--id", type=int, nargs="+", metavar="ID", help="una o varias por id")
    target.add_argument("--all", action="store_true", help="todas las abiertas (pide --yes)")
    close.add_argument("--yes", action="store_true", help="confirma el cierre masivo")

    demo_parser = sub.add_parser("demo", help="volcado de ejemplo con un pulso correlacionado")
    demo_parser.add_argument("--count", type=int, default=96)
    demo_parser.add_argument("--seed", type=int, default=42)
    demo_parser.add_argument("--out", metavar="ARCHIVO", required=True)

    sub.add_parser("selftest", help="comprobación rápida del entorno y de la lógica")

    return parser


def _criteria(args: argparse.Namespace) -> JournalCriteria:
    since = parse_instant(getattr(args, "since", None))
    until = parse_instant(getattr(args, "until", None))
    if getattr(args, "since", None) and since is None:
        raise SourceError("--since no se entiende como instante ISO-8601.")
    if getattr(args, "until", None) and until is None:
        raise SourceError("--until no se entiende como instante ISO-8601.")
    return JournalCriteria(
        channel=args.channel,
        level=args.level,
        exact_level=args.exact_level,
        actor=args.actor,
        ip=args.ip,
        term=args.term,
        since=since,
        until=until,
    )


def _live(args: argparse.Namespace) -> LiveClient:
    if not args.token:
        raise SourceError("La fuente en vivo exige --token de una cuenta ADMIN.")
    return LiveClient(args.source, args.token)


def _is_url(value: str) -> bool:
    return value.startswith("http://") or value.startswith("https://")


def _load_events(args: argparse.Namespace) -> list[JournalEvent]:
    """Eventos ya filtrados del lado del cliente, igual en vivo que en volcado."""
    criteria = _criteria(args)
    if _is_url(args.source):
        client = _live(args)
        events = client.events(
            channel=criteria.channel, level=args.level if args.exact_level else None,
            actor=criteria.actor, ip=criteria.ip, term=criteria.term,
            correlation=getattr(args, "correlation", None), limit=args.limit,
        )
    else:
        events = events_from_file(Path(args.source))
    return select(events, criteria)


def cmd_tail(args: argparse.Namespace) -> int:
    events = _load_events(args)
    if not events:
        print("Nada que mostrar con este criterio.")
        return 1
    for event in events:
        print(event.one_line())
    print(f"\n{len(events)} evento(s).")
    return 0


def cmd_stats(args: argparse.Namespace) -> int:
    events = _load_events(args)
    print(stats.render_summary(events))
    return 0 if events else 1


def cmd_correlate(args: argparse.Namespace) -> int:
    events = _load_events(args)
    if args.correlation:
        incidence = correlate.chain(events, args.correlation)
        print(correlate.render_chain(incidence))
        return 0 if incidence.events else 1
    chains = correlate.top_chains(events, minimum=args.minimum)
    if not chains:
        print(f"Ninguna cadena con {args.minimum} o más eventos en la selección.")
        return 1
    for index, incidence in enumerate(chains):
        print(correlate.render_chain(incidence))
        if index < len(chains) - 1:
            print("\n" + "-" * 72 + "\n")
    return 0


def cmd_export(args: argparse.Namespace) -> int:
    events = _load_events(args)
    if args.format == "ndjson":
        payload = report.export_ndjson(events)
    elif args.format == "csv":
        payload = report.export_csv(events)
    else:
        payload = report.export_markdown(events)
    if args.out:
        Path(args.out).write_text(payload, encoding="utf-8")
        print(f"{len(events)} evento(s) exportados a {args.out}.")
    else:
        sys.stdout.write(payload)
    return 0


def cmd_incidents(args: argparse.Namespace) -> int:
    if _is_url(args.source):
        client = _live(args)
        incidents = client.incidents(
            level=args.level, source=args.origin, open_only=args.open_only, limit=args.limit
        )
    else:
        incidents = incidents_from_file(Path(args.source))
        if args.level:
            order = {"INFO": 0, "WARN": 1, "ERROR": 2}
            incidents = [i for i in incidents
                         if order.get(i.level, 0) >= order.get(args.level, 0)]
        if args.origin:
            incidents = [i for i in incidents if i.source == args.origin]
        if args.open_only:
            incidents = [i for i in incidents if not i.resolved]
    if not incidents:
        print("Ninguna incidencia con este criterio.")
        return 1
    for incident in incidents:
        print(incident.one_line())
    print(f"\n{len(incidents)} incidencia(s).")
    return 0


def cmd_resolve(args: argparse.Namespace) -> int:
    client = LiveClient(args.source, args.token)
    if args.all:
        if not args.yes:
            raise SourceError("El cierre masivo exige confirmar con --yes.")
        closed = client.resolve_all()
        print(f"Cerradas {closed} incidencias abiertas.")
        return 0
    for incident_id in args.id:
        client.resolve_incident(incident_id)
        print(f"Incidencia #{incident_id} cerrada.")
    return 0


def cmd_demo(args: argparse.Namespace) -> int:
    events = demo.demo_events(count=args.count, seed=args.seed)
    Path(args.out).write_text(report.export_ndjson(events), encoding="utf-8")
    mark = next((event.correlation_id for event in events if event.id and event.id >= 9000), "-")
    print(f"{len(events)} eventos de ejemplo en {args.out}.")
    print(f"El pulso correlacionado lleva la marca: {mark}")
    print(f"Reconstrúyelo con: correlate --source {args.out} --correlation {mark}")
    return 0


def cmd_selftest(_args: argparse.Namespace) -> int:
    checks: list[tuple[str, bool]] = []
    events = demo.demo_events(count=96, seed=42)

    pulse = next(event for event in events if event.id and event.id >= 9000)
    incidence = correlate.chain(events, pulse.correlation_id or "")
    checks.append(("demo con pulso de 6 pasos", len(incidence.events) == 6))
    checks.append(("la cadena cruza 4 canales", len(incidence.channels) == 4))

    warning = select(events, JournalCriteria(level="WARN"))
    checks.append(("umbral WARN incluye ERROR", any(e.level == "ERROR" for e in warning)))
    exact = select(events, JournalCriteria(level="WARN", exact_level=True))
    checks.append(("nivel exacto excluye ERROR", all(e.level == "WARN" for e in exact)))

    intruders = select(events, JournalCriteria(ip="203.0.113.44"))
    checks.append(("filtro por IP del intruso", len(intruders) == 4))

    ndjson = report.export_ndjson(events)
    reloaded = [JournalEvent.from_json(line) for line in _read_lines(ndjson)]
    checks.append(("export → relectura estable", len(reloaded) == len(events)))

    summary = stats.summarize(events)
    checks.append(("resumen suma el total", summary.total == len(events)))

    ok = True
    for label, passed in checks:
        print(("✔" if passed else "✘") + " " + label)
        ok = ok and passed
    if not ok:
        return 2
    print(f"\nSelftest correcto — serenity-journal-inspector {__version__}.")
    return 0


def _read_lines(payload: str) -> list[dict]:
    import json

    return [json.loads(line) for line in payload.splitlines() if line.strip()]


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    handlers = {
        "tail": cmd_tail,
        "stats": cmd_stats,
        "correlate": cmd_correlate,
        "export": cmd_export,
        "incidents": cmd_incidents,
        "resolve": cmd_resolve,
        "demo": cmd_demo,
        "selftest": cmd_selftest,
    }
    handler = handlers[args.command]
    try:
        if handler in (cmd_tail, cmd_stats, cmd_correlate, cmd_export) and not args.source:
            raise SourceError("Falta --source: un volcado .ndjson o la URL de la API en vivo.")
        return handler(args)
    except SourceError as error:
        print(f"Error: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
