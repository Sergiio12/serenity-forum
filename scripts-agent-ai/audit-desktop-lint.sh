#!/usr/bin/env bash
# Pasa Checkstyle a la aplicación de escritorio con las mismas reglas que la API Java.
#
# Uso: scripts-agent-ai/audit-desktop-lint.sh
source "$(dirname "$0")/lib.sh"
set -euo pipefail

cd "$AUDIT_RS_DIR/desktop"
info "Checkstyle sobre technical-audit-rs/desktop/src…"

CP="$(bundle_tools_classpath)"
"$JDK_DIR/bin/java" -cp "$CP" com.puppycrawl.tools.checkstyle.Main \
  -c "$API_DIR/checkstyle/checkstyle.xml" src/main/java src/test/java

ok "CHECKSTYLE OK"
