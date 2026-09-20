<#
.SYNOPSIS
    Aplica la política de dependencias (.deps-audit.json) al informe de npm audit.

.DESCRIPTION
    Equivalente del objetivo `deps-check` del Makefile.

    Dos diferencias con el original, y las dos son necesarias en Windows:

    1. El Makefile escribe el informe en `/tmp`, que no existe. Aquí se usa el
       directorio temporal del usuario (`$env:TEMP`) y se borra al terminar,
       incluso si la comprobación falla, para no ir dejando ficheros.

    2. El informe se escribe en UTF-8 SIN marca de orden de bytes. `Out-File` y
       `Set-Content -Encoding UTF8` de Windows PowerShell 5.1 añaden BOM, y
       `json.load` de Python no lo acepta: el fichero parecería correcto y la
       comprobación fallaría con un error de sintaxis incomprensible.

    `npm audit` termina con código 1 cuando encuentra vulnerabilidades, que es
    justo el caso que interesa analizar, así que su código de salida no se trata
    como fallo: quien decide es la política.

.EXAMPLE
    scripts\deps-check.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

Assert-Node
Assert-DependenciasNpm -Directorio $script:SerenityWeb
$python = Get-Python
if ($null -eq $python) { Stop-ConError 'Falta Python. Instálalo desde https://www.python.org/downloads/ y añádelo al PATH.' }

$informe = Join-Path $env:TEMP 'serenity-npm-audit.json'
Write-Info 'Generando el informe de npm audit…'

try {
    # 2>$null: los avisos de npm van a stderr y contaminarían el JSON. Y con
    # ErrorActionPreference en 'Continue', porque en Windows PowerShell 5.1
    # redirigir el stderr de un programa externo genera registros de error que,
    # con 'Stop', abortarían el script aunque npm hubiera funcionado bien.
    $preferenciaAnterior = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $salida = & npm audit --json 2>$null | Out-String
    }
    finally {
        $ErrorActionPreference = $preferenciaAnterior
    }

    if ([string]::IsNullOrWhiteSpace($salida)) {
        Stop-ConError 'npm audit no devolvió nada. ¿Hay conexión con el registro de npm?'
    }

    # UTF-8 sin BOM, a mano por lo explicado arriba.
    $codificacion = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($informe, $salida, $codificacion)

    Write-Info 'Aplicando la política de dependencias…'
    Invoke-ConEntorno -Variables @{
        PYTHONPATH = (Join-Path $script:SerenityHerramientas 'deps-audit\src')
    } -Bloque {
        Invoke-Programa -Programa $python.Ruta -Argumentos @(
            '-m', 'serenity_deps_audit', 'check', $informe,
            '--policy', (Join-Path $script:SerenityRaiz '.deps-audit.json')
        )
    }
}
finally {
    if (Test-Path -LiteralPath $informe) { Remove-Item -LiteralPath $informe -Force }
}

Write-Ok 'DEPENDENCIAS OK: política cumplida'
exit 0
