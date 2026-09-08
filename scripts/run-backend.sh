#!/usr/bin/env bash
# Starts the backend API against the offline dependency bundle.
# Usage: scripts/run-backend.sh [port]
set -euo pipefail
cd "$(dirname "$0")/../backend"

JDK_DIR="${SERENITY_JDK:-/home/user/tools/jdk21}"
LIBS_DIR="${SERENITY_LIBS:-/home/user/.m2/serenity}"
PORT="${1:-8080}"
CP="$(find "$LIBS_DIR/libs" -name '*.jar' | tr '\n' ':')target/classes"

mkdir -p data
exec "$JDK_DIR/bin/java" -cp "$CP" \
  -Dserver.port="$PORT" \
  -Dspring.datasource.url="jdbc:h2:file:./data/serenity;MODE=LEGACY;AUTO_SERVER=FALSE" \
  com.serenity.forum.ForumApplication
