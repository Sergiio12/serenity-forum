# `serenity-schema-map` — el mapa vivo del esquema

Las migraciones Flyway son la única fuente de verdad sobre cómo es la base de
datos, pero nadie —humano o máquina— debería tener que leerse 45 ficheros SQL
para responder «¿qué columnas tiene `users`?» o «¿de dónde cuelga esta
clave?». Esta herramienta **reproduce las migraciones en orden** como haría
Flyway y mantiene el esquema resultante en memoria: desde ahí lo resume, lo
describe tabla a tabla, lo dibuja, compara dialectos y lo vigila.

Es Python de biblioteca estándar, sin instalación y sin base de datos: el mapa
se regenera en fracciones de segundo sobre el propio repositorio.

## Uso

```bash
# Resumen (migraciones aplicadas, tablas, columnas, relaciones, anomalías)
PYTHONPATH=tools/schema-map/src python3 -m serenity_schema_map summary

# Una tabla en concreto: columnas con tipo/nulo/extra, relaciones e índices
PYTHONPATH=tools/schema-map/src python3 -m serenity_schema_map table event_journal

# El documento navegable (se escribe en docs/SCHEMA.md y va al repositorio)
PYTHONPATH=tools/schema-map/src python3 -m serenity_schema_map markdown --mermaid --out docs/SCHEMA.md

# Guardián para CI: exit 1 si hay anomalías estructurales
PYTHONPATH=tools/schema-map/src python3 -m serenity_schema_map check

# Paridad estructural entre H2 y PostgreSQL (tablas, columnas, claves e índices)
PYTHONPATH=tools/schema-map/src python3 -m serenity_schema_map \
  --migrations apps/api-java/src/main/resources/db/migration-postgres compare \
  --against apps/api-java/src/main/resources/db/migration

# Las migraciones frente al catálogo de un PostgreSQL que acaba de aplicarlas
# (CSV de information_schema.columns: tabla,columna,data_type,longitud,is_nullable;
# lo produce scripts-agent-ai/postgres-migrate.sh = `make postgres-migrate`)
PYTHONPATH=tools/schema-map/src python3 -m serenity_schema_map \
  --migrations apps/api-java/src/main/resources/db/migration-postgres live --catalog catalogo.csv
```

Las migraciones se leen de `apps/api-java/src/main/resources/db/migration`
por defecto (relativo al directorio desde el que se invoca); se puede apuntar
a otra carpeta con `--migrations RUTA`.

### Qué sostiene cada vista

| Vista | Salida | Para quién |
| ----- | ------ | ---------- |
| `summary` | conteos y la tabla más ancha en texto plano | terminal |
| `table NOMBRE` | Markdown de la tabla (columnas, relaciones salientes, índices) | terminal / pegar en una PR |
| `markdown` | documento con huella «GENERADO», diagrama Mermaid `erDiagram` (`--mermaid`) y una sección por tabla | `docs/SCHEMA.md` |
| `check` | nada si todo está en orden; lista de anomalías si no | CI (`exit 1`) |
| `compare` | diferencias de forma entre dos historiales, tolerando adaptaciones dialectales | paridad H2/PostgreSQL |

Las tablas sombra de Envers (`*_aud`) y el registro de revisiones (`revinfo`)
se reconocen como infraestructura: no aparecen en el mapa ni disparan alarmas.

### Políticas del lector

El SQL de H2/PostgreSQL que usa el proyecto se interpreta con reglas
explícitas, todas probadas:

- **Las migraciones ganan en orden**: un `CREATE TABLE` posterior redefine la
  tabla; una clave foránea declarada dos veces sobre las mismas columnas se
  queda con la **última** definición (ocurre de verdad: V7 declaró
  `bookmarks → forum_threads` y V26 la reescribió con `ON DELETE CASCADE`).
- **`GENERATED … AS IDENTITY` es el default** de las claves primarias, no el
  `DEFAULT` que esa frase lleva dentro.
- **La clave primaria nunca admite nulos**, aunque el DDL no diga `NOT NULL`.
- Los `UNIQUE (…)` de tabla marcan las columnas, no crean tablas nuevas
  (regresión cubierta por test: confundir esto fabricaba «tablas fantasma»
  con nombres de columna).

### Anomalías que vigila `check`

- Claves foráneas que apuntan a una tabla inexistente.
- Tablas de aplicación sin `created_at` (romperían la convención de auditoría
  del proyecto). Quedan fuera `revinfo` (su instante es `revtstmp`) y las tablas
  derivadas `search_*` del índice de búsqueda (ADR 0025): se reconstruyen desde
  su fuente, no son dato propio.

## Desarrollo

```bash
# Pruebas (unittest, biblioteca estándar, sin red ni disco fuera del repo)
cd tools/schema-map && python3 -m unittest discover -s tests -t .
```

Árbol: `model.py` (esquema como grafos de dataclasses), `parser.py` (lector
de DDL y aplicador de migraciones), `render.py` (las cuatro vistas) y
`cli.py`. Si una migración futura introduce SQL que el lector no entiende,
el fallo correcto es una prueba roja aquí — no un mapa mentiroso.
