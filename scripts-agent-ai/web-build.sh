#!/usr/bin/env bash
# Build de producción de la SPA, sin avisos.
#
# Es el mismo paso en local (`make web-build`, dentro de `make check`) y en la
# CI: un solo sitio para la regla «el build no emite warnings». El build de
# producción compila las plantillas con AOT y las comprueba con tipos estrictos,
# cosa que ni Jest (transpila sin comprobar tipos entre ficheros) ni
# `web-typecheck` (solo TypeScript, no plantillas) hacen; por eso es puerta.
#
# El patrón de avisos busca el marcador de Angular («[WARNING]», que es como
# salen los presupuestos) y las líneas que empiezan por «Warning:»; no casa con
# los avisos de npm («npm warn»), que no son del build.
#
# Uso: scripts-agent-ai/web-build.sh
source "$(dirname "$0")/lib.sh"
set -euo pipefail

cd "$REPO_ROOT/apps/web-angular"
log="$(mktemp)"
trap 'rm -f "$log"' EXIT

info "Build de producción de la SPA…"
set -o pipefail
npm run build 2>&1 | tee "$log"

if grep -qiE "\[warning\]|^[[:space:]]*warning[: ]" "$log"; then
  echo "✘ El build ha emitido warnings:" >&2
  grep -inE "\[warning\]|^[[:space:]]*warning[: ]" "$log" | sed -n '1,10p' >&2
  exit 1
fi
ok "BUILD WEB OK (sin avisos)"

# Las cifras del build (inicial bruto y transferido, trozos perezosos, tiempo)
# salen del mismo registro: una línea aquí, un JSON en dist/ para compararlo
# entre ejecuciones y, en la CI, un bloque en el resumen del flujo.
"${PYTHON:-python3}" "$REPO_ROOT/.github/scripts/metricas_web.py" --log "$log" \
  --json "$REPO_ROOT/apps/web-angular/dist/metricas-web.json"
