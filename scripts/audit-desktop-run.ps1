<#
.SYNOPSIS
    Abre la aplicación de escritorio de la auditoría técnica.

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/audit-desktop-run.sh`. Si no hay
    JAR compilado lo construye primero. La aplicación abre un diálogo de entrada
    con la dirección del servicio y el operador propuestos.

.PARAMETER Url
    Dirección del servicio audit-rs. Por defecto http://127.0.0.1:8790.

.PARAMETER Usuario
    Operador que se propone en el diálogo.

.PARAMETER Capturas
    En vez de abrir ventana, entra con la contraseña de la variable de entorno
    SERENITY_AUDIT_PASSWORD y vuelca capturas PNG en este directorio.

.EXAMPLE
    scripts\audit-desktop-run.ps1

.EXAMPLE
    scripts\audit-desktop-run.ps1 -Url http://servidor:8790 -Usuario admin

.EXAMPLE
    $env:SERENITY_AUDIT_PASSWORD = '...'; scripts\audit-desktop-run.ps1 -Usuario admin -Capturas capturas
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Url = 'http://127.0.0.1:8790',
    [string]$Usuario,
    [string]$Capturas
)

. "$PSScriptRoot\lib.ps1"

$directorio = Join-Path $script:SerenityAuditoria 'desktop'
$jar = Join-Path (Join-Path $directorio 'target') 'audit-desktop-0.1.0.jar'
if (-not (Test-Path -LiteralPath $jar)) {
    & (Join-Path $PSScriptRoot 'audit-desktop-build.ps1')
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$argumentos = @()
if (-not [string]::IsNullOrEmpty($Capturas)) {
    $argumentos += '-Djava.awt.headless=true'
}
$argumentos += @('-jar', $jar, '--url', $Url)
if (-not [string]::IsNullOrEmpty($Usuario)) { $argumentos += @('--user', $Usuario) }
if (-not [string]::IsNullOrEmpty($Capturas)) { $argumentos += @('--screenshot', $Capturas) }

Write-Info "Aplicación de escritorio contra $Url…"
Invoke-Programa -Programa 'java' -Argumentos $argumentos
exit 0
