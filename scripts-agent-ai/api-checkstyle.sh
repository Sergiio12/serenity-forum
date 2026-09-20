#!/usr/bin/env bash
# Pasa Checkstyle (Sun checks) sobre las fuentes de la API usando el bundle offline.
#
# Uso: scripts-agent-ai/api-checkstyle.sh
source "$(dirname "$0")/lib.sh"
set -euo pipefail

cd "$API_DIR"
info "Checkstyle sobre apps/api-java/src…"

CP="$(bundle_tools_classpath)"
"$JDK_DIR/bin/java" -cp "$CP" com.puppycrawl.tools.checkstyle.Main \
  -c checkstyle/checkstyle.xml src/main/java src/test/java

ok "CHECKSTYLE OK"
