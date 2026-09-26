<#
.SYNOPSIS
    Arranca el servicio del módulo de auditoría técnica.

.DESCRIPTION
    Arranca el binario de `technical-audit-rs`, que escucha por defecto en
    127.0.0.1:8790 (bucle local a propósito) y guarda los incidentes y las
    métricas en una base SQLite propia, sin relación con la de la aplicación.

    La API de Java se conecta con SERENITY_AUDIT_ENDPOINT y
    SERENITY_AUDIT_INGEST_TOKEN; este script solo levanta el servicio.

.PARAMETER Puerto
    Puerto de escucha. Por defecto 8790.

.PARAMETER Token
    Token de ingesta. Si no se pasa, se usa SERENITY_AUDIT_INGEST_TOKEN del
    entorno. Es obligatorio: sin él el servicio no arranca, porque aceptaría
    escrituras de cualquiera.

.PARAMETER Bind
    Dirección de escucha. Por defecto 127.0.0.1, que es lo seguro. Cambiarlo a
    0.0.0.0 expone el servicio en la red.

.PARAMETER BaseDatos
    Ruta del fichero SQLite. Por defecto data\audit-rs.sqlite3 dentro del módulo.

.EXAMPLE
    scripts\audit-rs-serve.ps1 -Token 'un-token-largo-y-aleatorio'

.EXAMPLE
    $env:SERENITY_AUDIT_INGEST_TOKEN = 'un-token-largo-y-aleatorio'
    scripts\audit-rs-serve.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [int]$Puerto = 8790,
    [string]$Token,
    [string]$Bind = '127.0.0.1',
    [string]$BaseDatos
)

. "$PSScriptRoot\lib.ps1"

$cargo = Get-Cargo
if ($null -eq $cargo) {
    Stop-ConError 'Falta la toolchain de Rust. Instálala con rustup: https://rustup.rs/'
}

if ([string]::IsNullOrEmpty($Token)) { $Token = $env:SERENITY_AUDIT_INGEST_TOKEN }
if ([string]::IsNullOrWhiteSpace($Token)) {
    Stop-ConError 'Falta el token de ingesta. Pásalo con -Token o define SERENITY_AUDIT_INGEST_TOKEN. Es obligatorio: sin él el servicio aceptaría escrituras de cualquiera.'
}
if ($Token.Length -lt 32) {
    Write-Aviso "El token tiene $($Token.Length) caracteres; se recomiendan 32 o más."
}

$ocupado = Get-NetTCPConnection -LocalPort $Puerto -State Listen -ErrorAction SilentlyContinue |
           Select-Object -First 1
if ($null -ne $ocupado) {
    Stop-ConError "El puerto $Puerto ya está en uso. Usa otro: scripts\audit-rs-serve.ps1 -Puerto 8791"
}

$variables = @{
    SERENITY_AUDIT_BIND         = "${Bind}:$Puerto"
    SERENITY_AUDIT_INGEST_TOKEN = $Token
}
if (-not [string]::IsNullOrEmpty($BaseDatos)) { $variables['SERENITY_AUDIT_DB'] = $BaseDatos }

Write-Info "Arrancando audit-rs en ${Bind}:$Puerto (Ctrl+C para parar)…"
Invoke-ConEntorno -Variables $variables -Bloque {
    Invoke-Programa -Programa $cargo -Argumentos @('run', '--quiet', '--offline', '--release') -Directorio $script:SerenityAuditoria
}
exit 0
