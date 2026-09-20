<#
.SYNOPSIS
    Ejecuta las pruebas de los paquetes de Python de tools/.

.DESCRIPTION
    Equivalente del objetivo `tools-test` del Makefile: un `unittest discover` por
    cada paquete. Se comprueba que hay Python 3.10 o superior antes de empezar,
    y se recorren TODOS los paquetes aunque uno falle, para que una sola
    ejecución diga todo lo que está roto en vez de solo lo primero.

.PARAMETER Paquete
    Ejecuta solo un paquete, por su nombre de carpeta (por ejemplo `guard`).

.EXAMPLE
    scripts\tools-test.ps1

.EXAMPLE
    scripts\tools-test.ps1 -Paquete versioning
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Paquete
)

. "$PSScriptRoot\lib.ps1"

$python = Get-Python
if ($null -eq $python) {
    Stop-ConError 'Falta Python. Instálalo desde https://www.python.org/downloads/ (o `winget install Python.Python.3.12`) y marca la opción de añadirlo al PATH.'
}
if (-not (Test-VersionMinima -Version $python.Version -Minima '3.10')) {
    Stop-ConError "Python $($python.Version) es demasiado viejo: las herramientas necesitan 3.10 o superior."
}
Write-Info "Usando $($python.Ruta) (Python $($python.Version))"

$paquetes = @('versioning', 'audit-viewer', 'deps-audit', 'journal-inspector', 'doctor',
              'schema-map', 'a11y-audit', 'api-surface-map')
if (-not [string]::IsNullOrEmpty($Paquete)) { $paquetes = @($Paquete) }

$fallidos = @()
foreach ($nombre in $paquetes) {
    $directorio = Join-Path $script:SerenityHerramientas $nombre
    if (-not (Test-Path -LiteralPath $directorio)) {
        Write-Aviso "No existe $nombre en tools/; se salta."
        continue
    }
    Write-Info "Pruebas de tools/$nombre…"
    $codigo = Invoke-Programa -Programa $python.Ruta -Argumentos @(
        '-m', 'unittest', 'discover', '-s', $directorio, '-t', $directorio
    ) -Opcional
    if ($codigo -ne 0) { $fallidos += $nombre }
}

if ($fallidos.Count -gt 0) {
    Stop-ConError "Paquetes con pruebas fallidas: $($fallidos -join ', ')"
}
Write-Ok "TESTS OK: $($paquetes.Count) paquetes de tools/"
exit 0
