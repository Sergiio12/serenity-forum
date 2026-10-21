#!/usr/bin/env bash
# Cobertura de la suite de la API por la vía offline (ADR 0023).
#
# Hace con el agente y la CLI de JaCoCo lo mismo que `jacoco-maven-plugin`
# hace en `mvn test`: ejecuta la suite con el agente enganchado, escribe el
# informe (XML, CSV y HTML) en target/site/jacoco —la misma ruta que Maven— y
# aplica el suelo de líneas y ramas que declara el pom
# (`jacoco.min-lines`, `jacoco.min-branches`) con .github/scripts/cobertura.py.
#
# Los dos jars (org.jacoco.agent-*-runtime.jar y org.jacoco.cli-*-nodeps.jar)
# vienen en el paquete offline (deps-cache.yml, carpeta tools). Acepta los
# mismos argumentos que api-test.sh (p. ej. API_TEST_SELECT para un subconjunto,
# que entonces mide solo esa parte: útil para ver qué toca una prueba, no para
# juzgar el suelo).
source "$(dirname "$0")/lib.sh"
set -euo pipefail

require_bundle
AGENT="$(find "$LIBS_DIR/tools" "$LIBS_DIR/libs" -name 'org.jacoco.agent-*-runtime.jar' 2>/dev/null | head -1)"
CLI="$(find "$LIBS_DIR/tools" "$LIBS_DIR/libs" -name 'org.jacoco.cli-*-nodeps.jar' 2>/dev/null | head -1)"
[ -n "$AGENT" ] && [ -n "$CLI" ] || fail "El paquete offline no trae el agente y la CLI de JaCoCo (anterior a 2026-10): regenera la rama ci/deps-cache (deps-cache.yml) o copia org.jacoco.agent-*-runtime.jar y org.jacoco.cli-*-nodeps.jar a $LIBS_DIR/tools"

REPORT_DIR="$API_DIR/target/site/jacoco"
EXEC_FILE="$API_DIR/target/jacoco.exec"
rm -rf "$REPORT_DIR" "$EXEC_FILE"
mkdir -p "$REPORT_DIR"

info "Suite de la API con el agente de JaCoCo ($(basename "$AGENT"))…"
JAVA_TOOL_OPTIONS="${JAVA_TOOL_OPTIONS:-} -javaagent:$AGENT=destfile=$EXEC_FILE,includes=com.serenity.*" \
  "$REPO_ROOT/scripts-agent-ai/api-test.sh" "$@"

[ -s "$EXEC_FILE" ] || fail "La suite no dejó datos de ejecución en $EXEC_FILE"

info "Informe en $REPORT_DIR…"
"$JDK_DIR/bin/java" -jar "$CLI" report "$EXEC_FILE" \
  --classfiles "$API_DIR/target/classes" \
  --sourcefiles "$API_DIR/src/main/java" \
  --xml "$REPORT_DIR/jacoco.xml" \
  --csv "$REPORT_DIR/jacoco.csv" \
  --html "$REPORT_DIR" \
  --name "Serenity Forum API" >/dev/null

min_lines="$(sed -n 's/.*<jacoco.min-lines>\([^<]*\)<\/jacoco.min-lines>.*/\1/p' "$API_DIR/pom.xml")"
min_branches="$(sed -n 's/.*<jacoco.min-branches>\([^<]*\)<\/jacoco.min-branches>.*/\1/p' "$API_DIR/pom.xml")"

cd "$REPO_ROOT"
"${PYTHON:-python3}" .github/scripts/cobertura.py --jacoco "$REPORT_DIR/jacoco.xml" \
  --titulo "Cobertura de la API (JaCoCo)" \
  --minimo-lineas "${min_lines:-0}" --minimo-ramas "${min_branches:-0}"
ok "COBERTURA API OK · informe HTML en $REPORT_DIR/index.html"
