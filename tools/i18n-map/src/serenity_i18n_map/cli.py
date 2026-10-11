"""Línea de órdenes del mapa de internacionalización.

Órdenes: ``check`` (claves sin traducir, entradas huérfanas, marcadores que no
coinciden y pantallas a medias), ``report`` (cobertura por plantilla),
``keys`` (las claves que faltan en un diccionario, como JSON para rellenar) y
``wrap PLANTILLA`` (envuelve el texto de una plantilla con el pipe).

Códigos: ``0`` en orden, ``1`` el mapa muestra hallazgos, ``2`` uso incorrecto
o carpeta ilegible.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from serenity_i18n_map import __version__
from serenity_i18n_map.scan import FileUsage, scan_tree
from serenity_i18n_map.wrap import wrap_component, wrap_template

PLACEHOLDER = re.compile(r"\{(\w+)\}")
DEFAULT_WEB = Path("apps/web-angular")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="serenity-i18n-map",
        description="Mapa de la internacionalización del SPA de Serenity Forum.",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    parser.add_argument(
        "--web", metavar="CARPETA", default=str(DEFAULT_WEB),
        help="raíz del SPA (por defecto apps/web-angular, relativa al cwd)",
    )
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("check", help="claves y diccionarios sincronizados, pantallas completas")
    sub.add_parser("report", help="cobertura por plantilla")
    keys = sub.add_parser("keys", help="claves que faltan en un diccionario, como JSON")
    keys.add_argument("--lang", default="en", help="idioma del diccionario (por defecto en)")
    wrap = sub.add_parser("wrap", help="envuelve el texto de una plantilla con el pipe t")
    wrap.add_argument("template", help="fichero .html o componente .ts con plantilla en línea")
    wrap.add_argument("--write", action="store_true", help="sobrescribe la plantilla")
    return parser


def load_dictionaries(web: Path) -> dict[str, dict[str, str]]:
    folder = web / "src" / "assets" / "i18n"
    if not folder.is_dir():
        raise SystemExit(f"i18n-map: no existe {folder}")
    found: dict[str, dict[str, str]] = {}
    for path in sorted(folder.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            raise SystemExit(f"i18n-map: {path} no es JSON válido: {error}") from error
        if not isinstance(data, dict) or not all(isinstance(v, str) for v in data.values()):
            raise SystemExit(f"i18n-map: {path} debe ser un objeto de texto → texto")
        found[path.stem] = data
    if not found:
        raise SystemExit(f"i18n-map: {folder} no tiene ningún diccionario")
    return found


def used_keys(usages: list[FileUsage]) -> dict[str, list[Path]]:
    where: dict[str, list[Path]] = {}
    for usage in usages:
        for key in usage.keys:
            where.setdefault(key, []).append(usage.path)
    return where


def findings(web: Path, usages: list[FileUsage]) -> list[str]:
    problems: list[str] = []
    keys = used_keys(usages)
    for lang, entries in load_dictionaries(web).items():
        for key in sorted(keys):
            if key not in entries:
                problems.append(f"{lang}.json: falta la clave «{key}» ({rel(web, keys[key][0])})")
        for key, value in entries.items():
            if key not in keys:
                problems.append(f"{lang}.json: entrada huérfana «{key}» (ninguna plantilla la usa)")
            elif not value.strip():
                problems.append(f"{lang}.json: traducción vacía para «{key}»")
            elif set(PLACEHOLDER.findall(key)) != set(PLACEHOLDER.findall(value)):
                problems.append(
                    f"{lang}.json: los marcadores de «{key}» no coinciden con «{value}»")
    for usage in usages:
        if usage.translated and usage.plain:
            sample = "», «".join(usage.plain[:3])
            problems.append(
                f"{rel(web, usage.path)}: pantalla a medias, {len(usage.plain)} texto(s) sin pasar"
                f" por el pipe («{sample}»)"
            )
    return problems


def rel(web: Path, path: Path) -> str:
    try:
        return str(path.relative_to(web / "src" / "app"))
    except ValueError:
        return str(path)


def run_check(web: Path) -> int:
    usages = scan_tree(web / "src" / "app")
    problems = findings(web, usages)
    for problem in problems:
        print(problem)
    translated = sum(1 for u in usages if u.is_template and u.complete)
    total = sum(1 for u in usages if u.is_template and not u.textless)
    keys = len(used_keys(usages))
    print(f"i18n: {keys} claves, {translated}/{total} plantillas traducidas,"
          f" {len(problems)} hallazgo(s).")
    return 1 if problems else 0


def run_report(web: Path) -> int:
    usages = [u for u in scan_tree(web / "src" / "app") if u.is_template]
    rows = sorted(usages, key=lambda u: (u.complete or u.textless, -len(u.plain), str(u.path)))
    width = max(len(rel(web, u.path)) for u in rows)
    print(f"{'plantilla'.ljust(width)}  claves  sin traducir  estado")
    for usage in rows:
        print(f"{rel(web, usage.path).ljust(width)}  {len(usage.keys):>6}  {len(usage.plain):>12}"
              f"  {state_of(usage)}")
    pending = sum(len(u.plain) for u in usages)
    done = sum(1 for u in usages if u.complete)
    total = sum(1 for u in usages if not u.textless)
    print(f"\n{done}/{total} plantillas completas; {pending} textos pendientes;"
          f" {len(usages) - total} sin texto.")
    return 0


def state_of(usage: FileUsage) -> str:
    if usage.textless:
        return "sin texto"
    if usage.complete:
        return "completa"
    return "a medias" if usage.translated else "pendiente"


def run_keys(web: Path, lang: str) -> int:
    usages = scan_tree(web / "src" / "app")
    entries = load_dictionaries(web).get(lang, {})
    missing = {key: key for key in sorted(used_keys(usages)) if key not in entries}
    print(json.dumps(missing, ensure_ascii=False, indent=2))
    return 0


def run_wrap(template: Path, write: bool) -> int:
    if not template.is_file():
        raise SystemExit(f"i18n-map: no existe {template}")
    source = template.read_text(encoding="utf-8")
    wrapped, keys = (wrap_component if template.suffix == ".ts" else wrap_template)(source)
    if write:
        template.write_text(wrapped, encoding="utf-8")
        print(f"{template}: {len(keys)} texto(s) envueltos.")
    else:
        sys.stdout.write(wrapped)
    return 0


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    web = Path(args.web)
    if args.command == "wrap":
        return run_wrap(Path(args.template), args.write)
    if not (web / "src" / "app").is_dir():
        raise SystemExit(f"i18n-map: {web} no parece la raíz del SPA (falta src/app)")
    if args.command == "check":
        return run_check(web)
    if args.command == "report":
        return run_report(web)
    return run_keys(web, args.lang)
