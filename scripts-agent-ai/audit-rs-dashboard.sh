#!/usr/bin/env bash
# Abre el cuadro de mando en vivo del módulo de auditoría técnica.
#
# A diferencia de audit-rs-demo.sh, esto no dibuja datos inventados: se conecta a
# un servicio en marcha, inicia sesión con credenciales de operador y consulta las
# mismas rutas que consultaría cualquier otro cliente. Por eso necesita el servicio
# arrancado (make audit-rs-serve) y credenciales.
#
# Es solo lectura y sin teclado: leer teclas exigiría modo crudo de terminal, y eso
# sin crates significa FFI unsafe contra libc, que en esta crate está confinado al
# módulo db. Se sale con Ctrl-C.
#
# Uso: scripts-agent-ai/audit-rs-dashboard.sh [--url URL] [--user USUARIO]
#        [--password CLAVE] [--interval SEGUNDOS] [--ansi]
#
# Las credenciales también se pueden dar por entorno, que es lo recomendable: un
# argumento queda en el historial del intérprete y en la lista de procesos.
#   SERENITY_AUDIT_URL · SERENITY_AUDIT_USER · SERENITY_AUDIT_PASSWORD
source "$(dirname "$0")/lib.sh"
set -euo pipefail

require_rust_or_skip
cd "$AUDIT_RS_DIR"

# El binario, no `cargo run`: el cuadro de mando es algo que se usa con el servicio
# ya en marcha y compilar en cada apertura solo añade espera.
cargo_cmd build --quiet --offline --release
exec "$AUDIT_RS_DIR/target/release/audit-rs" dashboard "$@"
