<#
.SYNOPSIS
    Ejecuta los tests de la SPA (Jest).

.DESCRIPTION
    Equivalente del objetivo `web-test` del Makefile: `npm test -- --watch=false`.

    El `--` no es ruido: separa los argumentos de npm de los de Jest. Sin él,
    `--watch=false` se lo queda npm y Jest arranca en modo vigilante, que en un
    script se queda colgado para siempre esperando cambios.

.PARAMETER Patron
    Filtra los tests por nombre, igual que Jest.

.EXAMPLE
    scripts\web-test.ps1

.EXAMPLE
    scripts\web-test.ps1 -Patron 'login'
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Patron
)

. "$PSScriptRoot\lib.ps1"

Assert-Node
Assert-DependenciasNpm -Directorio $script:SerenityWeb
Write-Info 'Ejecutando los tests de la SPA…'

$argumentos = @('test', '--', '--watch=false')
if (-not [string]::IsNullOrEmpty($Patron)) { $argumentos += $Patron }

Invoke-Npm -Argumentos $argumentos -Directorio $script:SerenityWeb

Write-Ok 'TESTS OK: SPA'
exit 0
