<#
.SYNOPSIS
    Ejecuta la suite del módulo de auditoría técnica (Rust).

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/audit-rs-test.sh`.

    Se conservan las dos pasadas del original y el motivo importa:

    - `--all-targets` porque un `cargo test` a secas COMPILA los ejemplos pero no
      ejecuta sus pruebas, y ahí vive la prueba de humo de la composición de la
      interfaz (`examples/demo.rs`), la única que ve el cuadro entero.
    - `--doc` aparte porque `--all-targets` deja fuera las pruebas de
      documentación, que un `cargo test` normal sí ejecutaría.

    Sin las dos, una mitad de la suite existiría sin ejecutarse nunca.

.PARAMETER ArgumentosCargo
    Argumentos extra para `cargo test` (por ejemplo un filtro de nombre).

.EXAMPLE
    scripts\audit-rs-test.ps1

.EXAMPLE
    scripts\audit-rs-test.ps1 -ArgumentosCargo 'ui::'
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(ValueFromRemainingArguments = $true)][string[]]$ArgumentosCargo
)

. "$PSScriptRoot\lib.ps1"

$cargo = Get-Cargo
if ($null -eq $cargo) {
    Stop-ConError 'Falta la toolchain de Rust. Instálala con rustup: https://rustup.rs/'
}

Write-Info 'Pruebas de audit-rs (todos los objetivos)…'
$argumentos = @('test', '--all-targets')
if ($ArgumentosCargo) { $argumentos += $ArgumentosCargo }
Invoke-Programa -Programa $cargo -Argumentos $argumentos -Directorio $script:SerenityAuditoria

Write-Info 'Pruebas de documentación de audit-rs…'
Invoke-Programa -Programa $cargo -Argumentos @('test', '--doc') -Directorio $script:SerenityAuditoria

Write-Ok 'TEST OK: audit-rs'
exit 0
