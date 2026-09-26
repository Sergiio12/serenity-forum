#!/usr/bin/env bash
# Ejecuta la suite del módulo externo de auditoría técnica (Rust).
#
# Son pruebas unitarias rápidas (base de datos en memoria, configuración,
# utilidades) más las de integración de `tests/` cuando las haya. No tocan la
# base de datos real del módulo ni necesitan la aplicación arrancada.
#
# Uso: scripts-agent-ai/audit-rs-test.sh [-- <argumentos extra para cargo test>]
source "$(dirname "$0")/lib.sh"
set -euo pipefail

require_rust_or_skip
cd "$AUDIT_RS_DIR"

info "Pruebas de audit-rs…"
# El perfil de pruebas va optimizado (Cargo.toml): las que hacen hashing o miles
# de inserciones tardan segundos en vez de minutos.
#
# `--all-targets` no es redundante. Un `cargo test` a secas compila los ejemplos
# pero NO ejecuta sus pruebas, y ahí vive la prueba de humo de la composición de
# la interfaz (`examples/demo.rs`): la única que detecta un panel que se sale de
# su borde o dos columnas que se solapan, porque las unitarias comprueban cada
# pieza por separado y ninguna ve el cuadro entero. Sin esta bandera esas pruebas
# existirían sin ejecutarse nunca, que es peor que no tenerlas.
cargo_cmd test --offline --all-targets "$@"

# `--all-targets` deja fuera las pruebas de documentación, que un `cargo test` a
# secas sí ejecuta. Se pasan aparte para no perder ninguna de las dos mitades.
cargo_cmd test --offline --doc

ok "TEST OK: audit-rs"
