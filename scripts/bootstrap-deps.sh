#!/usr/bin/env bash
# Restaura el bundle offline de dependencias (jars + JDK jlink + herramientas)
# desde la rama `ci/deps-cache` del repositorio. Necesario solo en entornos
# sin acceso a Maven Central; en una máquina normal basta Maven.
# Usage: scripts/bootstrap-deps.sh
set -euo pipefail
cd "$(dirname "$0")/.."

BRANCH="ci/deps-cache"
DEST_TOOLS="$HOME/tools/jdk21"
DEST_LIBS="$HOME/.m2/serenity/libs"
DEST_TOOLS_DIR="$HOME/.m2/serenity/tools"

if [ -d "$DEST_LIBS" ] && [ -d "$DEST_TOOLS" ]; then
  echo "El bundle offline ya está restaurado en ~/.m2/serenity y ~/tools."
  exit 0
fi

echo "Descargando bundle de dependencias desde la rama $BRANCH…"
git fetch origin "$BRANCH"
WORK="$(mktemp -d)"
git archive "FETCH_HEAD" cache-bundle | tar -x -C "$WORK"

mkdir -p "$HOME/.m2/serenity" "$HOME/tools"
mv "$WORK/cache-bundle/libs" "$DEST_LIBS"
if [ -d "$WORK/cache-bundle/tools" ]; then
  mv "$WORK/cache-bundle/tools" "$DEST_TOOLS_DIR"
fi
mv "$WORK/cache-bundle/jdk21" "$DEST_TOOLS"
rm -rf "$WORK"

echo "Bundle restaurado:"
echo "  - bibliotecas: $DEST_LIBS"
echo "  - herramientas: $DEST_TOOLS_DIR"
echo "  - JDK portátil: $DEST_TOOLS"
