<#
.SYNOPSIS
    Abre el cuadro de mando en vivo del módulo de auditoría técnica.

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/audit-rs-dashboard.sh`. No dibuja
    datos inventados: se conecta a un servicio en marcha, inicia sesión con
    credenciales de operador y consulta las mismas rutas que cualquier otro
    cliente. Necesita el servicio arrancado (`scripts\audit-rs-serve.ps1`).

    Es solo lectura y sin teclado; se cierra con Ctrl+C.

.PARAMETER Url
    Dirección del servicio. Por defecto `http://127.0.0.1:8790`, o el valor de
    `SERENITY_AUDIT_URL` si está definida.

.PARAMETER Usuario
    Operador con el que iniciar sesión. Por defecto `admin`, o `SERENITY_AUDIT_USER`.

.PARAMETER Password
    Su contraseña. Si se omite se lee de `SERENITY_AUDIT_PASSWORD`, que es lo
    recomendable: un argumento queda en el historial de PowerShell y en la lista
    de procesos.

.PARAMETER Intervalo
    Segundos entre refrescos. Por defecto 5.

.PARAMETER Ansi
    Salida con color. En la consola clásica de Windows los códigos ANSI solo se
    interpretan desde Windows 10 1511; en Windows Terminal y PowerShell 7
    funcionan siempre.

.EXAMPLE
    scripts\audit-rs-dashboard.ps1 -Password (Read-Host -AsSecureString | ...)

.EXAMPLE
    $env:SERENITY_AUDIT_PASSWORD = '...' ; scripts\audit-rs-dashboard.ps1 -Ansi
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Url,
    [string]$Usuario,
    [string]$Password,
    [int]$Intervalo = 5,
    [switch]$Ansi
)

. "$PSScriptRoot\lib.ps1"

$cargo = Get-Cargo
if ($null -eq $cargo) {
    Stop-ConError 'Falta la toolchain de Rust. Instálala con rustup: https://rustup.rs/'
}

# El binario y no `cargo run`: el cuadro de mando se usa con el servicio ya en
# marcha, y compilar en cada apertura solo añade espera.
Invoke-Programa -Programa $cargo -Argumentos @('build', '--quiet', '--release') -Directorio $script:SerenityAuditoria

$binario = Join-Path $script:SerenityAuditoria 'target\release\audit-rs.exe'
if (-not (Test-Path -LiteralPath $binario)) {
    Stop-ConError "No se encontró el binario compilado en $binario"
}

$argumentos = @('dashboard', '--interval', [string]$Intervalo)
if ($Url) { $argumentos += @('--url', $Url) }
if ($Usuario) { $argumentos += @('--user', $Usuario) }
if ($Password) { $argumentos += @('--password', $Password) }
if ($Ansi) { $argumentos += '--ansi' }

Invoke-Programa -Programa $binario -Argumentos $argumentos -Directorio $script:SerenityAuditoria
exit 0
