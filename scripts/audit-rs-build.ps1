<#
.SYNOPSIS
    Compila el módulo externo de auditoría técnica (Rust).

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/audit-rs-build.sh`.

    Dos diferencias deliberadas. El original instala la toolchain con
    `bootstrap-rust.sh`, que deriva la tripleta con `uname` y no funciona fuera
    de Linux y macOS; en Windows la toolchain se instala con rustup. Y el
    original pasa `--offline` porque las crates ya están descargadas en el
    entorno de la CI; aquí no, para que la primera compilación funcione sin
    pasos previos. En la práctica da igual: el Cargo.toml del módulo no declara
    dependencias externas.

.PARAMETER Release
    Compila en modo release.

.EXAMPLE
    scripts\audit-rs-build.ps1

.EXAMPLE
    scripts\audit-rs-build.ps1 -Release
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [switch]$Release
)

. "$PSScriptRoot\lib.ps1"

$cargo = Get-Cargo
if ($null -eq $cargo) {
    Stop-ConError 'Falta la toolchain de Rust. Instálala con rustup: https://rustup.rs/ (o `winget install Rustlang.Rustup`), y abre una consola nueva para que el PATH se refresque.'
}

$argumentos = @('build')
if ($Release) { $argumentos += '--release' }

Write-Info 'Compilando el módulo de auditoría técnica…'
Invoke-Programa -Programa $cargo -Argumentos $argumentos -Directorio $script:SerenityAuditoria

Write-Ok 'BUILD OK: audit-rs'
exit 0
