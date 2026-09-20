#!/usr/bin/env bash
# Prepara el entorno de desarrollo del módulo de auditoría técnica (Rust).
#
# Instala un toolchain completo de Rust fijado por versión en $HOME/tools/rust,
# sin tocar el sistema y sin necesitar privilegios de administrador:
#   · rustc   — el compilador.
#   · cargo   — el gestor de builds y de pruebas.
#   · rust-std— la biblioteca estándar del target (se ensambla en el sysroot).
#   · rustfmt — el formateador, para que el estilo no se discuta en las reviews.
#   · clippy  — el linter, con el mismo criterio que Checkstyle en la API.
#
# ¿De dónde salen los binarios? Del registro de npm, a través del scope
# `@rustbin`, que publica los componentes oficiales de rust-lang.org tal cual.
# Se eligió esa fuente porque es la única que funciona en entornos sin acceso a
# static.rust-lang.org ni a crates.io (redes corporativas, CI aisladas, sandboxes
# sin salida): npm ya es un requisito del proyecto por la SPA, así que no añade
# ninguna dependencia nueva. Si en tu máquina tienes rustup, este script no
# estorba: `cargo` del PATH tiene prioridad y no se instala nada.
#
# El módulo de auditoría no usa crates externas — solo la biblioteca estándar y
# libsqlite3 por FFI — así que no hace falta descargar ningún registro: el build
# es reproducible y funciona con la red cortada (CARGO_NET_OFFLINE=1).
#
# Es idempotente: repetirlo no hace daño.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

# Si ya hay un cargo en el PATH (rustup, paquete del sistema…), se usa ese y no
# se descarga nada: el script solo existe para quien no lo tenga.
if type -P cargo >/dev/null 2>&1 && type -P rustc >/dev/null 2>&1; then
  ok "Ya hay un toolchain de Rust en el PATH: $(rustc --version), $(cargo --version)"
  info "Si quieres el toolchain fijado por el proyecto, ejecuta: SERENITY_RUST_FORCE=1 $0"
  [ -n "${SERENITY_RUST_FORCE:-}" ] || exit 0
fi

# RUST_DIR y RUST_VERSION vienen de lib.sh, fijados y readonly.
RUST_TARGET="$(rust_target)"
NM="$RUST_DIR/node_modules"
RB="$NM/@rustbin"

# Nombres de paquete, sin versión: las versiones van en el package.json de abajo,
# que es donde npm las resuelve (cargo 1.88.0 se publica como 0.89.0, etc.).
PKG_RUSTC="@rustbin/rustc-$RUST_VERSION-$RUST_TARGET"
PKG_CARGO="@rustbin/cargo-$RUST_VERSION-$RUST_TARGET"
PKG_STD="@rustbin/rust-std-$RUST_VERSION-$RUST_TARGET"
PKG_FMT="@rustbin/rustfmt-$RUST_VERSION-$RUST_TARGET"
PKG_CLIPPY="@rustbin/clippy-$RUST_VERSION-$RUST_TARGET"

command -v npm >/dev/null 2>&1 || fail "Hace falta npm para descargar el toolchain (o instala Rust por tu cuenta y vuelve a ejecutar)"

mkdir -p "$RUST_DIR"

# package.json con las versiones clavadas: la instalación de hoy y la de dentro
# de dos años resuelven exactamente los mismos binarios.
cat > "$RUST_DIR/package.json" <<EOF
{
  "name": "serenity-rust-toolchain",
  "version": "$RUST_VERSION",
  "private": true,
  "description": "Toolchain de Rust fijado para el modulo de auditoria tecnica (no forma parte de la aplicacion).",
  "dependencies": {
    "$PKG_RUSTC": "$RUST_VERSION",
    "$PKG_CARGO": "$CARGO_PKG_VERSION",
    "$PKG_STD": "$RUST_VERSION",
    "$PKG_FMT": "$RUSTFMT_PKG_VERSION",
    "$PKG_CLIPPY": "$CLIPPY_PKG_VERSION"
  }
}
EOF

info "Descargando Rust $RUST_VERSION ($RUST_TARGET) en $RUST_DIR…"
if ! (cd "$RUST_DIR" && npm install --no-audit --no-fund --loglevel=error); then
  fail "No se pudo instalar el toolchain: revisa la conexión con el registro de npm"
fi

RUSTC_HOME="$RB/rustc-$RUST_VERSION-$RUST_TARGET/rustc"
STD_HOME="$RB/rust-std-$RUST_VERSION-$RUST_TARGET/rust-std-$RUST_TARGET"
CARGO_HOME_BIN="$RB/cargo-$RUST_VERSION-$RUST_TARGET/cargo"
FMT_HOME="$RB/rustfmt-$RUST_VERSION-$RUST_TARGET/rustfmt-preview"
CLIPPY_HOME="$RB/clippy-$RUST_VERSION-$RUST_TARGET/clippy-preview"

[ -x "$RUSTC_HOME/bin/rustc" ] || fail "El paquete de rustc no trae el binario esperado en $RUSTC_HOME/bin"
[ -d "$STD_HOME/lib/rustlib/$RUST_TARGET/lib" ] || fail "El paquete rust-std no trae las bibliotecas del target"

# Los componentes llegan por separado (igual que en los tarballs oficiales): el
# sysroot se ensambla enlazando la std dentro del árbol de rustc.
info "Ensamblando el sysroot…"
ln -sfn "$STD_HOME/lib/rustlib/$RUST_TARGET/lib" "$RUSTC_HOME/lib/rustlib/$RUST_TARGET/lib"

# Un solo directorio de binarios, para que el PATH sea trivial.
mkdir -p "$RUST_DIR/bin"
ln -sfn "$RUSTC_HOME/bin/rustc"     "$RUST_DIR/bin/rustc"
ln -sfn "$RUSTC_HOME/bin/rustdoc"   "$RUST_DIR/bin/rustdoc"
ln -sfn "$CARGO_HOME_BIN/bin/cargo" "$RUST_DIR/bin/cargo"
ln -sfn "$FMT_HOME/bin/rustfmt"     "$RUST_DIR/bin/rustfmt"
# `cargo fmt` busca el binario `cargo-fmt` en el PATH: sin él, cargo no lo encuentra.
ln -sfn "$FMT_HOME/bin/cargo-fmt"   "$RUST_DIR/bin/cargo-fmt"
ln -sfn "$CLIPPY_HOME/bin/cargo-clippy"  "$RUST_DIR/bin/cargo-clippy"
ln -sfn "$CLIPPY_HOME/bin/clippy-driver" "$RUST_DIR/bin/clippy-driver"

# rustc reparte sus bibliotecas dinámicas (librustc_driver, LLVM) fuera del
# directorio del binario: sin LD_LIBRARY_PATH ni rustfmt ni clippy arrancan.
cat > "$RUST_DIR/env.sh" <<EOF
# Entorno del toolchain de Rust del proyecto. Cargar con: source $RUST_DIR/env.sh
export PATH="$RUST_DIR/bin:\$PATH"
export LD_LIBRARY_PATH="$RUSTC_HOME/lib\${LD_LIBRARY_PATH:+:\$LD_LIBRARY_PATH}"
export CARGO_HOME="$NM/.cargo-home"
export RUSTUP_HOME="$RUST_DIR/.rustup"
# Sin registro de crates que consultar: el módulo no tiene dependencias externas.
export CARGO_NET_OFFLINE=1
EOF
mkdir -p "$NM/.cargo-home" "$RUST_DIR/.rustup"

# shellcheck disable=SC1091
source "$RUST_DIR/env.sh"

info "Comprobando el toolchain…"
rustc --version  | sed 's/^/  /'
cargo --version  | sed 's/^/  /'
rustfmt --version | sed 's/^/  /'
cargo clippy --version 2>/dev/null | sed 's/^/  /' || warn "clippy no responde: se podrá compilar, pero no lintar"

# Prueba de humo real: compilar y ejecutar, no solo imprimir versiones. Así se
# detecta un sysroot mal ensamblado, que es el único fallo posible aquí.
SMOKE="$(mktemp -d)"
trap 'rm -rf "$SMOKE"' EXIT
printf 'fn main() { assert_eq!(2 + 2, 4); println!("smoke ok"); }\n' > "$SMOKE/smoke.rs"
rustc "$SMOKE/smoke.rs" -o "$SMOKE/smoke" >/dev/null
[ "$("$SMOKE/smoke")" = "smoke ok" ] || fail "El compilador no produce binarios que funcionen"

ok "Rust $RUST_VERSION listo en $RUST_DIR"
info "Cárgalo en tu shell con: source $RUST_DIR/env.sh"
info "Compila el módulo con: make audit-rs-build  (pruebas: make audit-rs-test)"
