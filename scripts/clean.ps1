<#
.SYNOPSIS
    Borra los artefactos de build.

.DESCRIPTION
    Equivalente del objetivo `clean` del Makefile. No toca node_modules ni las
    dependencias de Maven: borrarlos obligaría a una descarga larga para volver a
    compilar, y ese no es el propósito de un `clean` de desarrollo.

    Es idempotente: se puede ejecutar tantas veces como se quiera y no falla si
    no hay nada que borrar.

.PARAMETER Todo
    Borra además node_modules y las carpetas de dependencias. Lento de
    reconstruir; solo tiene sentido ante una instalación corrupta.

.EXAMPLE
    scripts\clean.ps1

.EXAMPLE
    scripts\clean.ps1 -Todo
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [switch]$Todo
)

. "$PSScriptRoot\lib.ps1"

function Remove-Ruta {
    param([Parameter(Mandatory = $true, Position = 0)][string]$Ruta)
    if (Test-Path -LiteralPath $Ruta) {
        Remove-Item -LiteralPath $Ruta -Recurse -Force -ErrorAction Continue
        Write-Info "Borrado: $(Get-Relativa $Ruta)"
    }
}

$artefactos = @(
    (Join-Path $script:SerenityApi 'target'),
    (Join-Path $script:SerenityWeb 'dist'),
    (Join-Path $script:SerenityWeb 'coverage'),
    (Join-Path $script:SerenityAuditoria 'target'),
    (Join-Path $script:SerenityHerramientas 'guard\zig-out'),
    (Join-Path $script:SerenityHerramientas 'guard\.zig-cache')
)
if ($Todo) {
    $artefactos += (Join-Path $script:SerenityWeb 'node_modules')
    $artefactos += (Join-Path $script:SerenityRaiz 'scripts\e2e\node_modules')
}

foreach ($artefacto in $artefactos) { Remove-Ruta $artefacto }

# __pycache__ se regenera solo y estorba en los diffs. Se excluyen node_modules,
# .git y los directorios de dependencias: recorrerlos no aportaría nada y en un
# árbol con node_modules instalado tardaría minutos.
Write-Info 'Buscando carpetas __pycache__…'
$excluidas = @('node_modules', '.git', 'target', '.venv', 'venv')
$pycache = Get-ChildItem -LiteralPath $script:SerenityRaiz -Directory -Recurse -Force -Filter '__pycache__' -ErrorAction SilentlyContinue |
           Where-Object {
               $ruta = $_.FullName
               -not ($excluidas | Where-Object { $ruta -match [regex]::Escape("\$_\") })
           }
foreach ($carpeta in $pycache) {
    Remove-Item -LiteralPath $carpeta.FullName -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Info "__pycache__ borradas: $(@($pycache).Count)"

Write-Ok 'Árbol limpio.'
exit 0
