#!/usr/bin/env bash
# Ejecuta la suite del módulo externo de auditoría técnica (Rust).
#
# Son pruebas unitarias rápidas (base de datos en memoria, configuración,
# utilidades) más las de integración de `tests/` cuando las haya. No tocan la
# base de datos real del módulo ni necesitan la aplicación arrancada.
#
# Uso: scripts/audit-rs-test.sh [-- <argumentos extra para cargo test>]
source "$(dirname "$0")/lib.sh"
set -euo pipefail

require_rust_or_skip
cd "$AUDIT_RS_DIR"

info "Pruebas de audit-rs…"
# El perfil de pruebas va optimizado (Cargo.toml): las que hacen hashing o miles
# de inserciones tardan segundos en vez de minutos.
cargo_cmd test --offline "$@"

ok "TEST OK: audit-rs"
