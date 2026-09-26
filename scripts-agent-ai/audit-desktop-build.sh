#!/usr/bin/env bash
# Compila la aplicación de escritorio de la auditoría técnica (Java 21 + Swing, sin dependencias)
# con el javac del bundle offline. Deja las clases en technical-audit-rs/desktop/target/classes.
#
# Uso: scripts-agent-ai/audit-desktop-build.sh
source "$(dirname "$0")/lib.sh"
set -euo pipefail

require_bundle
cd "$AUDIT_RS_DIR/desktop"
info "Compilando la aplicación de escritorio (technical-audit-rs/desktop)…"

rm -rf target/classes
mkdir -p target/classes
find src/main/java -name '*.java' > target/sources.txt
# Sin -cp: la aplicación solo usa java.base, java.desktop y java.net.http.
"$JDK_DIR/bin/javac" -encoding UTF-8 --release 21 -Xlint:all -Werror \
  -d target/classes @target/sources.txt
cp -r src/main/resources/. target/classes/

ok "BUILD OK → technical-audit-rs/desktop/target/classes"
