#!/usr/bin/env bash
# Decide qué merece la pena verificar según lo que ha cambiado un push.
#
# No todo cambio necesita todo: un retoque del README no rompe la SPA, y
# levantar dos servidores y un navegador para descubrirlo cuesta algo más de dos
# minutos. Este script mira qué ficheros cambian y publica dos decisiones:
#
#   e2e=true      el cambio puede afectar a lo que se ve en el navegador, así
#                 que la suite E2E se ejecuta (apps/, la propia suite o el flujo)
#   codigo=true   el cambio toca la aplicación (apps/), así que la versión
#                 tiene que ir por delante de la última etiqueta publicada
#
# Ante la duda se verifica todo: si no se puede calcular la diferencia (rama
# nueva, historial ausente), salen los dos en true. Un falso positivo cuesta
# minutos de runner; un falso negativo cuesta un fallo en producción.
#
# Uso: .github/scripts/cambios.sh
#   Entradas por entorno: BASE_SHA (opcional), HEAD_SHA (por defecto HEAD)
#   Salidas: GITHUB_OUTPUT (o la salida estándar, si no hay flujo)
set -euo pipefail

base="${BASE_SHA:-}"
head="${HEAD_SHA:-HEAD}"
sin_base=false

# La lista de ficheros se deja en un fichero temporal en lugar de en una
# variable: recorrerla con `grep` varias veces y paginarla con `sed` es más
# claro que encadenar heredocs, y en un PR grande la lista puede ser larga.
cambiados="$(mktemp)"
anotados="$(mktemp)"
trap 'rm -f "$cambiados" "$anotados"' EXIT

if [ -z "$base" ] || [[ "$base" =~ ^0+$ ]] || ! git rev-parse --verify --quiet "${base}^{commit}" > /dev/null; then
  sin_base=true
  e2e=true
  codigo=true
else
  git diff --name-only "$base" "$head" > "$cambiados"
  # La suite E2E recorre la interfaz y la API: cualquier cosa bajo apps/ puede
  # cambiarla, y también la propia suite y el flujo que la ejecuta.
  if grep -qE '^(apps/|scripts/e2e/|\.github/workflows/ci\.yml)' "$cambiados"; then
    e2e=true
  else
    e2e=false
  fi
  # La versión describe la aplicación; las herramientas tienen la suya.
  if grep -qE '^apps/' "$cambiados"; then
    codigo=true
  else
    codigo=false
  fi
fi

if [ "$sin_base" = true ]; then
  echo "No hay commit base con el que comparar: se verifica todo (E2E incluida)."
  echo "::notice::Sin base de comparación: se ejecuta la verificación completa."
else
  total=$(grep -c . "$cambiados" || true)
  printf 'Ficheros cambiados: %s\n' "$total"
  # Se anotan los primeros con `sed` (que lee hasta el final del fichero) y no
  # con `head`: con `-o pipefail`, un `head` que corta la tubería mata al que
  # escribe con SIGPIPE y deja el paso en rojo sin haber decidido nada.
  sed -n -e 's/^/  · /' -e '1,20p' "$cambiados" > "$anotados"
  cat "$anotados"
  if [ "$total" -gt 20 ]; then
    echo "  … y $((total - 20)) más"
  fi
fi
printf 'Decisión: e2e=%s codigo=%s\n' "$e2e" "$codigo"

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  {
    echo "e2e=$e2e"
    echo "codigo=$codigo"
  } >> "$GITHUB_OUTPUT"
else
  echo "e2e=$e2e"
  echo "codigo=$codigo"
fi
