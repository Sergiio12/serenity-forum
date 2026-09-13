#!/usr/bin/env bash
# Biblioteca compartida por los scripts de `scripts/`.
# No se ejecuta sola: los scripts la cargan con `source`.
#
# Ofrece lo mínimo que todos necesitan — la raíz del repositorio, la detección
# del toolchain (Maven o el bundle offline) y mensajes homogéneos — para que
# ningún script repita rutas absolutas ni lógica de detección.

# Las variables y funciones de aquí las usan los scripts que hacen `source` de
# este fichero, así que ShellCheck no puede ver su uso desde aquí.
# shellcheck disable=SC2034

# Raíz del repositorio, independiente del directorio desde el que se invoque.
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly REPO_ROOT

readonly API_DIR="$REPO_ROOT/apps/api-java"
readonly WEB_DIR="$REPO_ROOT/apps/web-angular"
readonly TOOLS_DIR="$REPO_ROOT/tools"

# Mensajes con el mismo formato en todas las herramientas.
info()  { printf '\033[0;36m▸\033[0m %s\n' "$*"; }
ok()    { printf '\033[0;32m✔\033[0m %s\n' "$*"; }
warn()  { printf '\033[0;33m!\033[0m %s\n' "$*" >&2; }
fail()  { printf '\033[0;31m✖\033[0m %s\n' "$*" >&2; exit 1; }

# JDK y dependencias del bundle offline (rama `ci/deps-cache`).
JDK_DIR="${SERENITY_JDK:-$HOME/tools/jdk21}"
LIBS_DIR="${SERENITY_LIBS:-$HOME/.m2/serenity}"

# ¿Hay Maven disponible? Si lo hay, los scripts lo usan; si no, el bundle.
have_maven() { command -v mvn >/dev/null 2>&1; }

# Comprueba que el bundle offline está restaurado antes de usarlo.
require_bundle() {
  [ -x "$JDK_DIR/bin/java" ] || fail "No hay JDK en $JDK_DIR. Ejecuta: scripts/bootstrap-deps.sh"
  [ -d "$LIBS_DIR/libs" ]    || fail "No hay dependencias en $LIBS_DIR. Ejecuta: scripts/bootstrap-deps.sh"
}

# Classpath del bundle offline (JARs de compilación y ejecución).
bundle_classpath() {
  require_bundle
  find "$LIBS_DIR/libs" -name '*.jar' | tr '\n' ':'
}

# Classpath de las herramientas del bundle (Checkstyle, consola JUnit…).
bundle_tools_classpath() {
  require_bundle
  find "$LIBS_DIR/tools" -name '*.jar' | tr '\n' ':'
}

# ─────────────────────────────────────────────────────────────────────────────
# Herramientas de desarrollo (Python y Zig)
#
# Las versiones están fijadas a propósito, como todo lo demás del proyecto: la
# misma comprobación de hoy debe dar el mismo resultado dentro de dos años.
# `scripts/bootstrap-tools.sh` prepara el entorno; aquí solo se usa.
# ─────────────────────────────────────────────────────────────────────────────
readonly TOOLS_VENV="${SERENITY_VENV:-$HOME/.venv-tools}"
readonly ZIG_VERSION="0.14.1"
readonly RUFF_VERSION="0.16.7"
readonly SHELLCHECK_VERSION="0.11.0.1"

# Intérprete de Python del entorno de herramientas.
tools_python() { printf '%s' "$TOOLS_VENV/bin/python"; }

tools_ready() { [ -x "$(tools_python)" ]; }

# Ejecuta `zig` desde el compilador que haya: la variable ZIG, el PATH o el
# paquete oficial de PyPI instalado en el entorno de herramientas.
zig() {
  if [ -n "${ZIG:-}" ]; then "$ZIG" "$@"; return; fi
  # `type -P` busca solo en el PATH: `command -v` encontraría esta misma función.
  if type -P zig >/dev/null 2>&1; then command zig "$@"; return; fi
  if tools_ready; then "$(tools_python)" -m ziglang "$@"; return; fi
  fail "No hay compilador de Zig ${ZIG_VERSION}: ejecuta scripts/bootstrap-tools.sh o define ZIG=/ruta/a/zig"
}

# Ejecuta la suite de pruebas de un paquete de Python de tools/.
python_unittest() {
  local package_dir="$1"
  info "Pruebas de $package_dir…"
  python3 -m unittest discover -s "$package_dir" -t "$package_dir"
}

# Pasa ShellCheck a todos los scripts del repositorio (si está disponible).
shellcheck_check() {
  local script="$TOOLS_VENV/bin/shellcheck"
  if ! tools_ready || [ ! -x "$script" ]; then
    warn "ShellCheck no está instalado en $TOOLS_VENV: se salta el lint de shell (scripts/bootstrap-tools.sh lo instala)"
    return 0
  fi
  info "ShellCheck sobre scripts/ y .github/scripts/…"
  # `-x` sigue los `source` de los scripts (lib.sh); `-S warning` deja fuera
  # los avisos de estilo menores, que aquí no se discuten.
  local files=()
  while IFS= read -r file; do files+=("$file"); done < <(
    find "$REPO_ROOT/scripts" "$REPO_ROOT/.github/scripts" "$TOOLS_DIR" \
      -name '*.sh' -type f 2>/dev/null | sort
  )
  [ "${#files[@]}" -gt 0 ] || { warn "No hay scripts de shell que revisar"; return 0; }
  "$script" -x -S warning "${files[@]}"
}

# Pasa Ruff a todas las herramientas de Python (si está disponible en el entorno).
ruff_check() {
  if tools_ready && [ -x "$TOOLS_VENV/bin/ruff" ]; then
    info "Ruff sobre tools/ y .github/scripts/…"
    "$TOOLS_VENV/bin/ruff" check "$TOOLS_DIR" "$REPO_ROOT/.github/scripts"
  else
    warn "Ruff no está instalado en $TOOLS_VENV: se salta el lint (scripts/bootstrap-tools.sh lo instala)"
  fi
}
