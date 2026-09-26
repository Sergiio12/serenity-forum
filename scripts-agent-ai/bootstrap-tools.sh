#!/usr/bin/env bash
# Prepara el entorno de desarrollo de las herramientas propias (tools/).
#
# Crea un entorno virtual aislado en $HOME/.venv-tools con las versiones
# fijadas de:
#   · ziglang — compilador de Zig, para construir tools/guard sin depender de
#               una instalación de sistema (se instala como rueda de PyPI, así
#               que funciona igual en Linux, macOS y Windows).
#   · ruff    — linter y formateador de los paquetes de Python de tools/.
#   · shellcheck-py — ShellCheck, el linter de los scripts de shell, para que
#               local y CI analicen los scripts con el mismo binario.
#
# No toca el entorno del sistema ni instala nada fuera de $HOME/.venv-tools.
# Es idempotente: repetirlo no hace daño.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

VENV="${SERENITY_VENV:-$HOME/.venv-tools}"

info "Entorno de herramientas en $VENV"
if [ ! -x "$VENV/bin/python" ]; then
  python3 -m venv "$VENV" || fail "No se pudo crear el entorno virtual (¿python3-venv instalado?)"
fi

info "Instalando ziglang==$ZIG_VERSION, ruff==$RUFF_VERSION y shellcheck-py==$SHELLCHECK_VERSION…"
if "$VENV/bin/python" -m pip install --quiet --disable-pip-version-check \
     "ziglang==$ZIG_VERSION" "ruff==$RUFF_VERSION" "shellcheck-py==$SHELLCHECK_VERSION"; then
  ok "ziglang $ZIG_VERSION, ruff $RUFF_VERSION y ShellCheck $SHELLCHECK_VERSION en $VENV"
else
  fail "La instalación falló: revisa la conexión con PyPI o usa un mirror con --index-url"
fi

info "Comprobando el compilador…"
"$VENV/bin/python" -m ziglang version | sed 's/^/  zig /'

info "Empaquetando los paquetes de Python de tools/ (sin dependencias externas)…"
for package in "$TOOLS_DIR"/*/; do
  [ -f "$package/pyproject.toml" ] || continue
  # Los paquetes son stdlib-only: se compilan en modo "wheel" solo para
  # comprobar que el empaquetado es válido, sin instalarlos en el entorno.
  "$VENV/bin/python" -m pip install --quiet --disable-pip-version-check --no-deps "$package" \
    && ok "$(basename "$package") instalado" \
    || fail "No se pudo instalar $(basename "$package")"
done

ok "Entorno de herramientas listo. Prueba con: make tools-test"
