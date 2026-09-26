#!/usr/bin/env bash
# Captura pantallas de la SPA con el Chromium preparado por
# bootstrap-browser.sh. Requiere la API (api-run.sh 8080) y la web
# (npm start en apps/web-angular) en marcha. Ver el formato del plan en la
# cabecera de ui-shots.mjs. Sale con 1 si alguna captura registró errores de
# consola o de página.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

DIR="${SERENITY_BROWSER_DIR:-$HOME/tools/ui-shots}"
[ -f "$DIR/node_modules/puppeteer-core/package.json" ] || fail "Falta el navegador: ejecuta scripts-agent-ai/bootstrap-browser.sh"
[ $# -ge 1 ] || fail "Uso: $0 plan.json"

PLAN="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
cp "$(dirname "$0")/ui-shots.mjs" "$DIR/ui-shots.mjs"
cd "$DIR"
# Las librerías van junto al binario, que el paquete deja en /tmp.
LD_LIBRARY_PATH="$DIR/lib:/tmp${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" exec node ui-shots.mjs "$PLAN"
