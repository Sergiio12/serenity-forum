<#
.SYNOPSIS
    Calcula la versión siguiente.

.DESCRIPTION
    Equivalente del objetivo `version-next` del Makefile. Solo calcula; no
    modifica ningún fichero.

.PARAMETER Salto
    major, minor o patch. Por defecto patch, igual que el Makefile.

.EXAMPLE
    scripts\version-next.ps1 -Salto minor
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('major', 'minor', 'patch')]
    [string]$Salto = 'patch'
)

. "$PSScriptRoot\lib.ps1"

$python = Get-Python
if ($null -eq $python) { Stop-ConError 'Falta Python. Instálalo desde https://www.python.org/downloads/ y añádelo al PATH.' }

Invoke-ConEntorno -Variables @{
    PYTHONPATH = (Join-Path $script:SerenityHerramientas 'versioning\src')
} -Bloque {
    Invoke-Programa -Programa $python.Ruta -Argumentos @('-m', 'serenity_version', 'next', $Salto)
}
exit 0
