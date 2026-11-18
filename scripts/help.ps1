<#
.SYNOPSIS
    Lista los scripts de PowerShell disponibles y para qué sirve cada uno.

.DESCRIPTION
    Equivalente de `make help`. No es solo documentación: también comprueba que
    cada script que menciona existe de verdad, así que la lista no puede quedar
    desincronizada con el directorio sin que se note.

.EXAMPLE
    scripts\help.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

$catalogo = [ordered]@{
    'check.ps1'             = 'Verificación completa (equivalente a `make check`)'
    'api-build.ps1'         = 'Compila la API de Java con Maven'
    'api-test.ps1'          = 'Ejecuta la suite de la API'
    'api-checkstyle.ps1'    = 'Comprueba el estilo del código Java'
    'api-run.ps1'           = 'Arranca la API en el puerto 8080'
    'web-install.ps1'       = 'Instala las dependencias de la SPA (npm ci)'
    'web-build.ps1'         = 'Build de producción de la SPA'
    'web-test.ps1'          = 'Ejecuta los tests de la SPA (Jest)'
    'web-lint.ps1'         = 'Pasa ESLint a la SPA'
    'web-start.ps1'         = 'Arranca el servidor de desarrollo de la SPA (4200)'
    'dev.ps1'               = 'Arranca la API y la SPA a la vez (dos ventanas; -Consola, una)'
    'dev-stop.ps1'          = 'Para la API y la SPA y libera sus puertos'
    'deps-check.ps1'        = 'Aplica la política de dependencias a npm audit'
    'tools-test.ps1'        = 'Ejecuta las pruebas de tools/ (Python)'
    'tools-lint.ps1'        = 'Pasa Ruff a tools/ y .github/scripts'
    'api-surface.ps1'       = 'Cruza las llamadas del frontend con las rutas del backend'
    'version-show.ps1'      = 'Muestra la versión actual'
    'version-check.ps1'     = 'Verifica que la versión coincide en los cinco sitios'
    'version-next.ps1'      = 'Calcula la versión siguiente'
    'audit-rs-build.ps1'    = 'Compila el módulo de auditoría técnica (Rust)'
    'audit-rs-test.ps1'     = 'Ejecuta la suite del módulo de auditoría técnica'
    'audit-rs-lint.ps1'     = 'Clippy (-D warnings) y rustfmt'
    'audit-rs-demo.ps1'     = 'Dibuja el cuadro de mando de ejemplo'
    'audit-rs-serve.ps1'    = 'Arranca el servicio de auditoría técnica (8790)'
    'audit-desktop-build.ps1' = 'Compila la aplicación de escritorio de la auditoría (Java 21 + Swing)'
    'audit-desktop-test.ps1'  = 'Pruebas de la aplicación de escritorio (sin pantalla)'
    'audit-desktop-lint.ps1'  = 'Checkstyle sobre la aplicación de escritorio'
    'audit-desktop-run.ps1'   = 'Abre la aplicación de escritorio contra un servicio en marcha'
    'audit-desktop-installer.ps1' = 'Instalador .exe de la aplicación de escritorio (jpackage + WiX; runtime incluido)'
    'e2e.ps1'               = 'Suite E2E con Puppeteer (necesita API y SPA arrancadas)'
    'clean.ps1'             = 'Borra los artefactos de build'
    'check-deps.ps1'        = 'Diagnóstico: qué herramientas faltan y cómo instalarlas'
    'selftest.ps1'          = 'Autotest: comprueba que esta capa funciona en ESTE Windows'
}

Write-Host 'Scripts disponibles (equivalentes de los objetivos del Makefile):'
Write-Host ''
$faltan = @()
foreach ($nombre in $catalogo.Keys) {
    $existe = Test-Path -LiteralPath (Join-Path $PSScriptRoot $nombre)
    $marca = if ($existe) { '  ' } else { '! ' }
    if (-not $existe) { $faltan += $nombre }
    Write-Host "$marca$($nombre.PadRight(22)) $($catalogo[$nombre])"
}

Write-Host ''
Write-Host 'Scripts de Linux y macOS (no se ejecutan en Windows):'
Write-Host '  scripts-agent-ai/*.sh    bundle offline, Zig, ShellCheck y toolchain de Rust'
Write-Host ''
Write-Host 'Detalles y requisitos: scripts\README.md'

if ($faltan.Count -gt 0) {
    Stop-ConError "El catálogo menciona scripts que no existen: $($faltan -join ', ')"
}
exit 0
