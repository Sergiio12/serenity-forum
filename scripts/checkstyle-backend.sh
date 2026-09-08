#!/usr/bin/env bash
# Runs checkstyle over the backend sources using the offline tool bundle.
# Usage: scripts/checkstyle-backend.sh
set -euo pipefail
cd "$(dirname "$0")/../backend"

JDK_DIR="${SERENITY_JDK:-/home/user/tools/jdk21}"
LIBS_DIR="${SERENITY_LIBS:-/home/user/.m2/serenity}"
CP="$(find "$LIBS_DIR/tools" -name '*.jar' | tr '\n' ':')"

"$JDK_DIR/bin/java" -cp "$CP" com.puppycrawl.tools.checkstyle.Main \
  -c checkstyle/checkstyle.xml src/main/java src/test/java
echo "CHECKSTYLE OK"
