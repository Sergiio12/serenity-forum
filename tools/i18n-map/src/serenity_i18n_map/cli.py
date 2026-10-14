"""Línea de órdenes del mapa de internacionalización.

Órdenes: ``check`` (claves sin traducir, entradas huérfanas, marcadores que no
coinciden y pantallas a medias), ``report`` (cobertura por plantilla),
``keys`` (las claves que faltan en un diccionario, como JSON para rellenar) y
``wrap PLANTILLA`` (envuelve el texto de una plantilla con el pipe). Y las
mismas tres para el servidor: ``server-check``, ``server-report`` y
``server-keys`` leen las fuentes Java y el diccionario de la API.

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
from serenity_i18n_map.server import ServerUsage, scan_java_tree
from serenity_i18n_map.wrap import wrap_component, wrap_template

PLACEHOLDER = re.compile(r"\{(\w+)\}")
DEFAULT_WEB = Path("apps/web-angular")
DEFAULT_API = Path("apps/api-java")
API_SOURCES = Path("src/main/java")
API_DICTIONARIES = Path("src/main/resources/i18n")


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
    parser.add_argument(
        "--api", metavar="CARPETA", default=str(DEFAULT_API),
        help="raíz de la API (por defecto apps/api-java, relativa al cwd)",
    )
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("check", help="claves y diccionarios sincronizados, pantallas completas")
    sub.add_parser("report", help="cobertura por plantilla")
    keys = sub.add_parser("keys", help="claves que faltan en un diccionario, como JSON")
    keys.add_argument("--lang", default="en", help="idioma del diccionario (por defecto en)")
    wrap = sub.add_parser("wrap", help="envuelve el texto de una plantilla con el pipe t")
    wrap.add_argument("template", help="fichero .html o componente .ts con plantilla en línea")
    wrap.add_argument("--write", action="store_true", help="sobrescribe la plantilla")
    sub.add_parser("server-check", help="textos del servidor y su diccionario sincronizados")
    sub.add_parser("server-report", help="textos del servidor por fichero y pasos de variable")
    server_keys = sub.add_parser("server-keys", help="claves del servidor que faltan, como JSON")
    server_keys.add_argument("--lang", default="en", help="idioma del diccionario (por defecto en)")
    return parser


def load_dictionaries(web: Path) -> dict[str, dict[str, str]]:
    return load_dictionary_folder(web / "src" / "assets" / "i18n")


def load_dictionary_folder(folder: Path) -> dict[str, dict[str, str]]:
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
    problems = dictionary_findings(load_dictionaries(web), used_keys(usages),
                                   lambda path: rel(web, path), "ninguna plantilla la usa")
    for usage in usages:
        if usage.translated and usage.plain:
            sample = "», «".join(usage.plain[:3])
            problems.append(
                f"{rel(web, usage.path)}: pantalla a medias, {len(usage.plain)} texto(s) sin pasar"
                f" por el pipe («{sample}»)"
            )
    return problems


def dictionary_findings(dictionaries: dict[str, dict[str, str]], keys: dict[str, list[Path]],
                        where, orphan_reason: str) -> list[str]:
    """Claves sin entrada, entradas huérfanas o vacías y marcadores que no coinciden."""
    problems: list[str] = []
    for lang, entries in dictionaries.items():
        for key in sorted(keys):
            if key not in entries:
                problems.append(f"{lang}.json: falta la clave «{key}» ({where(keys[key][0])})")
        for key, value in entries.items():
            if key not in keys:
                problems.append(f"{lang}.json: entrada huérfana «{key}» ({orphan_reason})")
            elif not value.strip():
                problems.append(f"{lang}.json: traducción vacía para «{key}»")
            elif set(PLACEHOLDER.findall(key)) != set(PLACEHOLDER.findall(value)):
                problems.append(
                    f"{lang}.json: los marcadores de «{key}» no coinciden con «{value}»")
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


def rel_api(api: Path, path: Path) -> str:
    try:
        return str(path.relative_to(api / API_SOURCES))
    except ValueError:
        return str(path)


def server_findings(api: Path, usage: ServerUsage) -> list[str]:
    problems = dictionary_findings(load_dictionary_folder(api / API_DICTIONARIES), usage.keys,
                                   lambda path: rel_api(api, path), "ningún fichero Java la emite")
    for message in usage.mixed:
        problems.append(
            f"{rel_api(api, message.path)}:{message.line}: texto concatenado con una variable,"
            f" usa marcadores {{0}} ({message.text[:80]})"
        )
    return problems


def run_server_check(api: Path) -> int:
    usage = scan_java_tree(api / API_SOURCES)
    problems = server_findings(api, usage)
    for problem in problems:
        print(problem)
    print(f"i18n servidor: {len(usage.keys)} claves en {len(usage.messages)} emisiones,"
          f" {len(usage.dynamic)} paso(s) de variable, {len(problems)} hallazgo(s).")
    return 1 if problems else 0


def run_server_report(api: Path) -> int:
    usage = scan_java_tree(api / API_SOURCES)
    per_file: dict[str, int] = {}
    for message in usage.messages:
        name = rel_api(api, message.path)
        per_file[name] = per_file.get(name, 0) + 1
    width = max(len(name) for name in per_file) if per_file else 10
    print(f"{'fichero'.ljust(width)}  textos")
    for name, count in sorted(per_file.items(), key=lambda item: (-item[1], item[0])):
        print(f"{name.ljust(width)}  {count:>6}")
    print(f"\n{len(usage.keys)} claves distintas en {len(per_file)} ficheros.")
    if usage.dynamic:
        print("\nPasos de variable (el texto nace en otro sitio; revisar a mano):")
        for message in usage.dynamic:
            print(f"  {rel_api(api, message.path)}:{message.line}: {message.text[:80]}")
    return 0


def run_server_keys(api: Path, lang: str) -> int:
    usage = scan_java_tree(api / API_SOURCES)
    entries = load_dictionary_folder(api / API_DICTIONARIES).get(lang, {})
    missing = {key: key for key in sorted(usage.keys) if key not in entries}
    print(json.dumps(missing, ensure_ascii=False, indent=2))
    return 0


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    web = Path(args.web)
    api = Path(args.api)
    if args.command == "wrap":
        return run_wrap(Path(args.template), args.write)
    if args.command.startswith("server-"):
        if not (api / API_SOURCES).is_dir():
            raise SystemExit(f"i18n-map: {api} no parece la raíz de la API (falta {API_SOURCES})")
        if args.command == "server-check":
            return run_server_check(api)
        if args.command == "server-report":
            return run_server_report(api)
        return run_server_keys(api, args.lang)
    if not (web / "src" / "app").is_dir():
        raise SystemExit(f"i18n-map: {web} no parece la raíz del SPA (falta src/app)")
    if args.command == "check":
        return run_check(web)
    if args.command == "report":
        return run_report(web)
    return run_keys(web, args.lang)
