#!/usr/bin/env bash
# Arranca el servicio del módulo de auditoría técnica.
#
# Escucha por defecto en 127.0.0.1:8790 (bucle local a propósito) y guarda los
# incidentes y las métricas en una base SQLite propia, sin relación con la de la
# aplicación. La API de Java se conecta con SERENITY_AUDIT_ENDPOINT y
# SERENITY_AUDIT_INGEST_TOKEN; este script solo levanta el servicio.
#
# Uso: scripts-agent-ai/audit-rs-serve.sh [--port PUERTO] [--token TOKEN]
#        [--bind DIRECCION] [--db FICHERO]
#
# El token es obligatorio: sin él el servicio no arranca, porque aceptaría
# escrituras de cualquiera. También vale SERENITY_AUDIT_INGEST_TOKEN del entorno,
# que es lo recomendable: un argumento queda en el historial del intérprete y en
# la lista de procesos.
#
# A diferencia de los objetivos audit-rs-build/test/lint, aquí la ausencia de
# toolchain es un error y no un salto: un script que dice «arrancado» sin haber
# arrancado nada es peor que uno que se queja.
source "$(dirname "$0")/lib.sh"
set -euo pipefail

PUERTO=8790
BIND=127.0.0.1
TOKEN="${SERENITY_AUDIT_INGEST_TOKEN:-}"
BASE=""

while [ $# -gt 0 ]; do
  case "$1" in
    --port)  [ $# -ge 2 ] || fail "--port necesita un valor";  PUERTO="$2"; shift 2 ;;
    --token) [ $# -ge 2 ] || fail "--token necesita un valor"; TOKEN="$2"; shift 2 ;;
    --bind)  [ $# -ge 2 ] || fail "--bind necesita un valor";  BIND="$2";  shift 2 ;;
    --db)    [ $# -ge 2 ] || fail "--db necesita un valor";    BASE="$2";  shift 2 ;;
    *) fail "Opción desconocida: $1 (valen --port, --token, --bind y --db)" ;;
  esac
done

require_rust

# Un token en blanco o de puros espacios es tan inútil como no tenerlo, y el
# servicio lo rechazaría más tarde con un mensaje menos claro.
if [ -z "${TOKEN//[[:space:]]/}" ]; then
  fail "Falta el token de ingesta. Pásalo con --token o define SERENITY_AUDIT_INGEST_TOKEN. Es obligatorio: sin él el servicio aceptaría escrituras de cualquiera."
fi
if [ "${#TOKEN}" -lt 32 ]; then
  warn "El token tiene ${#TOKEN} caracteres; se recomiendan 32 o más."
fi

# Comprobación de puerto sin depender de ss ni netstat, que no están en todas
# partes. Si este bash no tiene /dev/tcp la comprobación no concluye nada y el
# servicio fallará al abrir el zócalo, que es donde se iba a enterar igual.
if (exec 3<>"/dev/tcp/$BIND/$PUERTO") 2>/dev/null; then
  fail "El puerto $PUERTO ya está en uso en $BIND. Usa otro: --port 8791"
fi

cd "$AUDIT_RS_DIR"
cargo_cmd build --quiet --offline --release

export SERENITY_AUDIT_BIND="$BIND:$PUERTO"
export SERENITY_AUDIT_INGEST_TOKEN="$TOKEN"
if [ -n "$BASE" ]; then
  export SERENITY_AUDIT_DB="$BASE"
fi

info "audit-rs en $BIND:$PUERTO (Ctrl-C para parar)…"
# El binario, no `cargo run`: con exec el servicio queda como proceso principal y
# Ctrl-C le llega directo, sin pasar por el intérprete.
exec "$AUDIT_RS_DIR/target/release/audit-rs"
