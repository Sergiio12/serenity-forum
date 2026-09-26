<#
.SYNOPSIS
    Cruza las llamadas HTTP del frontend con las rutas del backend.

.DESCRIPTION
    Equivalente del objetivo `api-surface` del Makefile. Una llamada del SPA a
    una ruta que el backend no sirve es un fallo, no un aviso: es un 404 seguro
    en producción.

.EXAMPLE
    scripts\api-surface.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

$python = Get-Python
if ($null -eq $python) { Stop-ConError 'Falta Python. Instálalo desde https://www.python.org/downloads/ y añádelo al PATH.' }

Write-Info 'Cruzando la superficie de la API…'
Invoke-ConEntorno -Variables @{
    PYTHONPATH = (Join-Path $script:SerenityHerramientas 'api-surface-map\src')
} -Bloque {
    Invoke-Programa -Programa $python.Ruta -Argumentos @(
        '-m', 'serenity_api_surface_map', '--root', $script:SerenityRaiz
    )
}
Write-Ok 'Superficie API cruzada: ninguna llamada rota.'
exit 0
