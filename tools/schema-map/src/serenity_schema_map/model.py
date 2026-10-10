"""El esquema actual, como el mapa lo entiende."""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(slots=True)
class Column:
    """Una columna con lo que se ve en la migración que la toca."""

    name: str
    type: str
    nullable: bool = True
    default: str | None = None
    primary_key: bool = False
    unique: bool = False


@dataclass(slots=True)
class ForeignKey:
    """Sales de `table.columns` hacia `target(table)(column)`."""

    columns: list[str]
    target_table: str
    target_columns: list[str]
    on_delete: str | None = None  # CASCADE, SET NULL… tal cual aparece


@dataclass(slots=True)
class Table:
    """Una tabla y todo lo que el mapa sabe enseñar de ella."""

    name: str
    columns: list[Column] = field(default_factory=list)
    foreign_keys: list[ForeignKey] = field(default_factory=list)
    indexes: list[str] = field(default_factory=list)

    def column_named(self, name: str) -> Column | None:
        return next((c for c in self.columns if c.name == name), None)

    @property
    def is_audit_shadow(self) -> bool:
        """Las tablas `_aud` de Envers no se documentan: ya las cuenta la base."""
        return self.name.endswith("_aud")

    @property
    def is_derived(self) -> bool:
        """Tablas derivadas de otras y reconstruibles (el índice de búsqueda, ADR 0025):
        no son dato propio, así que no llevan la pista de auditoría ni `created_at`."""
        return self.name.startswith("search_")


@dataclass(slots=True)
class Schema:
    """El conjunto ordenado, con las operaciones que el parser usa."""

    tables: dict[str, Table] = field(default_factory=dict)

    def require(self, name: str) -> Table:
        table = self.tables.get(name)
        if table is None:
            raise KeyError(name)
        return table

    def alive(self) -> list[Table]:
        """Las tablas documentables, ordenadas por nombre (las `_aud`, fuera)."""
        return sorted(
            (t for t in self.tables.values() if not t.is_audit_shadow), key=lambda t: t.name
        )

    def summary_stats(self) -> dict[str, int]:
        alive = self.alive()
        shadow = [t for t in self.tables.values() if t.is_audit_shadow]
        fk_count = sum(len(t.foreign_keys) for t in alive)
        return {
            "tables": len(alive),
            "shadow_tables": len(shadow),
            "columns": sum(len(t.columns) for t in alive),
            "foreign_keys": fk_count,
            "indexes": sum(len(t.indexes) for t in alive),
        }
