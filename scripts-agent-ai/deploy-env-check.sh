#!/usr/bin/env bash
# Comprueba que cada variable documentada en deploy/.env.example llega de
# verdad al contenedor: si compose.yml (o su override de PostgreSQL) no la
# reenvía, rellenarla en deploy/.env no hace nada y la operadora cree haber
# activado algo (métricas, IA) que sigue apagado.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_EXAMPLE="$REPO_ROOT/deploy/.env.example"
COMPOSE_FILES=("$REPO_ROOT/deploy/compose.yml" "$REPO_ROOT/deploy/compose.postgres.yml")

documented="$(grep -oE '^[A-Z][A-Z0-9_]*=' "$ENV_EXAMPLE" | tr -d '=' | sort -u)"
forwarded="$(grep -ohE '\$\{[A-Z][A-Z0-9_]*' "${COMPOSE_FILES[@]}" | sed 's/^\${//' | sort -u)"

missing=()
while IFS= read -r name; do
  [ -n "$name" ] || continue
  if ! grep -qx "$name" <<<"$forwarded"; then
    missing+=("$name")
  fi
done <<<"$documented"

if [ "${#missing[@]}" -gt 0 ]; then
  echo "✘ Variables de deploy/.env.example que compose no reenvía al contenedor:" >&2
  printf '  · %s\n' "${missing[@]}" >&2
  exit 1
fi
echo "✔ deploy/.env.example y compose cuadran ($(wc -l <<<"$documented" | tr -d ' ') variables)."
