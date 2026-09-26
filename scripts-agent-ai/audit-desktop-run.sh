#!/usr/bin/env bash
# Abre la aplicación de escritorio de la auditoría técnica (o vuelca capturas si no hay pantalla).
#
# Uso: scripts-agent-ai/audit-desktop-run.sh [--url http://equipo:8790] [--user operador]
#      scripts-agent-ai/audit-desktop-run.sh --screenshot capturas/ --user admin   (con SERENITY_AUDIT_PASSWORD)
source "$(dirname "$0")/lib.sh"
set -euo pipefail

cd "$AUDIT_RS_DIR/desktop"
if [ ! -f target/classes/com/serenity/audit/desktop/Main.class ] \
   || [ -n "$(find src/main -newer target/classes/com/serenity/audit/desktop/Main.class -print -quit 2>/dev/null)" ]; then
  "$REPO_ROOT/scripts-agent-ai/audit-desktop-build.sh"
fi

HEADLESS=""
case " $* " in
  *" --screenshot "*) HEADLESS="-Djava.awt.headless=true" ;;
esac
# shellcheck disable=SC2086
exec "$JDK_DIR/bin/java" $HEADLESS -cp target/classes com.serenity.audit.desktop.Main "$@"
