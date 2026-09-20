<#
.SYNOPSIS
    Verifica que la versión del proyecto coincide en los cinco sitios.

.DESCRIPTION
    Equivalente del objetivo `version-check` del Makefile. Comprueba pom.xml,
    package.json, package-lock.json, el distintivo del README y el CHANGELOG.
    Si no cuadran, sale con código distinto de cero: esta comprobación está en
    `make check` y en la CI precisamente porque es fácil dejarla descuadrada.

.EXAMPLE
    scripts\version-check.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

$python = Get-Python
if ($null -eq $python) { Stop-ConError 'Falta Python. Instálalo desde https://www.python.org/downloads/ y añádelo al PATH.' }

Write-Info 'Comprobando la versión del proyecto…'
Invoke-ConEntorno -Variables @{
    PYTHONPATH = (Join-Path $script:SerenityHerramientas 'versioning\src')
} -Bloque {
    Invoke-Programa -Programa $python.Ruta -Argumentos @('-m', 'serenity_version', 'check')
}
exit 0
