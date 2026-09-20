#!/usr/bin/env bash
# Restaura el bundle offline de dependencias (JARs + JDK portátil + herramientas)
# desde la rama `ci/deps-cache` del repositorio.
#
# Solo es necesario en entornos sin acceso a Maven Central; en una máquina con
# Maven y red basta `mvn`. Con el bundle restaurado, toda la verificación de la
# API funciona sin conexión.
#
# Uso: scripts-agent-ai/bootstrap-deps.sh
source "$(dirname "$0")/lib.sh"
set -euo pipefail

BRANCH="ci/deps-cache"
DEST_LIBS="$LIBS_DIR/libs"
DEST_TOOLS="$LIBS_DIR/tools"
DEST_JDK="$JDK_DIR"

if [ -d "$DEST_LIBS" ] && [ -x "$DEST_JDK/bin/java" ]; then
  ok "El bundle offline ya está restaurado ($LIBS_DIR y $JDK_DIR)."
  exit 0
fi

info "Descargando el bundle de dependencias desde la rama $BRANCH…"
cd "$REPO_ROOT"
git fetch origin "$BRANCH"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
git archive FETCH_HEAD cache-bundle | tar -x -C "$WORK"

mkdir -p "$LIBS_DIR" "$(dirname "$DEST_JDK")"
mv "$WORK/cache-bundle/libs" "$DEST_LIBS"
[ -d "$WORK/cache-bundle/tools" ] && mv "$WORK/cache-bundle/tools" "$DEST_TOOLS"
mv "$WORK/cache-bundle/jdk21" "$DEST_JDK"

ok "Bundle restaurado:"
printf '  · bibliotecas:  %s\n' "$DEST_LIBS"
printf '  · herramientas: %s\n' "$DEST_TOOLS"
printf '  · JDK portátil: %s\n' "$DEST_JDK"
