"""Línea de órdenes de la comprobación de dependencias.

Códigos de salida, como el resto de herramientas del repositorio:
``0`` política cumplida, ``1`` hay avisos que incumplen la política (o la
política caducó), ``2`` uso o entrada incorrectos.
"""

from __future__ import annotations

import argparse
import datetime as dt
import sys

from .maven import MavenAuditError, fetch_advisories, load_coordinates
from .model import NpmAuditError, load_npm_audit
from .policy import Policy, PolicyError, Result

_PHASE = "serenity-deps-audit"
DEFAULT_POLICY = ".deps-audit.json"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog=_PHASE,
        description=(
            "Comprueba las dependencias contra la política del repositorio: el "
            "informe de `npm audit --json` (check) o la lista de `mvn dependency:list` "
            "cruzada con la GitHub Advisory Database (check-maven). Falla con los "
            "avisos nuevos y avisa de los aceptados cuya fecha de revisión ha pasado."
        ),
    )
    parser.add_argument("--version", action="version", version=f"{_PHASE} 1.1.0")
    commands = parser.add_subparsers(dest="command", required=True)

    check = commands.add_parser("check", help="aplica la política a un informe de npm audit")
    check.add_argument(
        "report",
        nargs="?",
        default="-",
        help="informe JSON (por defecto, la entrada estándar; '-' también lo es)",
    )
    _common_options(check)
    check.set_defaults(handler=_cmd_check)

    maven = commands.add_parser(
        "check-maven",
        help="aplica la política a las dependencias Maven (GitHub Advisory Database)",
    )
    maven.add_argument(
        "dependencies",
        nargs="?",
        default="-",
        help=(
            "salida de `mvn dependency:list` o un fichero con una coordenada "
            "grupo:artefacto:versión por línea (por defecto, la entrada estándar)"
        ),
    )
    maven.add_argument(
        "--token",
        default="",
        help="token de GitHub (por defecto GITHUB_TOKEN o GH_TOKEN; sin token la cuota es menor)",
    )
    _common_options(maven)
    maven.set_defaults(handler=_cmd_check_maven)
    return parser


def _common_options(command: argparse.ArgumentParser) -> None:
    command.add_argument(
        "--policy", default=DEFAULT_POLICY, help=f"política a aplicar (por defecto {DEFAULT_POLICY})"
    )
    command.add_argument(
        "--format",
        choices=("text", "md", "github"),
        default="text",
        help="texto legible, tabla Markdown (para el resumen de la CI) o anotaciones de GitHub",
    )
    command.add_argument(
        "--today",
        default="",
        help="fecha que se considera «hoy» (YYYY-MM-DD), para pruebas y simulaciones",
    )
    command.add_argument(
        "--quiet",
        action="store_true",
        help="solo el veredicto final",
    )


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        return args.handler(args)
    except (NpmAuditError, MavenAuditError, PolicyError) as error:
        print(f"{_PHASE}: {error}", file=sys.stderr)
        return 2


# ── Órdenes ─────────────────────────────────────────────────────────────────


def _cmd_check(args: argparse.Namespace) -> int:
    policy = Policy.load(args.policy, ecosystem="npm")
    return _judge(policy, load_npm_audit(args.report), args, "npm")


def _cmd_check_maven(args: argparse.Namespace) -> int:
    policy = Policy.load(args.policy, ecosystem="maven")
    coordinates = load_coordinates(args.dependencies)
    advisories = fetch_advisories(coordinates, token=args.token or None)
    if not args.quiet:
        print(f"{len(coordinates)} coordenadas Maven consultadas en la GitHub Advisory Database")
    return _judge(policy, advisories, args, "maven")


def _judge(policy: Policy, advisories: list, args: argparse.Namespace, label: str) -> int:
    today = (
        dt.date.fromisoformat(args.today)
        if args.today
        else dt.datetime.now(dt.timezone.utc).date()
    )
    result = policy.evaluate(advisories, today)
    if not args.quiet:
        _render(result, args.format, label)
    _verdict(result, args.format)
    return 0 if result.ok else 1


# ── Salida ──────────────────────────────────────────────────────────────────


def _render(result: Result, fmt: str, label: str = "npm") -> None:
    if fmt == "md":
        print(_markdown(result, label))
        return
    if fmt == "github":
        _render_github(result)
        return
    _render_text(result)


def _summary_line(result: Result) -> str:
    counts = {severity: 0 for severity in ("critical", "high", "moderate", "low", "info")}
    shown = result.blocking + result.below
    shown += [advisory for advisory, _ in result.accepted] + [advisory for advisory, _ in result.expired]
    for advisory in shown:
        counts[advisory.severity] += 1
    parts = [
        f"{counts[name]} {name}"
        for name in ("critical", "high", "moderate", "low", "info")
        if counts[name]
    ]
    umbrella = f"umbral {result.policy.fail_at}"
    return f"{result.total} avisos ({', '.join(parts) or 'ninguno'}) · aceptados {len(result.accepted)} · {umbrella}"


def _render_text(result: Result) -> None:
    print(_summary_line(result))
    if result.blocking:
        print("\nSin aceptar y por encima del umbral:")
        for advisory in result.blocking:
            print(f"  ✖ {advisory}")
            if advisory.vulnerable:
                print(f"      versiones afectadas: {advisory.vulnerable}")
            if advisory.url:
                print(f"      {advisory.url}")
    if result.expired:
        print("\nAceptados con la revisión caducada:")
        for advisory, accepted in result.expired:
            print(f"  ✖ {advisory}")
            print(f"      se aceptó hasta {accepted.review_by}: {accepted.reason[:100]}")
    if result.stale_expired:
        print("\nAceptados que ya no aparecen y con la revisión caducada (se pueden borrar):")
        for identifier in result.stale_expired:
            print(f"  · {identifier}")
    if result.stale and not result.stale_expired:
        print("\nAceptados que ya no aparecen en el informe (se pueden borrar de la política):")
        for identifier in result.stale:
            print(f"  · {identifier}")


def _render_github(result: Result) -> None:
    for advisory in result.blocking:
        print(
            f"::error title=Aviso sin aceptar::{advisory.severity} · {advisory.package} · "
            f"{advisory.identifier} · {advisory.title}"
        )
    for advisory, accepted in result.expired:
        print(
            f"::error title=Revisión caducada::{advisory.package} · {advisory.identifier} se aceptó "
            f"hasta {accepted.review_by}"
        )
    for identifier in result.stale:
        print(f"::notice title=Política limpiable::el aviso {identifier} ya no aparece; se puede borrar")


def _markdown(result: Result, label: str = "npm") -> str:
    lines = [f"**Dependencias ({label})** — {_summary_line(result)}", ""]
    if result.blocking:
        lines += ["| Gravedad | Paquete | Aviso |", "| --- | --- | --- |"]
        lines += [
            f"| {advisory.severity} | `{advisory.package}` | "
            f"[{advisory.identifier}]({advisory.url or '#'}) |"
            for advisory in result.blocking
        ]
        lines.append("")
    else:
        lines.append("Sin avisos sin aceptar por encima del umbral.")
    if result.expired or result.stale_expired:
        caducados = sorted({advisory.identifier for advisory, _ in result.expired} | set(result.stale_expired))
        lines += ["", "Aceptados con la revisión caducada: " + ", ".join(caducados)]
    if result.policy_expired and result.policy.review_by:
        lines += ["", f"La política caducó el **{result.policy.review_by}**: toca revisarla."]
    return "\n".join(lines)


def _verdict(result: Result, fmt: str) -> None:
    """Última línea: el veredicto, también como anotación si es para GitHub."""
    if result.ok:
        message = "política de dependencias cumplida"
        print(f"✔ {message}", file=sys.stderr if fmt != "github" else sys.stdout)
        if fmt == "github":
            print(f"::notice::{message}")
        return
    if result.policy_expired and result.policy.review_by:
        message = (
            f"la política de dependencias caducó el {result.policy.review_by}: "
            "revísala y renueva o arregla"
        )
    elif result.blocking:
        message = (
            f"{len(result.blocking)} aviso(s) sin aceptar por encima del umbral "
            f"{result.policy.fail_at}"
        )
    elif result.expired:
        message = f"{len(result.expired)} aviso(s) aceptado(s) con la revisión caducada"
    else:
        message = "hay avisos aceptados que ya no aparecen y con la revisión caducada"
    print(f"✖ {message}", file=sys.stderr)
    if fmt == "github":
        print(f"::error::{message}")
