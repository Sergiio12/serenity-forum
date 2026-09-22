#!/usr/bin/env bash
# Ejecuta las pruebas JUnit 5 de la aplicación de escritorio con la consola JUnit del bundle.
# Corren en modo headless: la prueba de renderizado pinta la interfaz sobre una imagen y deja las
# capturas en technical-audit-rs/desktop/target/screenshots.
#
# Uso: scripts-agent-ai/audit-desktop-test.sh [-- <argumentos extra para la consola JUnit>]
source "$(dirname "$0")/lib.sh"
set -euo pipefail

"$REPO_ROOT/scripts-agent-ai/audit-desktop-build.sh"
cd "$AUDIT_RS_DIR/desktop"
info "Compilando y ejecutando las pruebas de la aplicación de escritorio…"

# Solo JUnit Jupiter y sus dependencias: el resto del bundle (Spring, Hibernate…) no pinta aquí.
CP="$(find "$LIBS_DIR/libs" \( -name 'junit-jupiter-*.jar' -o -name 'junit-platform-*.jar' \
  -o -name 'opentest4j-*.jar' -o -name 'apiguardian-api-*.jar' \) ! -name 'junit-platform-console-standalone-*' \
  | tr '\n' ':')target/classes:target/test-classes"
CONSOLE_JAR="$(find "$LIBS_DIR/tools" "$LIBS_DIR/libs" -name 'junit-platform-console-standalone-*.jar' 2>/dev/null | head -1)"
[ -n "$CONSOLE_JAR" ] || fail "No se encontró junit-platform-console-standalone en $LIBS_DIR. Ejecuta scripts-agent-ai/bootstrap-deps.sh"

rm -rf target/test-classes target/screenshots
mkdir -p target/test-classes target/test-reports
find src/test/java -name '*.java' > target/test-sources.txt
"$JDK_DIR/bin/javac" -encoding UTF-8 --release 21 -Xlint:all -Werror \
  -cp "$CP" -d target/test-classes @target/test-sources.txt

"$JDK_DIR/bin/java" -Djava.awt.headless=true -jar "$CONSOLE_JAR" "$@" \
  execute --class-path "$CP" --scan-class-path target/test-classes \
  --reports-dir target/test-reports

ok "TESTS OK · capturas en technical-audit-rs/desktop/target/screenshots"
