"""Interfaz de línea de órdenes de ``serenity-version``.

    serenity-version show                 # qué versión hay y dónde vive
    serenity-version check                # ¿está todo de acuerdo?
    serenity-version next minor           # cuál sería la siguiente
    serenity-version bump patch           # escribir la versión nueva en los cinco sitios
    serenity-version bump minor --tag     # …y etiquetarla (vX.Y.Z)
    serenity-version notes                # el cuerpo de la última versión (release notes)

Códigos de salida: ``0`` todo bien, ``1`` hay problemas, ``2`` error de uso.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path

from . import __version__
from .changelog import ChangelogError
from .gitops import Git, GitError
from .project import Project, ProjectError
from .semver import BUMP_KINDS, InvalidVersion

__all__ = ["build_parser", "main"]

_PROGRAM = "serenity-version"


def build_parser() -> argparse.ArgumentParser:
    """Construye el analizador de argumentos."""
    parser = argparse.ArgumentParser(
        prog=_PROGRAM,
        description="Versionado SemVer del foro Serenity: fuente única de verdad para "
        "pom.xml, package.json, el lockfile, el CHANGELOG y la insignia del README.",
    )
    parser.add_argument("--root", type=Path, default=None, help="raíz del repositorio")
    parser.add_argument(
        "--format",
        choices=("text", "json", "github"),
        default="text",
        help="formato de salida (github emite anotaciones para GitHub Actions)",
    )
    parser.add_argument("--version", action="version", version=f"{_PROGRAM} {__version__}")

    commands = parser.add_subparsers(dest="command", required=True)

    commands.add_parser("show", help="versión actual y dónde vive")

    check = commands.add_parser("check", help="verifica que los cinco sitios coinciden")
    check.add_argument(
        "--tag",
        action="store_true",
        help="compara además con la última etiqueta Git de versión",
    )
    check.add_argument(
        "--require-ahead",
        action="store_true",
        help=(
            "exige que la versión vaya por delante de la última etiqueta "
            "(para la CI: un cambio de código no se sube sin subir la versión)"
        ),
    )

    nxt = commands.add_parser("next", help="calcula la versión siguiente")
    nxt.add_argument("kind", choices=BUMP_KINDS)

    bump = commands.add_parser("bump", help="escribe la versión siguiente en todo el proyecto")
    bump.add_argument("kind", choices=BUMP_KINDS)
    bump.add_argument("--date", default=None, help="fecha de la entrada (YYYY-MM-DD)")
    bump.add_argument("--summary", default=None, help="primera línea de la entrada del CHANGELOG")
    bump.add_argument(
        "--dry-run", action="store_true", help="enseña lo que haría sin escribir nada"
    )
    bump.add_argument("--tag", action="store_true", help="crea la etiqueta anotada vX.Y.Z")

    notes = commands.add_parser("notes", help="notas de release de una versión")
    notes.add_argument("version", nargs="?", default=None, help="por defecto, la más reciente")
    notes.add_argument("--out", type=Path, default=None, help="escribe las notas en un fichero")

    tag = commands.add_parser("tag", help="etiqueta la versión actual sin cambiarla")
    tag.add_argument("--message", default=None, help="mensaje de la etiqueta anotada")
    return parser


def main(argv: list[str] | None = None) -> int:
    """Punto de entrada de la herramienta."""
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return _dispatch(args)
    except (ProjectError, ChangelogError, GitError, InvalidVersion) as error:
        print(f"{_PROGRAM}: {error}", file=sys.stderr)
        return 2


def _dispatch(args: argparse.Namespace) -> int:
    project = Project.locate(args.root)
    handlers = {
        "show": _cmd_show,
        "check": _cmd_check,
        "next": _cmd_next,
        "bump": _cmd_bump,
        "notes": _cmd_notes,
        "tag": _cmd_tag,
    }
    return handlers[args.command](project, args)


# ── Órdenes ─────────────────────────────────────────────────────────────────
def _cmd_show(project: Project, args: argparse.Namespace) -> int:
    versions = project.versions()
    reference = versions["apps/api-java/pom.xml"]
    if args.format == "json":
        _print_json(
            {
                "version": str(reference),
                "root": str(project.root),
                "locations": {site: (str(found) if found else None) for site, found in versions.items()},
            }
        )
        return 0

    print(f"Versión del foro: {reference}")
    print(f"Repositorio:      {project.root}")
    for site, found in versions.items():
        marker = "✔" if found == reference else "✖"
        print(f"  {marker} {site:<38} {found if found else '—'}")
    return 0


def _cmd_check(project: Project, args: argparse.Namespace) -> int:
    latest_tag = None
    if args.tag or args.require_ahead:
        git = Git(project.root)
        if not git.is_repository():
            print(f"{_PROGRAM}: --tag requiere un repositorio Git", file=sys.stderr)
            return 2
        latest_tag = git.latest_tag()

    problems = project.check(latest_tag=latest_tag, require_ahead=args.require_ahead)
    errors = [problem for problem in problems if problem.is_error]

    if args.format == "json":
        _print_json(
            {
                "ok": not errors,
                "version": str(project.versions()["apps/api-java/pom.xml"]),
                "latestTag": latest_tag,
                "requireAhead": bool(args.require_ahead),
                "problems": [problem.__dict__ for problem in problems],
            }
        )
    elif args.format == "github":
        for problem in problems:
            annotation = "error" if problem.is_error else "warning"
            print(f"::{annotation} file={problem.location}::{problem.message}")
        if not problems:
            print("::notice::Versión consistente en todos los sitios.")
    else:
        for problem in problems:
            icon = "✖" if problem.is_error else "!"
            print(f"  {icon} {problem.location}: {problem.message}")
        if not problems:
            print(f"✔ La versión {project.versions()['apps/api-java/pom.xml']} cuadra en los cinco sitios.")

    return 1 if errors else 0


def _cmd_next(project: Project, args: argparse.Namespace) -> int:
    current = project.versions()["apps/api-java/pom.xml"]
    following = current.bump(args.kind)
    if args.format == "json":
        _print_json({"current": str(current), "next": str(following), "kind": args.kind})
    else:
        print(f"{current} → {following}  ({args.kind})")
    return 0


def _cmd_bump(project: Project, args: argparse.Namespace) -> int:
    current = project.versions()["apps/api-java/pom.xml"]
    target = current.bump(args.kind)
    date = _parse_date(args.date)

    if args.dry_run:
        print(f"Cambio {args.kind}: {current} → {target} ({date.isoformat()})")
        print("Se escribirían: " + ", ".join(sorted(project.versions())))
        if args.tag:
            print(f"Se crearía la etiqueta anotada {target.tag_name}")
        return 0

    written = project.apply(target, date=date, summary=args.summary)
    print(f"✔ Versión {current} → {target} escrita en: {', '.join(dict.fromkeys(written))}")

    if args.tag:
        git = Git(project.root)
        if not git.is_repository():
            print(f"{_PROGRAM}: --tag requiere un repositorio Git", file=sys.stderr)
            return 2
        if git.has_tag(target.tag_name):
            print(f"{_PROGRAM}: la etiqueta {target.tag_name} ya existe", file=sys.stderr)
            return 2
        git.create_tag(target.tag_name, f"{target.tag_name}: versión {target} del foro Serenity")
        print(f"✔ Etiqueta anotada {target.tag_name} creada")
    return 0


def _cmd_notes(project: Project, args: argparse.Namespace) -> int:
    notes = project.changelog().notes(args.version)
    if args.out:
        args.out.write_text(notes + "\n", encoding="utf-8")
        print(f"✔ Notas escritas en {args.out}")
    else:
        print(notes)
    return 0


def _cmd_tag(project: Project, args: argparse.Namespace) -> int:
    version = project.versions()["apps/api-java/pom.xml"]
    git = Git(project.root)
    if not git.is_repository():
        print(f"{_PROGRAM}: no hay repositorio Git en {project.root}", file=sys.stderr)
        return 2
    if git.has_tag(version.tag_name):
        print(f"{_PROGRAM}: la etiqueta {version.tag_name} ya existe", file=sys.stderr)
        return 2
    message = args.message or f"{version.tag_name}: versión {version} del foro Serenity"
    git.create_tag(version.tag_name, message)
    print(f"✔ Etiqueta anotada {version.tag_name} creada")
    return 0


# ── Apoyo ───────────────────────────────────────────────────────────────────
def _parse_date(raw: str | None) -> dt.date:
    if not raw:
        # La fecha del autor, no UTC: la versión se firma en su día de trabajo.
        return dt.date.today()  # noqa: DTZ011
    try:
        return dt.date.fromisoformat(raw)
    except ValueError as error:
        raise ProjectError(f"--date debe ser YYYY-MM-DD (recibido: {raw})") from error


def _print_json(payload: dict) -> None:
    json.dump(payload, sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.write("\n")


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
