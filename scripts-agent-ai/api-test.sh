#!/usr/bin/env bash
# Ejecuta la suite de integración de la API con la consola de JUnit y el bundle offline.
#
# Uso: scripts-agent-ai/api-test.sh [-- <argumentos extra para la consola JUnit>]
#   API_TEST_SELECT=<clase[,clase…]>  ejecuta solo esas clases (postgres-smoke.sh lo usa)
source "$(dirname "$0")/lib.sh"
set -euo pipefail

cd "$API_DIR"
info "Compilando y ejecutando la suite de la API…"

# La consola JUnit standalone es una herramienta de build (no una dependencia de
# test): se mantiene FUERA del classpath de test para que su motor JUnit incluido
# no choque con el que resuelve Spring Boot.
CP="$(find "$LIBS_DIR/libs" -name '*.jar' ! -name 'junit-platform-console-standalone-*' | tr '\n' ':')target/classes:target/test-classes"
CONSOLE_JAR="$(find "$LIBS_DIR/tools" "$LIBS_DIR/libs" -name 'junit-platform-console-standalone-*.jar' 2>/dev/null | head -1)"
[ -n "$CONSOLE_JAR" ] || fail "No se encontró junit-platform-console-standalone en $LIBS_DIR. Ejecuta scripts-agent-ai/bootstrap-deps.sh"

# Recompila las fuentes principales si han cambiado desde el último build.
if [ ! -f target/classes/com/serenity/forum/ForumApplication.class ] \
   || [ -n "$(find src/main -newer target/classes/com/serenity/forum/ForumApplication.class -print -quit 2>/dev/null)" ]; then
  info "Las fuentes principales han cambiado: recompilando primero."
  "$REPO_ROOT/scripts-agent-ai/api-build.sh"
fi

rm -rf target/test-classes
mkdir -p target/test-classes
find src/test/java -name '*.java' > target/test-sources.txt
"$JDK_DIR/bin/javac" -encoding UTF-8 --release 21 -parameters \
  -cp "$CP" -d target/test-classes @target/test-sources.txt
cp -r src/test/resources/. target/test-classes/ 2>/dev/null || true

mkdir -p target/test-reports
# Las opciones de la consola JUnit van antes del comando `execute`.
# `--fail-if-no-tests`: un classpath mal montado que no descubra ninguna clase
# saldría en verde con «0 tests»; así sale con código 2.
if [ -n "${API_TEST_SELECT:-}" ]; then
  seleccion=()
  IFS=',' read -r -a clases <<< "$API_TEST_SELECT"
  for clase in "${clases[@]}"; do
    seleccion+=(--select-class "$clase")
  done
else
  seleccion=(--scan-class-path target/test-classes)
fi
"$JDK_DIR/bin/java" -jar "$CONSOLE_JAR" "$@" \
  execute --class-path "$CP" "${seleccion[@]}" \
  --fail-if-no-tests --reports-dir target/test-reports
