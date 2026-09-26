<#
.SYNOPSIS
    Pasa Ruff a tools/ y .github/scripts.

.DESCRIPTION
    Equivalente del objetivo `tools-lint` del Makefile.

    El de Linux usa el Ruff instalado por `bootstrap-tools.sh` en un entorno
    virtual propio. En Windows ese bootstrap no aplica (descarga binarios de
    Linux), así que se usa el Ruff que haya en el PATH o, si no, `python -m ruff`.
    Si no hay ninguno, se salta con un aviso, igual que hace el script original
    cuando el entorno no está preparado.

.PARAMETER Estricto
    Convierte la ausencia de Ruff en un fallo en vez de un aviso. Es lo que
    quiere un CI.

.EXAMPLE
    scripts\tools-lint.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [switch]$Estricto
)

. "$PSScriptRoot\lib.ps1"

$ruff = Get-Command -Name 'ruff' -ErrorAction SilentlyContinue
if ($null -ne $ruff) {
    $programa = $ruff.Source
    $argumentos = @('check')
}
else {
    $python = Get-Python
    if ($null -eq $python) {
        if ($Estricto) { Stop-ConError 'No hay ni Ruff ni Python.' }
        Write-Aviso 'No hay Ruff ni Python: se salta el lint. Instálalo con: python -m pip install ruff'
        exit 0
    }
    $comprobacion = Invoke-Programa -Programa $python.Ruta -Argumentos @('-m', 'ruff', '--version') -Opcional
    if ($comprobacion -ne 0) {
        if ($Estricto) { Stop-ConError 'Ruff no está instalado. Instálalo con: python -m pip install ruff' }
        Write-Aviso 'Ruff no está instalado: se salta el lint. Instálalo con: python -m pip install ruff'
        exit 0
    }
    $programa = $python.Ruta
    $argumentos = @('-m', 'ruff', 'check')
}

$argumentos += @((Join-Path $script:SerenityRaiz 'tools'), (Join-Path $script:SerenityRaiz '.github\scripts'))
Write-Info 'Pasando Ruff a tools/ y .github/scripts/…'

Invoke-Programa -Programa $programa -Argumentos $argumentos

Write-Ok 'LINT OK: herramientas de Python'
exit 0
