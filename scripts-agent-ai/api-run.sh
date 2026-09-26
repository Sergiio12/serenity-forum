#!/usr/bin/env bash
# Arranca la API (Java) contra el bundle offline de dependencias.
#
# Uso: scripts-agent-ai/api-run.sh [puerto]        (por defecto 8080)
source "$(dirname "$0")/lib.sh"
set -euo pipefail

cd "$API_DIR"
PORT="${1:-8080}"

if [ ! -d target/classes/com/serenity/forum ]; then
  info "No hay clases compiladas: compilando la API."
  "$REPO_ROOT/scripts-agent-ai/api-build.sh"
fi

CP="$(bundle_classpath)target/classes"
mkdir -p data

info "API en http://localhost:$PORT (base H2 en apps/api-java/data/)"
exec "$JDK_DIR/bin/java" -cp "$CP" \
  -Dserver.port="$PORT" \
  -Dspring.datasource.url="jdbc:h2:file:./data/serenity;MODE=LEGACY;AUTO_SERVER=FALSE" \
  com.serenity.forum.ForumApplication
