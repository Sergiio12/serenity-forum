"""Línea de órdenes del mapa del esquema.

Órdenes: ``summary`` (cifras y aviso de anomalías), ``table NOMBRE`` (detalle
de una tabla), ``markdown`` (el documento entero, regenerable en
`docs/SCHEMA.md`, con ``--mermaid`` opcional), ``check`` (observaciones de
salud), ``compare`` (paridad estructural entre dos historiales) y ``live``
(el historial frente al catálogo de un PostgreSQL que acaba de aplicarlo).

Códigos: ``0`` en orden, ``1`` el mapa muestra anomalías, diferencias de
paridad o la tabla pedida no existe, ``2`` uso incorrecto o carpeta ilegible.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from serenity_schema_map import __version__, render
from serenity_schema_map.compare import compare_schemas
from serenity_schema_map.live import compare_live, read_catalog
from serenity_schema_map.parser import build_schema, dialect_findings


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="serenity-schema-map",
        description="Mapa vivo del esquema de Serenity Forum, leído de las migraciones Flyway.",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    parser.add_argument(
        "--migrations", metavar="CARPETA",
        help="carpeta de migraciones (por defecto: la del repositorio, buscada desde el cwd)",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("summary", help="cifras del esquema y observaciones de salud")

    table = sub.add_parser("table", help="detalle de una tabla concreta")
    table.add_argument("name")

    markdown = sub.add_parser("markdown", help="documento Markdown entero (regenerable)")
    markdown.add_argument("--out", metavar="ARCHIVO",
                          help="destino; sin --out, por la salida estándar")
    markdown.add_argument("--mermaid", action="store_true",
                          help="incluye el bloque erDiagram con las relaciones")

    sub.add_parser("check", help="salida 1 si el esquema tiene observaciones")

    compare = sub.add_parser("compare", help="compara la forma de dos esquemas de migraciones")
    compare.add_argument("--against", metavar="CARPETA", required=True,
                         help="segunda carpeta de migraciones que se compara con la principal")

    live = sub.add_parser("live",
                          help="compara las migraciones con el catálogo de un PostgreSQL real")
    live.add_argument("--catalog", metavar="CSV", required=True,
                      help="information_schema.columns como CSV sin cabecera "
                           "(tabla,columna,data_type,longitud,is_nullable)")
    return parser


def default_migrations_dir() -> Path:
    return Path.cwd() / "apps" / "api-java" / "src" / "main" / "resources" / "db" / "migration"


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    folder = Path(args.migrations) if args.migrations else default_migrations_dir()
    if not folder.is_dir():
        print(f"Error: no existe la carpeta de migraciones {folder}", file=sys.stderr)
        print("Pásala con --migrations o ejecuta desde la raíz del repositorio.",
              file=sys.stderr)
        return 2

    schema, provenance = build_schema(folder)
    if args.command == "summary":
        for line in render.summary_lines(schema, provenance):
            print(line)
        for line in render.render_check(schema):
            print(line)
        return 0

    if args.command == "table":
        table = schema.tables.get(args.name)
        if table is None or table.is_audit_shadow:
            print(f"La tabla `{args.name}` no existe en el esquema (o es una sombra `_aud`).",
                  file=sys.stderr)
            names = ", ".join(table.name for table in schema.alive()[:15])
            print(f"Tablas documentables: {names}…", file=sys.stderr)
            return 1
        for line in render.describe_table(table):
            print(line)
        return 0

    if args.command == "markdown":
        document = render.render_markdown(schema, provenance, with_mermaid=args.mermaid)
        if args.out:
            Path(args.out).write_text(document, encoding="utf-8")
            stats = schema.summary_stats()
            print(f"Mapa escrito en {args.out}: {stats['tables']} tablas, "
                  f"{stats['foreign_keys']} relaciones.")
        else:
            sys.stdout.write(document)
        return 0

    if args.command == "compare":
        against = Path(args.against)
        if not against.is_dir():
            print(f"Error: no existe la carpeta de comparación {against}", file=sys.stderr)
            return 2
        other_schema, _ = build_schema(against)
        findings = compare_schemas(
            schema,
            other_schema,
            expected_name=str(folder),
            actual_name=str(against),
        )
        if findings:
            print("Los esquemas no son compatibles:")
            print("\n".join(findings))
            return 1
        # La carpeta PostgreSQL (la que se llama así, sea la principal o la
        # comparada) tiene que estar escrita además en un SQL que PostgreSQL
        # acepte: la misma forma con una grafía de H2 falla al desplegar.
        for candidate in (folder, against):
            if "postgres" not in candidate.name:
                continue
            dialect = dialect_findings(candidate)
            if dialect:
                print(f"Sintaxis que PostgreSQL rechazaría en {candidate}:")
                print("\n".join(dialect))
                return 1
        print(
            f"Esquemas compatibles: {len(schema.tables)} tablas, "
            f"{sum(len(table.columns) for table in schema.tables.values())} columnas, "
            f"{sum(len(table.foreign_keys) for table in schema.tables.values())} relaciones."
        )
        return 0

    if args.command == "live":
        catalog = Path(args.catalog)
        if not catalog.is_file():
            print(f"Error: no existe el catálogo {catalog}", file=sys.stderr)
            return 2
        findings = compare_live(schema, read_catalog(catalog), expected_name=str(folder))
        if findings:
            print("El catálogo de PostgreSQL no coincide con las migraciones:")
            print("\n".join(findings))
            return 1
        print(
            f"Catálogo conforme: {len(schema.tables)} tablas, "
            f"{sum(len(table.columns) for table in schema.tables.values())} columnas aplicadas."
        )
        return 0

    findings = render.render_check(schema)
    for line in findings:
        print(line)
    anomalies = [line for line in findings if line.startswith("- ")]
    return 1 if anomalies else 0


if __name__ == "__main__":
    sys.exit(main())
