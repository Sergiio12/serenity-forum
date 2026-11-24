#!/usr/bin/env bash
# Arranca la aplicación completa contra PostgreSQL 16 (el motor de producción).
#
# La suite normal corre sobre H2; esto comprueba que todas las migraciones del
# dialecto PostgreSQL se aplican de verdad, las entidades validan contra ese
# esquema (`PostgresSmokeTest`) y las escrituras (`PostgresWriteSmokeTest`) y
# carreras de sanciones y apelaciones terminan bien ahí. Dos maneras de tener el
# servidor:
#
#   · SERENITY_DB_URL definido → se usa ese servidor tal cual (la CI pasa aquí
#     el contenedor de servicio; también vale un PostgreSQL propio).
#   · Si no → se levanta uno efímero con los binarios que instala
#     bootstrap-tools.sh (pgserver, PostgreSQL 16 de PyPI): initdb en una
#     carpeta temporal, puerto libre de localhost, y se destruye al salir,
#     pase lo que pase.
#
# Sin binarios y sin URL se salta con un aviso, salvo con TOOLS_STRICT=1 (la
# CI), donde faltar es fallar: una puerta que se salta en silencio no es puerta.
#
# Uso: scripts-agent-ai/postgres-smoke.sh
source "$(dirname "$0")/lib.sh"
set -euo pipefail

TEST_CLASS="com.serenity.forum.config.PostgresSmokeTest,com.serenity.forum.config.PostgresWriteSmokeTest,com.serenity.forum.config.PostgresConcurrencyTest,com.serenity.forum.moderation.PostgresBanConcurrencyTest"
DATA_DIR=""
PG_BIN=""

cleanup() {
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

if [ -z "${SERENITY_DB_URL:-}" ]; then
  PG_BIN="$(postgres_bin_dir || true)"
  if [ -z "$PG_BIN" ]; then
    if [ "${TOOLS_STRICT:-0}" = "1" ]; then
      fail "No hay PostgreSQL (ni binarios en $TOOLS_VENV ni SERENITY_DB_URL) y TOOLS_STRICT=1: ejecuta scripts-agent-ai/bootstrap-tools.sh"
    fi
    warn "No hay PostgreSQL (ni binarios en $TOOLS_VENV ni SERENITY_DB_URL): se salta el smoke del motor de producción (bootstrap-tools.sh lo instala; con TOOLS_STRICT=1 fallaría)"
    exit 0
  fi
  DATA_DIR="$(mktemp -d -t serenity-pg.XXXXXX)"
  PORT="$(free_port)"
  info "PostgreSQL efímero ($("$PG_BIN/pg_ctl" --version | sed 's/^pg_ctl (PostgreSQL) //')) en 127.0.0.1:$PORT…"
  # Sin contraseña para el superusuario del clúster: solo escucha en localhost,
  # vive lo que dura esta ejecución y el directorio se borra al salir.
  "$PG_BIN/initdb" -D "$DATA_DIR" -U serenity --auth=trust -E UTF8 --no-locale >"$DATA_DIR.initdb.log" 2>&1 \
    || { cat "$DATA_DIR.initdb.log" >&2; fail "initdb falló"; }
  rm -f "$DATA_DIR.initdb.log"
  "$PG_BIN/pg_ctl" -D "$DATA_DIR" -w -s -l "$DATA_DIR/server.log" \
    -o "-p $PORT -k $DATA_DIR -c listen_addresses=127.0.0.1 -c fsync=off" start \
    || { cat "$DATA_DIR/server.log" >&2; fail "PostgreSQL no arrancó"; }
  "$PG_BIN/createdb" -h 127.0.0.1 -p "$PORT" -U serenity serenity
  export SERENITY_DB_URL="jdbc:postgresql://127.0.0.1:$PORT/serenity"
  export SERENITY_DB_USERNAME="serenity"
  export SERENITY_DB_PASSWORD=""
else
  info "PostgreSQL externo: $SERENITY_DB_URL"
fi

# Los dos JAR que solo PostgreSQL necesita (runtime en el pom): sin ellos el
# contexto no arranca y el fallo sería una traza de Spring, no un mensaje.
require_bundle_jars postgresql flyway-database-postgresql

export SERENITY_RUN_POSTGRES_TESTS=true
log="$(mktemp)"
status=0
API_TEST_SELECT="$TEST_CLASS" "$REPO_ROOT/scripts-agent-ai/api-test.sh" 2>&1 | tee "$log" || status=$?
# La clase está condicionada a la variable de entorno: si la consola la viera
# como «saltada», saldría en verde sin haber arrancado nada. Se exige que haya
# corrido y pasado.
if [ "$status" -ne 0 ]; then
  rm -f "$log"
  fail "El smoke de PostgreSQL ha fallado (código $status)"
fi
if grep -qE '\[ +0 tests successful' "$log" || ! grep -qE '\[ +[1-9][0-9]* tests successful' "$log"; then
  rm -f "$log"
  fail "Los smoke de PostgreSQL no llegaron a ejecutarse (¿SERENITY_RUN_POSTGRES_TESTS no ha llegado a la JVM?)"
fi
rm -f "$log"
ok "POSTGRES SMOKE OK: la aplicación arranca contra PostgreSQL con todas las migraciones aplicadas"
