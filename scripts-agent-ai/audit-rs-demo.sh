#!/usr/bin/env bash
# Dibuja el cuadro de mando de ejemplo del módulo de auditoría técnica.
#
# No necesita base de datos, puerto ni servicio arrancado: compone un lienzo con
# datos inventados (marcados como tales en la propia cabecera) y lo vuelca. Sirve
# para mirar la interfaz y, sobre todo, como prueba de humo de la composición: un
# panel que se sale de su borde o dos columnas que se solapan se ven aquí de un
# vistazo, y las pruebas unitarias solo cubren cada pieza por separado.
#
# Uso: scripts-agent-ai/audit-rs-demo.sh [--ansi]
#   sin argumentos   texto plano, legible en un volcado o en un fichero
#   --ansi           con color y atributos, para un terminal de verdad
source "$(dirname "$0")/lib.sh"
set -euo pipefail

require_rust_or_skip
cd "$AUDIT_RS_DIR"

cargo_cmd run --quiet --offline --example demo -- "$@"
