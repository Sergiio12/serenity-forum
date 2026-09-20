<#
.SYNOPSIS
    Ejecuta la suite de pruebas de la API de Java.

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/api-test.sh`.

    El de Linux arranca la consola de JUnit Platform a mano sobre el classpath
    del bundle offline. Aquí se usa `mvn test`, que es el camino estándar y el
    que ejecuta la CI: mismo surefire, mismos 293 tests.

.PARAMETER Clase
    Ejecuta solo una clase: `scripts\api-test.ps1 -Clase TechSignalEmitterTest`.
    Se traduce a `-Dtest=...` de surefire, que acepta comodines.

.PARAMETER ArgumentosMaven
    Argumentos extra que se pasan tal cual a Maven, para no tener que reimplementar
    aquí cada opción de surefire.

.EXAMPLE
    scripts\api-test.ps1

.EXAMPLE
    scripts\api-test.ps1 -Clase 'TechSignal*'

.EXAMPLE
    scripts\api-test.ps1 -ArgumentosMaven '-Dsurefire.failIfNoSpecifiedTests=false'
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Clase,
    [Parameter(ValueFromRemainingArguments = $true)][string[]]$ArgumentosMaven
)

. "$PSScriptRoot\lib.ps1"

Write-Info 'Ejecutando la suite de la API…'

$maven = Get-Maven
if ($null -eq $maven) {
    Stop-ConError 'Falta Maven. Instálalo desde https://maven.apache.org/download.cgi y añade su carpeta bin al PATH.'
}

$argumentos = @('test', '-B', '--no-transfer-progress')
if (-not [string]::IsNullOrEmpty($Clase)) {
    # Comillas explícitas: PowerShell 5.1 no cita por su cuenta los argumentos
    # con comodines al pasarlos a un programa externo, y `*` sin citar lo expande
    # el propio shell en algunos casos.
    $argumentos += "-Dtest=$Clase"
    Write-Info "Filtro de clases: $Clase"
}
if ($ArgumentosMaven) { $argumentos += $ArgumentosMaven }

Invoke-Programa -Programa $maven -Argumentos $argumentos -Directorio $script:SerenityApi

Write-Ok 'TESTS OK: API'
exit 0
