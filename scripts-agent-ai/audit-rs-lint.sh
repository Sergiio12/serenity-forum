#!/usr/bin/env bash
# Analiza el módulo externo de auditoría técnica (Rust): Clippy y rustfmt.
#
# Es el equivalente de Checkstyle en la API y de ESLint en la SPA, con el mismo
# criterio: el estilo lo fija la herramienta, no se negocia en las revisiones.
# Clippy corre con el grupo `pedantic` activado y `-D warnings`, así que ningún
# aviso pasa a la rama principal.
#
# Uso: scripts-agent-ai/audit-rs-lint.sh
source "$(dirname "$0")/lib.sh"
set -euo pipefail

require_rust_or_skip
cd "$AUDIT_RS_DIR"

info "Clippy sobre audit-rs (todo lo compilable, -D warnings)…"
cargo_cmd clippy --offline --all-targets -- -D warnings
ok "CLIPPY OK"

info "rustfmt --check sobre audit-rs…"
cargo_cmd fmt --all -- --check
ok "FMT OK"
