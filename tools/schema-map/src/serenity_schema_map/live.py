"""Comparación entre las migraciones y lo que un PostgreSQL real tiene tras aplicarlas.

`compare` cruza dos historiales *leídos*; esto cruza el historial PostgreSQL
con el catálogo (`information_schema.columns`) de un servidor que acaba de
ejecutar esas mismas migraciones. Lo que se comprueba es lo que un lector de
SQL no puede garantizar: que cada sentencia se aplicó y dejó la tabla, la
columna, la nulabilidad y el tipo que el texto prometía.

El catálogo llega como CSV sin cabecera, una columna por fila:
``tabla,columna,data_type,longitud,is_nullable`` (lo que produce
``psql -A -t -F,`` sobre la consulta de `postgres-migrate.sh`).
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path

from serenity_schema_map.compare import _types_compatible
from serenity_schema_map.model import Schema

#: ``data_type`` del catálogo → cómo lo escribe la migración.
_CATALOG_TYPES = {
    "character varying": "VARCHAR",
    "timestamp with time zone": "TIMESTAMP WITH TIME ZONE",
    "timestamp without time zone": "TIMESTAMP",
    "bigint": "BIGINT",
    "integer": "INTEGER",
    "smallint": "SMALLINT",
    "boolean": "BOOLEAN",
    "text": "TEXT",
    "date": "DATE",
}


@dataclass(frozen=True, slots=True)
class LiveColumn:
    """Una fila del catálogo, ya normalizada."""

    table: str
    name: str
    type: str
    nullable: bool


def read_catalog(path: Path) -> list[LiveColumn]:
    """Lee el CSV del catálogo; una fila mal formada es error, no silencio."""
    rows: list[LiveColumn] = []
    with path.open(encoding="utf-8", newline="") as handle:
        for number, row in enumerate(csv.reader(handle), start=1):
            if not row or row == [""]:
                continue
            if len(row) != 5:
                raise ValueError(f"{path}:{number}: se esperaban 5 campos y hay {len(row)}")
            table, name, data_type, length, nullable = row
            rows.append(
                LiveColumn(table, name, _catalog_type(data_type, length), nullable == "YES")
            )
    return rows


def _catalog_type(data_type: str, length: str) -> str:
    kind = _CATALOG_TYPES.get(data_type.lower(), data_type.upper())
    return f"{kind}({length})" if length else kind


def compare_live(expected: Schema, live: list[LiveColumn],
                 expected_name: str = "migraciones",
                 actual_name: str = "PostgreSQL") -> list[str]:
    """Diferencias legibles entre lo prometido y lo aplicado; vacía si cuadran."""
    findings: list[str] = []
    live_tables: dict[str, dict[str, LiveColumn]] = {}
    for column in live:
        live_tables.setdefault(column.table, {})[column.name] = column

    for table in sorted(set(expected.tables) - set(live_tables)):
        findings.append(f"- Falta en {actual_name}: tabla `{table}` (presente en {expected_name})")
    for table in sorted(set(live_tables) - set(expected.tables)):
        findings.append(f"- Sobra en {actual_name}: tabla `{table}` (no está en {expected_name})")

    for table_name in sorted(set(expected.tables) & set(live_tables)):
        expected_columns = {c.name: c for c in expected.tables[table_name].columns}
        actual_columns = live_tables[table_name]
        for name in sorted(set(expected_columns) - set(actual_columns)):
            findings.append(
                f"- Falta en {actual_name}: `{table_name}.{name}` (presente en {expected_name})"
            )
        for name in sorted(set(actual_columns) - set(expected_columns)):
            findings.append(
                f"- Sobra en {actual_name}: `{table_name}.{name}` (no está en {expected_name})"
            )
        for name in sorted(set(expected_columns) & set(actual_columns)):
            left = expected_columns[name]
            right = actual_columns[name]
            if not _types_compatible(left.type, right.type):
                findings.append(
                    f"- Tipo incompatible en `{table_name}.{name}`: "
                    f"{expected_name}={left.type}, {actual_name}={right.type}"
                )
            if left.nullable != right.nullable:
                findings.append(
                    f"- Atributo `nullable` distinto en `{table_name}.{name}`: "
                    f"{expected_name}={left.nullable}, {actual_name}={right.nullable}"
                )
    return findings
