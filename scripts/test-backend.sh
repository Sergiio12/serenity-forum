#!/usr/bin/env bash
# Runs the backend test suite with the JUnit console launcher against the offline bundle.
# Usage: scripts/test-backend.sh
set -euo pipefail
cd "$(dirname "$0")/../backend"

JDK_DIR="${SERENITY_JDK:-/home/user/tools/jdk21}"
LIBS_DIR="${SERENITY_LIBS:-/home/user/.m2/serenity}"
# The standalone console launcher is a build tool (not a test dependency):
# it must stay OUT of the test classpath so its bundled JUnit engine does
# not clash with the engine resolved by Spring Boot.
CP="$(find "$LIBS_DIR/libs" -name '*.jar' ! -name 'junit-platform-console-standalone-*' | tr '\n' ':')target/classes:target/test-classes"
CONSOLE_JAR="$(find "$LIBS_DIR/tools" "$LIBS_DIR/libs" -name 'junit-platform-console-standalone-*.jar' 2>/dev/null | head -1)"
if [ -z "$CONSOLE_JAR" ]; then
  echo "ERROR: no se encontró junit-platform-console-standalone en $LIBS_DIR (tools/ o libs/)." >&2
  echo "Ejecuta scripts/bootstrap-deps.sh o instala la tool manualmente." >&2
  exit 1
fi

if [ ! -f target/classes/com/serenity/forum/ForumApplication.class ] || [ -n "$(find src/main -newer target/classes/com/serenity/forum/ForumApplication.class -print -quit 2>/dev/null)" ]; then
  echo "Compiling main sources first..."
  ../scripts/build-backend.sh
fi

rm -rf target/test-classes
mkdir -p target/test-classes
find src/test/java -name '*.java' > target/test-sources.txt
"$JDK_DIR/bin/javac" -encoding UTF-8 --release 21 -parameters -cp "$CP" -d target/test-classes @target/test-sources.txt
cp -r src/test/resources/. target/test-classes/ 2>/dev/null || true

mkdir -p target/test-reports
"$JDK_DIR/bin/java" -jar "$CONSOLE_JAR" \
  execute --class-path "$CP" --scan-class-path target/test-classes --reports-dir target/test-reports
