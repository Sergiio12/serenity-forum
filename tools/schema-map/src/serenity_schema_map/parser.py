"""Lector de migraciones: aplica cada fichero sobre el esquema acumulado.

El dialecto que cubre es el del repositorio (H2 por Flyway):

- ``CREATE TABLE name (col TYPE [NOT NULL] [DEFAULT expr] [PRIMARY KEY], …,
  CONSTRAINT ck CHECK (…), CONSTRAINT fk FOREIGN KEY (…) REFERENCES t (c)
  [ON DELETE …], PRIMARY KEY (…), UNIQUE (…))``
- ``ALTER TABLE t ADD COLUMN c TYPE …``  ·  ``ALTER TABLE t ALTER COLUMN c ...``
  (``SET NOT NULL``, ``DROP NOT NULL``/``SET NULL``, ``SET DATA TYPE``/``TYPE``)
- ``ALTER TABLE t DROP COLUMN c`` (una columna por sentencia, la grafía que
  vale igual en H2 y en PostgreSQL)
- ``ALTER TABLE t ALTER COLUMN a RENAME TO b`` (H2) y
  ``ALTER TABLE t RENAME COLUMN a TO b`` (PostgreSQL, y también H2)
- ``ALTER TABLE t ADD CONSTRAINT ... UNIQUE/PRIMARY KEY/FOREIGN KEY …``
- ``CREATE [UNIQUE] INDEX i ON t (cols)``
- Comentarios ``--`` y líneas removidas; macros ``IF NOT EXISTS`` ignoradas
  (el estado acumulado ya hace la misma salvaguarda).

Cada sentencia se parte por ``;`` respetando paréntesis y comillas simples.
Lo que no entiende, lo ignora a propósito: las migraciones con lógica
(`UPDATE`, `INSERT`, `MERGE`) no cambian forma.
"""

from __future__ import annotations

import re
from pathlib import Path

from serenity_schema_map.model import Column, ForeignKey, Schema, Table

MIGRATION_PATTERN = re.compile(r"^V(\d+)__([a-z0-9_]+)\.sql$")

_CREATE_TABLE = re.compile(r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)\s*\(", re.I)
_ALTER_ADD_COLUMN = re.compile(
    r"ALTER\s+TABLE\s+(\w+)\s+ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)\s+([\s\S]*)", re.I
)
_ALTER_DROP_COLUMN = re.compile(
    r"ALTER\s+TABLE\s+(\w+)\s+DROP\s+COLUMN\s+(?:IF\s+EXISTS\s+)?(\w+)", re.I
)
_ALTER_SET_NOT_NULL = re.compile(
    r"ALTER\s+TABLE\s+(\w+)\s+ALTER\s+COLUMN\s+(\w+)\s+SET\s+NOT\s+NULL", re.I
)
# `DROP NOT NULL` (estándar) y `SET NULL` (grafía de H2) hacen lo mismo.
_ALTER_DROP_NOT_NULL = re.compile(
    r"ALTER\s+TABLE\s+(\w+)\s+ALTER\s+COLUMN\s+(\w+)\s+(?:DROP\s+NOT\s+NULL|SET\s+NULL)\b", re.I
)
_ALTER_SET_TYPE = re.compile(
    r"ALTER\s+TABLE\s+(\w+)\s+ALTER\s+COLUMN\s+(\w+)\s+(?:SET\s+DATA\s+)?TYPE\s+([\s\S]+)", re.I
)
# Las dos grafías del renombrado: la de H2 (`ALTER COLUMN a RENAME TO b`) y la
# estándar que entienden PostgreSQL y H2 (`RENAME COLUMN a TO b`). Son la misma
# operación; que una no valga en PostgreSQL lo señala `dialect_findings`.
_ALTER_RENAME_H2 = re.compile(
    r"ALTER\s+TABLE\s+(\w+)\s+ALTER\s+COLUMN\s+(\w+)\s+RENAME\s+TO\s+(\w+)", re.I
)
_ALTER_RENAME_STD = re.compile(
    r"ALTER\s+TABLE\s+(\w+)\s+RENAME\s+COLUMN\s+(\w+)\s+TO\s+(\w+)", re.I
)
_ALTER_ADD_CONSTRAINT = re.compile(
    r"ALTER\s+TABLE\s+(\w+)\s+ADD\s+CONSTRAINT\s+(\w+)\s+([\s\S]+)", re.I
)
_CREATE_INDEX = re.compile(
    r"CREATE\s+(UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)\s+ON\s+(\w+)\s*\(([^)]*)\)",
    re.I,
)
_DROP_TABLE = re.compile(r"DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(\w+)", re.I)

_FK_BLOCK = re.compile(
    r"FOREIGN\s+KEY\s*\(([^)]*)\)\s*REFERENCES\s+(\w+)\s*\(([^)]*)\)"
    r"(?:\s+ON\s+DELETE\s+(CASCADE|SET\s+NULL|NO\s+ACTION|RESTRICT|SET\s+DEFAULT))?",
    re.I,
)


def split_statements(text: str) -> list[str]:
    """Sentencias SQL sin comentarios, cortadas por `;` fuera de comillas."""
    cleaned: list[str] = []
    for line in text.split("\n"):
        body = line.split("--", 1)[0]
        if body.strip():
            cleaned.append(body)
    plain = "\n".join(cleaned)
    statements: list[str] = []
    current: list[str] = []
    in_quotes = False
    for char in plain:
        if char == "'":
            in_quotes = not in_quotes
            current.append(char)
        elif char == ";" and not in_quotes:
            if "".join(current).strip():
                statements.append("".join(current).strip())
            current = []
        else:
            current.append(char)
    if "".join(current).strip():
        statements.append("".join(current).strip())
    return statements


def parse_columndef(fragment: str) -> Column | None:
    """`nombre TIPO [máscaras]` → columna; devuelve None para líneas-constraint."""
    head = fragment.strip()
    if not head:
        return None
    if head.upper().startswith(("CONSTRAINT", "PRIMARY KEY", "UNIQUE", "CHECK", "FOREIGN KEY")):
        return None
    pieces = head.split(None, 1)
    name = pieces[0].strip('"`')
    tail = pieces[1] if len(pieces) > 1 else "BIGINT"
    is_pk = "PRIMARY KEY" in tail.upper()
    return Column(
        name=name,
        type=_extract_type(tail),
        nullable="NOT NULL" not in tail.upper() and not is_pk,
        default=_extract_default(tail),
        primary_key=is_pk,
        unique="UNIQUE" in tail.upper(),
    )


def _extract_type(tail: str) -> str:
    """El tipo literal, incluidos tipos de dos palabras y precisión temporal."""
    head = tail.strip()
    timestamp = re.match(r"TIMESTAMP(?:\(([^)]*)\))?\s+WITH\s+TIME\s+ZONE", head, re.I)
    if timestamp:
        precision = timestamp.group(1)
        return f"TIMESTAMP({precision}) WITH TIME ZONE" if precision else "TIMESTAMP WITH TIME ZONE"
    for type_name in ("CHARACTER VARYING", "DOUBLE PRECISION"):
        two_word = re.match(rf"{type_name}(?:\s*\(([^)]*)\))?", head, re.I)
        if two_word:
            precision = two_word.group(1)
            suffix = f"({precision})" if precision else ""
            return f"{type_name}{suffix}"
    paren = re.match(r"([A-Za-z]+)\s*\(([^)]*)\)", head)
    if paren:
        return f"{paren.group(1).upper()}({paren.group(2)})"
    return head.split()[0].upper()


_TWO_WORD_DEFAULTS = ("CURRENT_TIMESTAMP", "CURRENT_DATE", "CURRENT_TIME")


def _extract_default(tail: str) -> str | None:
    """La expresión tras `DEFAULT`, segura con paréntesis y funciones H2."""
    # «GENERATED BY DEFAULT AS IDENTITY» contiene un DEFAULT que no es expresión:
    # hay que reconocerlo primero o el regex de abajo devuelve «AS».
    if re.search(r"\bGENERATED\s+(?:BY\s+DEFAULT\s+|ALWAYS\s+)AS\s+IDENTITY\b", tail, re.I):
        return "IDENTITY"
    match = re.search(r"\bDEFAULT\s+([A-Za-z0-9_']+)(\s+WITH\s+TIME\s+ZONE)?\s*(\([^)]*\))?",
                      tail, re.I)
    if not match:
        return None
    head = match.group(1)
    for duo in _TWO_WORD_DEFAULTS:
        if head.upper() == duo.split()[0]:
            rest = tail[match.end(1):].lstrip()
            next_word = re.match(r"(\w+)", rest)
            if next_word and f"{head} {next_word.group(1)}".upper() in _TWO_WORD_DEFAULTS:
                return f"{head} {next_word.group(1)}"
            return head
    parens = match.group(3) or ""
    return head + parens


def _split_top_level(body: str) -> list[str]:
    """Comas de columnas solo fuera de paréntesis y comillas."""
    parts: list[str] = []
    current: list[str] = []
    depth = 0
    in_quotes = False
    for char in body:
        if char == "'":
            in_quotes = not in_quotes
        if char == "(" and not in_quotes:
            depth += 1
        elif char == ")" and not in_quotes:
            depth -= 1
        if char == "," and depth == 0 and not in_quotes:
            parts.append("".join(current).strip())
            current = []
        else:
            current.append(char)
    if "".join(current).strip():
        parts.append("".join(current).strip())
    return parts


def apply_create_table(schema: Schema, statement: str) -> None:
    match = _CREATE_TABLE.search(statement)
    if not match:
        return
    name = match.group(1)
    body = statement[match.end():].rstrip()
    if body.endswith(")"):
        body = body[:-1]
    table = Table(name=name)
    for fragment in _split_top_level(body):
        fk = _FK_BLOCK.search(fragment)
        if fragment.upper().startswith("CONSTRAINT") and fk:
            table.foreign_keys.append(
                ForeignKey(
                    columns=_csv(fk.group(1)),
                    target_table=fk.group(2),
                    target_columns=_csv(fk.group(3)),
                    on_delete=fk.group(4).upper().replace("  ", " ") if fk.group(4) else None,
                )
            )
            continue
        if fragment.upper().startswith("CONSTRAINT") or fragment.upper().startswith("UNIQUE"):
            unique = re.search(r"UNIQUE\s*\(([^)]*)\)", fragment, re.I)
            if unique:
                for column_name in _csv(unique.group(1)):
                    column = table.column_named(column_name)
                    if column:
                        column.unique = True
            continue
        column = parse_columndef(fragment)
        if column:
            existing = table.column_named(column.name)
            if existing is None:
                table.columns.append(column)
    schema.tables[name] = table


def _csv(fragment: str) -> list[str]:
    return [piece.strip() for piece in fragment.split(",") if piece.strip()]


def apply_alter_table(schema: Schema, statement: str) -> None:
    add_column = _ALTER_ADD_COLUMN.match(statement)
    if add_column:
        table_name = add_column.group(1)
        column_fragment = add_column.group(2) + " " + add_column.group(3)
        table = schema.tables.get(table_name)
        if table is None:
            return
        column = parse_columndef(column_fragment)
        if column and table.column_named(column.name) is None:
            table.columns.append(column)
        return
    drop_column = _ALTER_DROP_COLUMN.match(statement)
    if drop_column:
        table = schema.tables.get(drop_column.group(1))
        gone = drop_column.group(2)
        if table is not None:
            table.columns = [c for c in table.columns if c.name != gone]
            table.indexes = [i for i in table.indexes if not _index_mentions(i, gone)]
        return
    set_not_null = _ALTER_SET_NOT_NULL.match(statement)
    if set_not_null:
        table = schema.tables.get(set_not_null.group(1))
        column = table.column_named(set_not_null.group(2)) if table else None
        if column:
            column.nullable = False
        return
    drop_not_null = _ALTER_DROP_NOT_NULL.match(statement)
    if drop_not_null:
        table = schema.tables.get(drop_not_null.group(1))
        column = table.column_named(drop_not_null.group(2)) if table else None
        if column:
            column.nullable = True
        return
    set_type = _ALTER_SET_TYPE.match(statement)
    if set_type:
        table = schema.tables.get(set_type.group(1))
        column = table.column_named(set_type.group(2)) if table else None
        if column:
            column.type = _extract_type(set_type.group(3).strip())
        return
    rename = _ALTER_RENAME_H2.match(statement) or _ALTER_RENAME_STD.match(statement)
    if rename:
        table = schema.tables.get(rename.group(1))
        column = table.column_named(rename.group(2)) if table else None
        if column:
            column.name = rename.group(3)
        return
    constraint = _ALTER_ADD_CONSTRAINT.match(statement)
    if constraint:
        table = schema.tables.get(constraint.group(1))
        if table is None:
            return
        fk = _FK_BLOCK.search(constraint.group(3))
        if fk:
            table.foreign_keys = [
                existing for existing in table.foreign_keys
                if existing.columns != _csv(fk.group(1))
            ]
            table.foreign_keys.append(
                ForeignKey(
                    columns=_csv(fk.group(1)),
                    target_table=fk.group(2),
                    target_columns=_csv(fk.group(3)),
                    on_delete=fk.group(4) if fk.group(4) else None,
                )
            )
        else:
            unique = re.search(r"UNIQUE\s*\(([^)]*)\)", constraint.group(3), re.I)
            if unique:
                for column_name in _csv(unique.group(1)):
                    column = table.column_named(column_name)
                    if column:
                        column.unique = True
        return


def _index_mentions(index: str, column: str) -> bool:
    """Si el índice (`[UNIQUE ]nombre ON (a, b)`) cubre la columna: cae con ella."""
    inside = index[index.find("(") + 1:index.rfind(")")]
    return column in _csv(inside)


def apply_statement(schema: Schema, statement: str) -> None:
    head = statement.strip()
    if _CREATE_TABLE.search(head):
        apply_create_table(schema, head)
        return
    if head.upper().startswith("ALTER TABLE"):
        apply_alter_table(schema, head)
        return
    index = _CREATE_INDEX.search(head)
    if index:
        table = schema.tables.get(index.group(3))
        if table is not None:
            prefix = "UNIQUE " if index.group(1) else ""
            columns = index.group(4).strip()
            table.indexes.append(f"{prefix}{index.group(2)} ON ({columns})")
        return
    drop = _DROP_TABLE.match(head)
    if drop:
        schema.tables.pop(drop.group(1), None)


def build_schema(migrations_dir: Path) -> tuple[Schema, list[tuple[int, str]]]:
    """Aplica las migraciones en orden y devuelve (esquema, etapas aplicadas)."""
    files = []
    for file in migrations_dir.glob("*.sql"):
        match = MIGRATION_PATTERN.match(file.name)
        if match:
            files.append((int(match.group(1)), match.group(2), file))
    files.sort(key=lambda item: item[0])
    schema = Schema()
    provenance: list[tuple[int, str]] = []
    for number, label, file in files:
        text = file.read_text(encoding="utf-8")
        for statement in split_statements(text):
            apply_statement(schema, statement)
        provenance.append((number, label))
    return schema, provenance


# Grafías que H2 acepta y PostgreSQL rechaza. Una migración de la carpeta
# PostgreSQL que las use fallará en producción al primer arranque; el intérprete
# de arriba las entiende igual (para que el mapa salga bien), así que sin esta
# lista la paridad estructural daría los dos esquemas por iguales y nadie se
# enteraría hasta desplegar. La forma de comprobarlo de verdad es
# `make postgres-smoke`; esto solo adelanta el aviso a milisegundos.
_H2_ONLY = (
    (re.compile(r"ALTER\s+COLUMN\s+\w+\s+RENAME\s+TO", re.I),
     "`ALTER COLUMN … RENAME TO` es sintaxis de H2; PostgreSQL usa `RENAME COLUMN … TO`"),
    (re.compile(r"ALTER\s+COLUMN\s+\w+\s+SET\s+NULL\b", re.I),
     "`ALTER COLUMN … SET NULL` es sintaxis de H2; PostgreSQL usa `DROP NOT NULL`"),
    (re.compile(r"\bAUTO_INCREMENT\b", re.I),
     "`AUTO_INCREMENT` es sintaxis de H2/MySQL; PostgreSQL usa `GENERATED … AS IDENTITY`"),
    (re.compile(r"\bIDENTITY\s*\(", re.I),
     "`IDENTITY(…)` es sintaxis de H2; PostgreSQL usa `GENERATED … AS IDENTITY`"),
)


def dialect_findings(migrations_dir: Path) -> list[str]:
    """Sentencias de la carpeta que PostgreSQL no aceptaría (una línea por hallazgo)."""
    findings: list[str] = []
    for file in sorted(migrations_dir.glob("*.sql"), key=lambda f: f.name):
        if not MIGRATION_PATTERN.match(file.name):
            continue
        for statement in split_statements(file.read_text(encoding="utf-8")):
            for pattern, reason in _H2_ONLY:
                if pattern.search(statement):
                    findings.append(f"- {file.name}: {reason}")
    return findings
