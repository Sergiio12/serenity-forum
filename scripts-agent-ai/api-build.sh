#!/usr/bin/env bash
# Compila la API (Java 21) con `javac` y el bundle offline de dependencias.
# Funciona sin Maven ni red: es el camino de compilación reproducible del proyecto.
#
# Uso: scripts-agent-ai/api-build.sh
source "$(dirname "$0")/lib.sh"
set -euo pipefail

cd "$API_DIR"
info "Compilando la API (Java) en apps/api-java…"

CP="$(bundle_classpath)"
rm -rf target/classes
mkdir -p target/classes
find src/main/java -name '*.java' > target/sources.txt
"$JDK_DIR/bin/javac" -encoding UTF-8 --release 21 -parameters \
  -cp "$CP" -d target/classes @target/sources.txt
cp -r src/main/resources/. target/classes/

ok "BUILD OK: $(find target/classes -name '*.class' | wc -l) clases"
