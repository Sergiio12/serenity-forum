<#
.SYNOPSIS
    Muestra la versión actual del proyecto y en qué ficheros vive.

.EXAMPLE
    scripts\version-show.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

$python = Get-Python
if ($null -eq $python) { Stop-ConError 'Falta Python. Instálalo desde https://www.python.org/downloads/ y añádelo al PATH.' }

Invoke-ConEntorno -Variables @{
    PYTHONPATH = (Join-Path $script:SerenityHerramientas 'versioning\src')
} -Bloque {
    Invoke-Programa -Programa $python.Ruta -Argumentos @('-m', 'serenity_version', 'show')
}
exit 0
