#!/usr/bin/env bash
# Prepara un Chromium sin cabeza para la verificación visual de la interfaz
# (CONTRIBUTING §Flujo de trabajo, punto 3) en entornos sin navegador ni
# permisos de sistema: sandboxes, contenedores mínimos, CI sin imagen gráfica.
#
# Se apoya en dos paquetes de npm, fuera del proyecto y de su package.json:
#   · @sparticuz/chromium — trae el binario de Chromium y sus librerías
#                           (NSS, expat) dentro del propio tarball, así que
#                           no descarga nada de CDN externos.
#   · puppeteer-core      — el control del navegador, sin binario propio.
#
# Todo queda en $HOME/tools/ui-shots (o $SERENITY_BROWSER_DIR); no toca el
# sistema ni las dependencias de la aplicación. Es idempotente.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

DIR="${SERENITY_BROWSER_DIR:-$HOME/tools/ui-shots}"
CHROMIUM_PKG_VERSION="${CHROMIUM_PKG_VERSION:-153.0.0}"
PUPPETEER_VERSION="${PUPPETEER_VERSION:-25.12.0}"

command -v node >/dev/null || fail "Falta node (≥ 20) en el PATH."
command -v npm >/dev/null || fail "Falta npm en el PATH."

info "Navegador de verificación en $DIR"
mkdir -p "$DIR"
if [ ! -f "$DIR/package.json" ]; then
  (cd "$DIR" && npm init -y >/dev/null)
fi
(cd "$DIR" && npm install --no-audit --no-fund --silent \
  "@sparticuz/chromium@$CHROMIUM_PKG_VERSION" "puppeteer-core@$PUPPETEER_VERSION") \
  || fail "No se pudieron instalar los paquetes del navegador."

# El paquete solo desenpaqueta sus librerías en Amazon Linux; en cualquier
# otra distribución las extraemos nosotros para que el binario las encuentre.
LIBS="$DIR/lib"
if [ ! -f "$LIBS/libnss3.so" ]; then
  info "Extrayendo las librerías del navegador…"
  mkdir -p "$LIBS"
  node -e '
    const zlib = require("zlib"), fs = require("fs");
    const src = process.argv[1], dst = process.argv[2];
    fs.writeFileSync(dst, zlib.brotliDecompressSync(fs.readFileSync(src)));
  ' "$DIR/node_modules/@sparticuz/chromium/bin/al2023.tar.br" "$DIR/al2023.tar"
  tar -xf "$DIR/al2023.tar" -C "$DIR"
  rm -f "$DIR/al2023.tar"
fi

cp "$(dirname "$0")/ui-shots.mjs" "$DIR/ui-shots.mjs"
ok "Listo. Uso: scripts-agent-ai/ui-shots.sh plan.json  (ver cabecera de ui-shots.mjs)"
