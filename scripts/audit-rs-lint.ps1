<#
.SYNOPSIS
    Pasa Clippy (-D warnings) y rustfmt al módulo de auditoría técnica.

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/audit-rs-lint.sh`. Es el
    equivalente de Checkstyle en la API: el estilo lo fija la herramienta y
    Clippy corre con `-D warnings`, así que ningún aviso pasa a la rama.

.EXAMPLE
    scripts\audit-rs-lint.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

$cargo = Get-Cargo
if ($null -eq $cargo) {
    Stop-ConError 'Falta la toolchain de Rust. Instálala con rustup: https://rustup.rs/'
}

# clippy y fmt son componentes de rustup, no vienen siempre. Comprobarlos aquí
# da un mensaje útil; sin esto, `cargo clippy` falla con "no such command".
foreach ($componente in @('clippy', 'fmt')) {
    $codigo = Invoke-Programa -Programa $cargo -Argumentos @($componente, '--version') -Directorio $script:SerenityAuditoria -Opcional
    if ($codigo -ne 0) {
        Stop-ConError "Falta el componente '$componente' de Rust. Instálalo con: rustup component add $componente"
    }
}

Write-Info 'Clippy sobre audit-rs (todo lo compilable, -D warnings)…'
Invoke-Programa -Programa $cargo -Argumentos @(
    'clippy', '--all-targets', '--', '-D', 'warnings'
) -Directorio $script:SerenityAuditoria
Write-Ok 'CLIPPY OK'

Write-Info 'rustfmt --check sobre audit-rs…'
Invoke-Programa -Programa $cargo -Argumentos @('fmt', '--all', '--', '--check') -Directorio $script:SerenityAuditoria
Write-Ok 'FMT OK'
exit 0
