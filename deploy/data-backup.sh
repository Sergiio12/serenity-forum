#!/usr/bin/env bash
# Crea y verifica una copia del volumen de datos del despliegue por defecto
# (H2 en fichero + avatares), detiene la API el tiempo justo para que la copia
# sea coherente y la vuelve a arrancar aunque la copia falle.
#
# Uso:
#   deploy/data-backup.sh
#   SERENITY_BACKUP_DIR=/srv/serenity/backups deploy/data-backup.sh
#
# H2 escribe páginas en el fichero mientras la API está viva: copiarlo en
# caliente puede producir una base que no abre. Por eso el script para el
# servicio `api` (la SPA sigue sirviendo su «no disponible» de nginx), empaqueta
# /app/data con la propia imagen de la API —sin descargar ninguna otra— y
# arranca la API de nuevo en un `trap`, pase lo que pase en medio.
#
# Con PostgreSQL (`compose.postgres.yml`) la base se respalda con
# `postgres-backup.sh`; este script sigue siendo útil allí para los avatares.
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
DEPLOY_DIR="$REPO_ROOT/deploy"
BACKUP_DIR="${SERENITY_BACKUP_DIR:-$REPO_ROOT/backups}"
RETENTION_DAYS="${SERENITY_BACKUP_RETENTION_DAYS:-14}"

if ! command -v docker >/dev/null 2>&1; then
    printf 'Error: Docker no está instalado o no está en PATH.\n' >&2
    exit 1
fi
if ! [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]]; then
    printf 'Error: SERENITY_BACKUP_RETENTION_DAYS debe ser un entero.\n' >&2
    exit 1
fi

compose=(docker compose)
if [ -f "$DEPLOY_DIR/.env" ]; then
    compose+=(--env-file "$DEPLOY_DIR/.env")
fi
compose+=(-f "$DEPLOY_DIR/compose.yml")

mkdir -p "$BACKUP_DIR"
umask 077
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
archive="$BACKUP_DIR/serenity-data-$timestamp.tar.gz"
checksum="$archive.sha256"

api_was_running=0
if [ -n "$("${compose[@]}" ps --status running --services 2>/dev/null | grep -x api || true)" ]; then
    api_was_running=1
fi

restart_api() {
    if [ "$api_was_running" -eq 1 ]; then
        printf 'Arrancando la API de nuevo…\n'
        "${compose[@]}" start api
    fi
}
trap restart_api EXIT

if [ "$api_was_running" -eq 1 ]; then
    printf 'Deteniendo la API para una copia coherente de H2…\n'
    "${compose[@]}" stop api
fi

printf 'Empaquetando el volumen de datos en %s…\n' "$archive"
# `run` con la imagen de la API: tiene tar, monta el mismo volumen y no deja
# contenedor atrás. Sin `--no-deps` compose arrancaría también la web.
"${compose[@]}" run --rm --no-deps --entrypoint sh -T api \
    -c 'cd /app/data && tar czf - .' > "$archive"

if [ ! -s "$archive" ]; then
    rm -f "$archive"
    printf 'Error: el empaquetado no produjo un fichero válido.\n' >&2
    exit 1
fi

printf 'Verificando el archivo…\n'
if ! tar tzf "$archive" >/dev/null; then
    rm -f "$archive"
    printf 'Error: el archivo no se puede leer.\n' >&2
    exit 1
fi
if ! tar tzf "$archive" | grep -q 'serenity\.mv\.db$'; then
    printf 'Aviso: el archivo no contiene serenity.mv.db; con PostgreSQL es lo esperado.\n' >&2
fi
sha256sum "$archive" > "$checksum"

find "$BACKUP_DIR" -type f -name 'serenity-data-*.tar.gz' \
    -mtime "+$RETENTION_DAYS" -delete
find "$BACKUP_DIR" -type f -name 'serenity-data-*.tar.gz.sha256' \
    -mtime "+$RETENTION_DAYS" -delete

printf 'Backup correcto: %s\n' "$archive"
printf 'Checksum: %s\n' "$checksum"
