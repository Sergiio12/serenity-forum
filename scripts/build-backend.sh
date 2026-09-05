#!/usr/bin/env bash
# Compiles the backend with the sandbox JDK (javac) and the offline dependency bundle.
# Usage: scripts/build-backend.sh
set -euo pipefail
cd "$(dirname "$0")/../backend"

JDK_DIR="${SERENITY_JDK:-/home/user/tools/jdk21}"
LIBS_DIR="${SERENITY_LIBS:-/home/user/.m2/serenity}"
CP="$(find "$LIBS_DIR/libs" -name '*.jar' | tr '\n' ':')"

rm -rf target/classes
mkdir -p target/classes
find src/main/java -name '*.java' > target/sources.txt
"$JDK_DIR/bin/javac" -encoding UTF-8 --release 21 -parameters -cp "$CP" -d target/classes @target/sources.txt
cp -r src/main/resources/. target/classes/
echo "BUILD OK: $(find target/classes -name '*.class' | wc -l) classes"
