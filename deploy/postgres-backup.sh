#!/usr/bin/env bash
# Crea y verifica un dump lógico de la base PostgreSQL del despliegue.
#
# Uso:
#   deploy/postgres-backup.sh
#   SERENITY_BACKUP_DIR=/srv/serenity/backups deploy/postgres-backup.sh
#
# El dump se genera dentro del contenedor para que la contraseña nunca aparezca
# en los argumentos del proceso del anfitrión. Los avatares viven en el volumen
# serenity-data y necesitan su propia instantánea o copia de volumen.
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
compose+=(
    -f "$DEPLOY_DIR/compose.yml"
    -f "$DEPLOY_DIR/compose.postgres.yml"
    --profile postgres
)

mkdir -p "$BACKUP_DIR"
umask 077
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump="$BACKUP_DIR/serenity-postgres-$timestamp.dump"
checksum="$dump.sha256"

printf 'Creando dump PostgreSQL en %s…\n' "$dump"
"${compose[@]}" exec -T postgres sh -c \
    'pg_dump --format=custom --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
    > "$dump"

if [ ! -s "$dump" ]; then
    rm -f "$dump"
    printf 'Error: pg_dump no produjo un fichero válido.\n' >&2
    exit 1
fi

printf 'Verificando el catálogo del dump…\n'
if ! "${compose[@]}" exec -T postgres pg_restore --list - < "$dump" >/dev/null; then
    rm -f "$dump"
    printf 'Error: el catálogo del dump no se puede leer.\n' >&2
    exit 1
fi
sha256sum "$dump" > "$checksum"

find "$BACKUP_DIR" -type f -name 'serenity-postgres-*.dump' \
    -mtime "+$RETENTION_DAYS" -delete
find "$BACKUP_DIR" -type f -name 'serenity-postgres-*.dump.sha256' \
    -mtime "+$RETENTION_DAYS" -delete

printf 'Backup correcto: %s\n' "$dump"
printf 'Checksum: %s\n' "$checksum"
