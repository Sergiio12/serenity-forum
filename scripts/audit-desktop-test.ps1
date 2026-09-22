<#
.SYNOPSIS
    Ejecuta las pruebas de la aplicación de escritorio de la auditoría técnica.

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/audit-desktop-test.sh`. Usa
    `mvn test` con el pom del módulo; surefire arranca la JVM con
    `-Djava.awt.headless=true`, así que las pruebas de renderizado pintan la
    interfaz sobre una imagen y no necesitan escritorio. Las capturas quedan en
    technical-audit-rs\desktop\target\screenshots.

.PARAMETER Clase
    Ejecuta solo una clase (`-Dtest=...` de surefire, admite comodines).

.EXAMPLE
    scripts\audit-desktop-test.ps1

.EXAMPLE
    scripts\audit-desktop-test.ps1 -Clase AuditClientTest
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Clase
)

. "$PSScriptRoot\lib.ps1"

$maven = Get-Maven
if ($null -eq $maven) {
    Stop-ConError 'Falta Maven. Instálalo desde https://maven.apache.org/download.cgi y añade su carpeta bin al PATH.'
}

$directorio = Join-Path $script:SerenityAuditoria 'desktop'
$argumentos = @('test', '-B', '--no-transfer-progress', '-Dcheckstyle.skip=true')
if (-not [string]::IsNullOrEmpty($Clase)) {
    $argumentos += "-Dtest=$Clase"
}

Write-Info 'Pruebas de la aplicación de escritorio (sin pantalla)…'
Invoke-Programa -Programa $maven -Argumentos $argumentos -Directorio $directorio
Write-Ok 'TESTS OK - capturas en technical-audit-rs\desktop\target\screenshots'
exit 0
