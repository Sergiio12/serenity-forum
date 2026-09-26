<#
.SYNOPSIS
    Pasa Checkstyle a la aplicación de escritorio de la auditoría técnica.

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/audit-desktop-lint.sh`. El pom del
    módulo apunta al mismo `apps/api-java/checkstyle/checkstyle.xml` que la API:
    una sola configuración de estilo para todo el Java del repositorio.

.EXAMPLE
    scripts\audit-desktop-lint.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

$maven = Get-Maven
if ($null -eq $maven) {
    Stop-ConError 'Falta Maven. Instálalo desde https://maven.apache.org/download.cgi y añade su carpeta bin al PATH.'
}

$directorio = Join-Path $script:SerenityAuditoria 'desktop'
Write-Info 'Checkstyle sobre technical-audit-rs\desktop\src…'
Invoke-Programa -Programa $maven -Argumentos @(
    'checkstyle:check', '-B', '--no-transfer-progress'
) -Directorio $directorio
Write-Ok 'CHECKSTYLE OK'
exit 0
