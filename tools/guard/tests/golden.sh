#!/usr/bin/env bash
# Prueba de oro del auditor: compila, lo ejecuta contra el repositorio de
# ejemplo (`fixtures/sample`, con defectos a propósito) y exige que la salida
# sea exactamente la guardada en `tests/expected/`.
#
# Así, un cambio de comportamiento —una regla que deja de disparar, un informe
# que cambia de forma— se ve en el diff de la prueba y no en producción.
#
# Uso: tools/guard/tests/golden.sh
#   SKIP_BUILD=1   usa el binario ya compilado en tools/guard/zig-out/bin/guard
set -euo pipefail

GUARD_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$GUARD_DIR/../.." && pwd)"
# shellcheck source=../../../scripts-agent-ai/lib.sh
source "$REPO_ROOT/scripts-agent-ai/lib.sh"

EXPECTED="$GUARD_DIR/tests/expected"
BIN="$GUARD_DIR/zig-out/bin/guard"

info "Compilando el auditor (Zig)…"
if [ "${SKIP_BUILD:-0}" != "1" ]; then
  (cd "$GUARD_DIR" && zig build)
fi

[ -x "$BIN" ] || fail "No hay binario en $BIN (¿falló la compilación?)"

info "Comprobando la salida de texto contra el resultado esperado…"
set +e
"$BIN" --root "$GUARD_DIR/fixtures/sample" > /tmp/guard-golden-text.txt 2>&1
status=$?
set -e
[ "$status" -eq 1 ] || fail "El auditor debía salir con 1 (hay errores) y salió con $status"
diff -u "$EXPECTED/sample-text.txt" /tmp/guard-golden-text.txt \
  || fail "La salida de texto ha cambiado (revisa el diff de arriba)"

info "Comprobando la salida JSON…"
set +e
"$BIN" --root "$GUARD_DIR/fixtures/sample" --format json > /tmp/guard-golden.json
set -e
diff -u "$EXPECTED/sample-json.txt" /tmp/guard-golden.json \
  || fail "La salida JSON ha cambiado (revisa el diff de arriba)"
python3 -c 'import json; json.load(open("/tmp/guard-golden.json"))' \
  || fail "La salida JSON no es JSON válido"

info "Comprobando que el modo estricto también falla con avisos…"
set +e
"$BIN" --root "$GUARD_DIR/fixtures/sample" --strict --rule oversized-file > /dev/null 2>&1
strict_status=$?
"$BIN" --root "$GUARD_DIR/fixtures/sample" --rule oversized-file > /dev/null 2>&1
lax_status=$?
set -e
[ "$lax_status" -eq 0 ] || fail "Sin --strict, un aviso no debe hacer fallar (salió con $lax_status)"
[ "$strict_status" -eq 1 ] || fail "Con --strict, un aviso debe hacer fallar (salió con $strict_status)"

info "Comprobando que un árbol limpio sale en verde…"
clean="$(mktemp -d)"
trap 'rm -rf "$clean"' EXIT
printf 'package demo;\n\npublic class Limpio {\n}\n' > "$clean/Limpio.java"
cat > "$clean/.guard" <<'POLICY'
budget.todo-budget = 0
max-file-lines = 100
POLICY
"$BIN" --root "$clean" --quiet | grep -q "sin hallazgos" \
  || fail "Un árbol limpio debe informar de que no hay hallazgos"

info "Comprobando el catálogo de reglas…"
"$BIN" --list-rules | grep -q "destructive-migration" || fail "Falta el catálogo de reglas"

info "Comprobando que el repositorio real está limpio…"
set +e
"$BIN" --root "$REPO_ROOT" --quiet > /dev/null 2>&1
repo_status=$?
set -e
[ "$repo_status" -eq 0 ] || fail "El repositorio tiene hallazgos: ejecuta el auditor para verlos"

ok "GOLDEN OK — el auditor se comporta como está documentado"
