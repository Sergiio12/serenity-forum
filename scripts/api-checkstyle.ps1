<#
.SYNOPSIS
    Comprueba el estilo del código Java con Checkstyle.

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/api-checkstyle.sh`.

    El de Linux invoca el JAR de Checkstyle directamente contra el bundle
    offline. Aquí se usa el plugin que ya declara el pom (maven-checkstyle-plugin
    3.6.0), de modo que la configuración es una sola: `checkstyle/checkstyle.xml`,
    `includeTestSourceDirectory=true` y `failOnViolation=true` se leen del pom,
    no se repiten aquí y no pueden divergir.

    Ojo con un detalle: el pom liga la ejecución `check-style` a la fase
    `validate`, así que `mvn package` también la dispara. `api-build.ps1` la
    salta a propósito para mantener la separación del Makefile; este script es
    el que la pasa de forma aislada.

.EXAMPLE
    scripts\api-checkstyle.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

Write-Info 'Comprobando el estilo del código Java…'

$maven = Get-Maven
if ($null -eq $maven) {
    Stop-ConError 'Falta Maven. Instálalo desde https://maven.apache.org/download.cgi y añade su carpeta bin al PATH.'
}

# checkstyle:check (objetivo directo) hereda el <configuration> del plugin, que
# está a nivel de plugin y no dentro de <executions>; por eso no hace falta
# repetir aquí ni el configLocation ni failOnViolation.
Invoke-Programa -Programa $maven -Argumentos @(
    'checkstyle:check', '-B', '--no-transfer-progress'
) -Directorio $script:SerenityApi

Write-Ok 'CHECKSTYLE OK'
exit 0
