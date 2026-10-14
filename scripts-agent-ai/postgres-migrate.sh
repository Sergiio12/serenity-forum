#!/usr/bin/env bash
# Aplica las migraciones del dialecto PostgreSQL sobre un PostgreSQL 16 real,
# una a una y cada una en su transacción (como hace Flyway), y compara el
# catálogo resultante (`information_schema.columns`) con lo que el texto de esas
# migraciones promete (`serenity_schema_map live`): tablas, columnas, tipo y
# nulabilidad, también en las tablas sombra `_aud` que Envers valida al arrancar.
#
# Es la mitad de `postgres-smoke` que no necesita la JVM ni el driver JDBC: en
# un entorno sin Maven Central (el paquete offline no trae `postgresql` ni
# `flyway-database-postgresql`) sigue comprobando que una migración nueva se
# aplica de verdad en el motor de producción. `postgres-smoke` añade después la
# validación de entidades y el recorrido de la API.
#
#   · PG_DSN definido (postgresql://usuario:clave@host:puerto/bd) → se usa ese
#     servidor; la base debe estar VACÍA (sin tablas en `public`).
#   · Si no → PostgreSQL efímero con los binarios de bootstrap-tools.sh
#     (pgserver), destruido al salir pase lo que pase.
#
# Sin binarios y sin PG_DSN se salta con un aviso, salvo con TOOLS_STRICT=1.
#
# Uso: scripts-agent-ai/postgres-migrate.sh
source "$(dirname "$0")/lib.sh"
set -euo pipefail

MIGRATIONS="$REPO_ROOT/apps/api-java/src/main/resources/db/migration-postgres"
DATA_DIR=""
PG_BIN=""
CATALOG="$(mktemp -t serenity-catalog.XXXXXX.csv)"

cleanup() {
  rm -f "$CATALOG"
  if [ -n "$DATA_DIR" ]; then
    "$PG_BIN/pg_ctl" -D "$DATA_DIR" -m fast -s stop >/dev/null 2>&1 || true
    rm -rf "$DATA_DIR"
  fi
}
trap cleanup EXIT

free_port() {
  python3 - <<'PY'
import socket
with socket.socket() as s:
    s.bind(("127.0.0.1", 0))
    print(s.getsockname()[1])
PY
}

PG_BIN="$(postgres_bin_dir || true)"
if [ -z "$PG_BIN" ] || [ ! -x "$PG_BIN/psql" ]; then
  if [ "${TOOLS_STRICT:-0}" = "1" ]; then
    fail "No hay psql (binarios de PostgreSQL en $TOOLS_VENV) y TOOLS_STRICT=1: ejecuta scripts-agent-ai/bootstrap-tools.sh"
  fi
  warn "No hay psql (binarios de PostgreSQL en $TOOLS_VENV): se salta la aplicación real de las migraciones (bootstrap-tools.sh lo instala; con TOOLS_STRICT=1 fallaría)"
  exit 0
fi

if [ -z "${PG_DSN:-}" ]; then
  DATA_DIR="$(mktemp -d -t serenity-pgm.XXXXXX)"
  PORT="$(free_port)"
  info "PostgreSQL efímero ($("$PG_BIN/pg_ctl" --version | sed 's/^pg_ctl (PostgreSQL) //')) en 127.0.0.1:$PORT…"
  "$PG_BIN/initdb" -D "$DATA_DIR" -U serenity --auth=trust -E UTF8 --no-locale >"$DATA_DIR.initdb.log" 2>&1 \
    || { cat "$DATA_DIR.initdb.log" >&2; fail "initdb falló"; }
  rm -f "$DATA_DIR.initdb.log"
  "$PG_BIN/pg_ctl" -D "$DATA_DIR" -w -s -l "$DATA_DIR/server.log" \
    -o "-p $PORT -k $DATA_DIR -c listen_addresses=127.0.0.1 -c fsync=off" start \
    || { cat "$DATA_DIR/server.log" >&2; fail "PostgreSQL no arrancó"; }
  "$PG_BIN/createdb" -h 127.0.0.1 -p "$PORT" -U serenity serenity
  PG_DSN="postgresql://serenity@127.0.0.1:$PORT/serenity"
else
  info "PostgreSQL externo: ${PG_DSN%%\?*}"
fi

psql_q() { "$PG_BIN/psql" -q -X -v ON_ERROR_STOP=1 "$PG_DSN" "$@"; }

existing="$(psql_q -A -t -c "select count(*) from information_schema.tables where table_schema='public'")"
[ "$existing" = "0" ] || fail "La base de PG_DSN no está vacía ($existing tablas en public): usa una base nueva."

# Orden numérico por versión (V9 antes que V10), cada migración en su transacción.
count=0
while IFS= read -r file; do
  if ! psql_q --single-transaction -f "$file" >/dev/null 2>"$CATALOG"; then
    cat "$CATALOG" >&2
    fail "La migración $(basename "$file") no se aplica en PostgreSQL"
  fi
  count=$((count + 1))
done < <(find "$MIGRATIONS" -maxdepth 1 -name 'V*.sql' -printf '%f\n' | sort -t V -k2 -n | sed "s#^#$MIGRATIONS/#")
[ "$count" -gt 0 ] || fail "No hay migraciones en $MIGRATIONS"
ok "$count migraciones aplicadas en PostgreSQL"

psql_q -A -t -F, -c "select table_name, column_name, data_type, coalesce(character_maximum_length::text, ''), is_nullable
  from information_schema.columns where table_schema = 'public' order by table_name, ordinal_position" > "$CATALOG"

PYTHONPATH="$REPO_ROOT/tools/schema-map/src" python3 -m serenity_schema_map \
  --migrations "$MIGRATIONS" live --catalog "$CATALOG"
ok "POSTGRES MIGRATE OK: el catálogo de PostgreSQL coincide con las $count migraciones del dialecto"
