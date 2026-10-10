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
# Módulo externo de auditoría técnica (Rust). No vive en apps/ porque no es una
# aplicación del producto: otro proceso, otra base de datos, otra autenticación.
readonly AUDIT_RS_DIR="$REPO_ROOT/technical-audit-rs"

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
  [ -x "$JDK_DIR/bin/java" ] || fail "No hay JDK en $JDK_DIR. Ejecuta: scripts-agent-ai/bootstrap-deps.sh"
  [ -d "$LIBS_DIR/libs" ]    || fail "No hay dependencias en $LIBS_DIR. Ejecuta: scripts-agent-ai/bootstrap-deps.sh"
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
# `scripts-agent-ai/bootstrap-tools.sh` prepara el entorno; aquí solo se usa.
# ─────────────────────────────────────────────────────────────────────────────
readonly TOOLS_VENV="${SERENITY_VENV:-$HOME/.venv-tools}"
readonly ZIG_VERSION="0.14.1"
readonly RUFF_VERSION="0.16.7"
readonly SHELLCHECK_VERSION="0.11.0.1"
# PostgreSQL 16 empaquetado como rueda de PyPI (solo se usan sus binarios:
# initdb, pg_ctl, createdb). Es lo que permite que el smoke del motor de
# producción corra en local sin Docker ni un servidor instalado.
readonly PGSERVER_VERSION="0.1.4"

# ─────────────────────────────────────────────────────────────────────────────
# Toolchain de Rust (módulo externo de auditoría técnica)
#
# Mismo criterio que arriba: versiones clavadas. Los componentes de Rust se
# versionan por separado en su distribución oficial — cargo 1.88.0 se publica
# como 0.89.0, rustfmt como 1.8.0 y clippy como 0.1.88 — y aquí se respeta tal
# cual para que la instalación resuelva siempre los mismos binarios.
# `scripts-agent-ai/bootstrap-rust.sh` prepara el entorno; aquí solo se usa.
# ─────────────────────────────────────────────────────────────────────────────
readonly RUST_VERSION="1.88.0"
readonly CARGO_PKG_VERSION="0.89.0"
readonly RUSTFMT_PKG_VERSION="1.8.0"
readonly CLIPPY_PKG_VERSION="0.1.88"
readonly RUST_DIR="${SERENITY_RUST:-$HOME/tools/rust}"

# Tripleta del host, que es como Rust nombra sus binarios por plataforma.
rust_target() {
  local os arch
  case "$(uname -s)" in
    Linux)  os="unknown-linux-gnu" ;;
    Darwin) os="apple-darwin" ;;
    *) fail "Plataforma sin soporte para el toolchain de Rust: $(uname -s). Instala Rust por tu cuenta y ponlo en el PATH." ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64)   arch="x86_64" ;;
    aarch64|arm64)  arch="aarch64" ;;
    *) fail "Arquitectura sin soporte para el toolchain de Rust: $(uname -m)" ;;
  esac
  printf '%s-%s' "$arch" "$os"
}

# ¿Hay un toolchain de Rust usable? Vale el del PATH (rustup, paquete del
# sistema) o el que instala bootstrap-rust.sh.
rust_ready() {
  type -P cargo >/dev/null 2>&1 && return 0
  [ -x "$RUST_DIR/bin/cargo" ]
}

# Ejecuta `cargo` con el toolchain que haya: primero el del PATH, después el del
# proyecto (cargando su entorno, que es el que sabe dónde están las bibliotecas
# dinámicas de rustc).
cargo_cmd() {
  if type -P cargo >/dev/null 2>&1; then command cargo "$@"; return; fi
  if [ -f "$RUST_DIR/env.sh" ]; then
    # El entorno lo genera bootstrap-rust.sh con rutas absolutas: se puede cargar.
    # shellcheck disable=SC1091
    source "$RUST_DIR/env.sh"
    command cargo "$@"
    return
  fi
  fail "No hay toolchain de Rust $RUST_VERSION: ejecuta scripts-agent-ai/bootstrap-rust.sh"
}

# Igual que cargo_cmd, pero falla con un mensaje claro si no está instalado.
require_rust() {
  rust_ready || fail "No hay toolchain de Rust $RUST_VERSION: ejecuta scripts-agent-ai/bootstrap-rust.sh"
}

# Los objetivos `audit-rs-*` del módulo externo: si no hay toolchain se saltan con
# un aviso (quien trabaja en la aplicación no necesita compilar Rust), salvo que
# se pida estrictez con AUDIT_RS_STRICT, que es lo que hace la CI.
require_rust_or_skip() {
  if rust_ready; then return 0; fi
  warn "Sin toolchain de Rust $RUST_VERSION: se salta el módulo de auditoría técnica (instálalo con scripts-agent-ai/bootstrap-rust.sh)"
  if [ -n "${AUDIT_RS_STRICT:-}" ]; then
    fail "AUDIT_RS_STRICT está definida: el módulo de auditoría tiene que compilar y pasar sus pruebas"
  fi
  exit 0
}

# Intérprete de Python del entorno de herramientas.
tools_python() { printf '%s' "$TOOLS_VENV/bin/python"; }

tools_ready() { [ -x "$(tools_python)" ]; }

# artifactId de cada dependencia directa del pom (solo el bloque <dependencies>
# raíz, no los de los plugins). Misma lectura que tools/doctor.
pom_artifacts() {
  sed -n '/^  <dependencies>/,/^  <\/dependencies>/p' "$API_DIR/pom.xml" \
    | sed -n 's/.*<artifactId>[[:space:]]*\([^<[:space:]]*\)[[:space:]]*<\/artifactId>.*/\1/p' \
    | awk '!seen[$0]++'
}

# Dependencias del pom sin JAR en el bundle offline, una por línea (vacío = al día).
bundle_missing_artifacts() {
  local artifact
  while IFS= read -r artifact; do
    [ -n "$artifact" ] || continue
    compgen -G "$LIBS_DIR/libs/$artifact-[0-9]*.jar" >/dev/null || printf '%s\n' "$artifact"
  done < <(pom_artifacts)
}

# Exige que el bundle offline traiga el JAR de cada artefacto indicado. El bundle
# se regenera en la rama ci/deps-cache cuando cambia el pom (deps-cache.yml), pero
# bootstrap-deps.sh solo comprueba que la carpeta exista: un bundle anterior a
# una dependencia nueva compila igual y revienta en tiempo de ejecución.
require_bundle_jars() {
  local missing=()
  local artifact
  for artifact in "$@"; do
    compgen -G "$LIBS_DIR/libs/$artifact-[0-9]*.jar" >/dev/null || missing+=("$artifact")
  done
  [ "${#missing[@]}" -eq 0 ] && return 0
  fail "El bundle offline ($LIBS_DIR/libs) no trae: ${missing[*]}. Está desfasado respecto al pom: regenera la rama ci/deps-cache (deps-cache.yml, o 'mvn dependency:copy-dependencies' y copiar los JAR a $LIBS_DIR/libs)"
}

# Carpeta bin/ del PostgreSQL empaquetado en el entorno de herramientas, o
# vacío si no está instalado (bootstrap-tools.sh lo instala; es opcional).
postgres_bin_dir() {
  local candidate
  candidate="$(find "$TOOLS_VENV" -type d -path '*/pgserver/pginstall/bin' 2>/dev/null | head -1)"
  [ -n "$candidate" ] && [ -x "$candidate/pg_ctl" ] && printf '%s' "$candidate"
}

# Ejecuta `zig` desde el compilador que haya: la variable ZIG, el PATH o el
# paquete oficial de PyPI instalado en el entorno de herramientas.
zig() {
  if [ -n "${ZIG:-}" ]; then "$ZIG" "$@"; return; fi
  # `type -P` busca solo en el PATH: `command -v` encontraría esta misma función.
  if type -P zig >/dev/null 2>&1; then command zig "$@"; return; fi
  if tools_ready; then "$(tools_python)" -m ziglang "$@"; return; fi
  fail "No hay compilador de Zig ${ZIG_VERSION}: ejecuta scripts-agent-ai/bootstrap-tools.sh o define ZIG=/ruta/a/zig"
}

# Ejecuta la suite de pruebas de un paquete de Python de tools/.
python_unittest() {
  local package_dir="$1"
  info "Pruebas de $package_dir…"
  python3 -m unittest discover -s "$package_dir" -t "$package_dir"
}

# Un linter que falta no es un linter que pasa. En local se salta con un aviso
# (no todo el mundo tiene el entorno de herramientas); con TOOLS_STRICT=1 —lo
# que exporta la CI, igual que AUDIT_RS_STRICT— la ausencia hace fallar la
# puerta, para que nunca pueda quedar en verde sin haber mirado nada.
missing_linter() {
  local tool="$1"
  if [ "${TOOLS_STRICT:-0}" = "1" ]; then
    fail "$tool no está instalado en $TOOLS_VENV y TOOLS_STRICT=1: ejecuta scripts-agent-ai/bootstrap-tools.sh"
  fi
  warn "$tool no está instalado en $TOOLS_VENV: se salta este lint (scripts-agent-ai/bootstrap-tools.sh lo instala; con TOOLS_STRICT=1 fallaría)"
}

# Pasa ShellCheck a todos los scripts del repositorio (si está disponible).
shellcheck_check() {
  local script="$TOOLS_VENV/bin/shellcheck"
  if ! tools_ready || [ ! -x "$script" ]; then
    missing_linter "ShellCheck"
    return 0
  fi
  info "ShellCheck sobre scripts-agent-ai/, deploy/ y .github/scripts/…"
  # `-x` sigue los `source` de los scripts (lib.sh); `-S warning` deja fuera
  # los avisos de estilo menores, que aquí no se discuten.
  local files=()
  while IFS= read -r file; do files+=("$file"); done < <(
    find "$REPO_ROOT/scripts-agent-ai" "$REPO_ROOT/deploy" "$REPO_ROOT/.github/scripts" "$TOOLS_DIR" \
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
    missing_linter "Ruff"
  fi
}
