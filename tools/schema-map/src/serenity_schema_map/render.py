"""Las tres vistas del esquema: resumen, tabla en detalle y Markdown (+Mermaid)."""

from __future__ import annotations

from serenity_schema_map.model import Column, Schema, Table


def summary_lines(schema: Schema, provenance: list[tuple[int, str]]) -> list[str]:
    stats = schema.summary_stats()
    latest = provenance[-1] if provenance else (0, "—")
    lines = [
        f"Migraciones aplicadas: {len(provenance)} (última: V{latest[0]} · {latest[1]})",
        f"Tablas de aplicación: {stats['tables']} "
        f"(+{stats['shadow_tables']} sombra `_aud` de Envers)",
        f"Columnas: {stats['columns']} · Claves foráneas: {stats['foreign_keys']} · "
        f"Índices: {stats['indexes']}",
    ]
    big = max(schema.alive(), key=lambda t: len(t.columns), default=None)
    if big:
        lines.append(f"La tabla más ancha es `{big.name}` con {len(big.columns)} columnas.")
    return lines


def table_line_header() -> list[str]:
    return ["| Columna | Tipo | Nulo | Extra |", "| ------- | ---- | ---- | ----- |"]


def table_row(column: Column) -> str:
    extras: list[str] = []
    if column.primary_key:
        extras.append("PK")
    if column.unique:
        extras.append("UNICA")
    if column.default is not None:
        extras.append(f"por defecto `{column.default}`")
    return (
        f"| `{column.name}` | {column.type} | "
        f"{'sí' if column.nullable else 'no'} | {' · '.join(extras) if extras else '—'} |"
    )


def describe_table(table: Table) -> list[str]:
    lines = [f"## `{table.name}` — {len(table.columns)} columnas", ""]
    lines.extend(table_line_header())
    for column in table.columns:
        lines.append(table_row(column))
    if table.foreign_keys:
        lines.append("")
        lines.append("Relaciones:")
        for fk in table.foreign_keys:
            leave = f", al borrar: {fk.on_delete}" if fk.on_delete else ""
            target_cols = ", ".join(f"`{c}`" for c in fk.target_columns)
            source_cols = ", ".join(f"`{c}`" for c in fk.columns)
            lines.append(f"- {source_cols} → `{fk.target_table}` ({target_cols}){leave}")
    if table.indexes:
        lines.append("")
        lines.append("Índices:")
        for index in table.indexes:
            lines.append(f"- {index}")
    return lines


GENERATED_MARK = (
    "> **GENERADO AUTOMÁTICAMENTE por `tools/schema-map` — no editar a mano.**\n"
    "> Regenera con:\n"
    "> `PYTHONPATH=tools/schema-map/src python3 -m serenity_schema_map markdown"
    " --out docs/SCHEMA.md`"
)


def render_markdown(schema: Schema, provenance: list[tuple[int, str]],
                    with_mermaid: bool = False) -> str:
    stats = schema.summary_stats()
    latest = provenance[-1] if provenance else (0, "—")
    lines = [
        "# Esquema de la base de datos de Serenity Forum",
        "",
        GENERATED_MARK,
        "",
        f"**{len(provenance)} migraciones (última V{latest[0]}) · {stats['tables']} tablas "
        f"de aplicación (+{stats['shadow_tables']} sombra `_aud`) · {stats['columns']} columnas "
        f"· {stats['foreign_keys']} claves foráneas · {stats['indexes']} índices**",
        "",
    ]
    if with_mermaid:
        lines.extend(render_mermaid(schema))
        lines.append("")
    for table in schema.alive():
        lines.extend(describe_table(table))
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def render_mermaid(schema: Schema) -> list[str]:
    """Bloque Mermaid `erDiagram` con las relaciones por clave foránea."""
    edges: list[str] = []
    for table in schema.alive():
        for fk in table.foreign_keys:
            target = fk.target_table
            if target not in schema.tables:
                continue
            rel = "||--o{" if not fk.on_delete else "||--|{"
            label = ", ".join(fk.columns)
            edges.append(f'    {target} {rel} {table.name} : "{label}"')
    return ["```mermaid", "erDiagram", *edges, "```"]


def render_check(schema: Schema) -> list[str]:
    """Observaciones de salud del esquema, redactadas para personas."""
    findings: list[str] = []
    missing_parent = []
    for table in schema.alive():
        for fk in table.foreign_keys:
            if fk.target_table not in schema.tables:
                missing_parent.append(
                    f"- `{table.name}` apunta a tabla desaparecida `{fk.target_table}`"
                )
    findings.extend(missing_parent)
    no_created = [
        table.name for table in schema.alive()
        if table.column_named("created_at") is None
        and table.name != "revinfo"  # tabla meta de Envers: su instante es revtstmp
        and not table.is_derived  # índice de búsqueda: se reconstruye, no se audita
    ]
    if no_created:
        findings.append(
            "- Tablas sin `created_at` (fuera de la pista de auditoría V27+): "
            + ", ".join(no_created)
        )
    if not findings:
        findings.append("El esquema no muestra anomalías estructurales.")
    return findings
