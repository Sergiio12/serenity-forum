"""Comparación de la forma de dos esquemas producidos por migraciones.

Los dialectos H2 y PostgreSQL no tienen que compartir el texto literal de los
tipos: `TINYINT` y `SMALLINT`, o un `ENUM` y su `VARCHAR` equivalente, son
adaptaciones deliberadas. Sí deben conservar la misma forma funcional: tablas,
columnas, nulabilidad, claves, relaciones e índices.
"""

from __future__ import annotations

import re

from serenity_schema_map.model import ForeignKey, Schema, Table


def compare_schemas(expected: Schema, actual: Schema, expected_name: str = "esperado",
                    actual_name: str = "actual") -> list[str]:
    """Devuelve diferencias estructurales legibles y vacía si son compatibles."""
    findings: list[str] = []
    expected_tables = set(expected.tables)
    actual_tables = set(actual.tables)

    for table in sorted(expected_tables - actual_tables):
        findings.append(f"- Falta en {actual_name}: tabla `{table}` (presente en {expected_name})")
    for table in sorted(actual_tables - expected_tables):
        findings.append(f"- Sobra en {actual_name}: tabla `{table}` (no está en {expected_name})")

    for table_name in sorted(expected_tables & actual_tables):
        expected_table = expected.tables[table_name]
        actual_table = actual.tables[table_name]
        _compare_table(findings, expected_table, actual_table, expected_name, actual_name)

    return findings


def _compare_table(findings: list[str], expected: Table, actual: Table,
                   expected_name: str, actual_name: str) -> None:
    expected_columns = {column.name: column for column in expected.columns}
    actual_columns = {column.name: column for column in actual.columns}
    for column in sorted(set(expected_columns) - set(actual_columns)):
        findings.append(
            f"- Falta en {actual_name}: `{actual.name}.{column}` "
            f"(presente en {expected_name})"
        )
    for column in sorted(set(actual_columns) - set(expected_columns)):
        findings.append(
            f"- Sobra en {actual_name}: `{actual.name}.{column}` "
            f"(no está en {expected_name})"
        )

    for column_name in sorted(set(expected_columns) & set(actual_columns)):
        left = expected_columns[column_name]
        right = actual_columns[column_name]
        if not _types_compatible(left.type, right.type):
            findings.append(
                f"- Tipo incompatible en `{actual.name}.{column_name}`: "
                f"{expected_name}={left.type}, {actual_name}={right.type}"
            )
        for attribute in ("nullable", "primary_key", "unique"):
            if getattr(left, attribute) != getattr(right, attribute):
                findings.append(
                    f"- Atributo `{attribute}` distinto en `{actual.name}.{column_name}`: "
                    f"{expected_name}={getattr(left, attribute)}, "
                    f"{actual_name}={getattr(right, attribute)}"
                )

    expected_fks = {_foreign_key_signature(fk) for fk in expected.foreign_keys}
    actual_fks = {_foreign_key_signature(fk) for fk in actual.foreign_keys}
    for foreign_key in sorted(expected_fks - actual_fks):
        findings.append(f"- Falta en {actual_name}: relación `{actual.name}` {foreign_key}")
    for foreign_key in sorted(actual_fks - expected_fks):
        findings.append(f"- Sobra en {actual_name}: relación `{actual.name}` {foreign_key}")

    expected_indexes = set(expected.indexes)
    actual_indexes = set(actual.indexes)
    for index in sorted(expected_indexes - actual_indexes):
        findings.append(f"- Falta en {actual_name}: índice `{index}` en `{actual.name}`")
    for index in sorted(actual_indexes - expected_indexes):
        findings.append(f"- Sobra en {actual_name}: índice `{index}` en `{actual.name}`")


def _foreign_key_signature(foreign_key: ForeignKey) -> tuple[str, ...]:
    return (
        ",".join(foreign_key.columns),
        foreign_key.target_table,
        ",".join(foreign_key.target_columns),
        foreign_key.on_delete or "",
    )


def _types_compatible(left: str, right: str) -> bool:
    left_family, left_length = _type_descriptor(left)
    right_family, right_length = _type_descriptor(right)
    if left_family != right_family:
        return False
    # El parser representa CHARACTER VARYING sin toda la precisión en algunos
    # DDL Envers. Si uno de los lados perdió la longitud, no inventamos una
    # diferencia; cuando ambos la conservan sí la comparamos.
    return (
        left_family != "string"
        or left_length is None
        or right_length is None
        or left_length == right_length
    )


def _type_descriptor(value: str) -> tuple[str, int | None]:
    normalized = re.sub(r"\s+", " ", value.strip().upper())
    if (
        normalized.startswith("ENUM")
        or normalized.startswith("VARCHAR")
        or normalized.startswith("CHARACTER")
        or normalized == "TEXT"
    ):
        length = re.search(r"\((\d+)\)", normalized)
        return "string", int(length.group(1)) if length else None
    if normalized in {"TINYINT", "SMALLINT"}:
        return "small-int", None
    if normalized in {"INT", "INTEGER"}:
        return "integer", None
    if normalized.startswith("TIMESTAMP"):
        return "timestamp", None
    if normalized in {"BIGINT", "BIGSERIAL"}:
        return "big-int", None
    return normalized, None
