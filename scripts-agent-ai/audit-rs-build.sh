#!/usr/bin/env bash
# Compila el módulo externo de auditoría técnica (Rust).
#
# Sin dependencias que descargar: `--offline` no es un atajo, es la comprobación
# de que el módulo sigue sin necesitar crates.io. Si algún día alguien añade una
# dependencia, este build falla y la decisión se discute.
#
# Uso: scripts-agent-ai/audit-rs-build.sh [--release]
source "$(dirname "$0")/lib.sh"
set -euo pipefail

require_rust_or_skip
cd "$AUDIT_RS_DIR"

perfil="debug"
if [ "${1:-}" = "--release" ]; then
  perfil="release"
fi

info "Compilando audit-rs con Rust $RUST_VERSION ($perfil)…"
cargo_cmd build --offline --all-targets "$@"

binario="target/$perfil/audit-rs"
if [ -f "$binario" ]; then
  ok "BUILD OK: $binario ($(du -h "$binario" | cut -f1))"
else
  ok "BUILD OK"
fi
