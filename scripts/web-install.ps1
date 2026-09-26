<#
.SYNOPSIS
    Instala las dependencias de la SPA desde el lockfile.

.DESCRIPTION
    Equivalente del objetivo `web-install` del Makefile: `npm ci` dentro de
    apps/web-angular. `ci` y no `install` a propósito: borra node_modules y
    respeta el lockfile al pie de la letra, así que lo que se instala aquí es
    exactamente lo que instala la CI.

.EXAMPLE
    scripts\web-install.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

Assert-Node
Write-Info 'Instalando las dependencias de la SPA…'

$lock = Join-Path $script:SerenityWeb 'package-lock.json'
if (-not (Test-Path -LiteralPath $lock)) {
    Stop-ConError "No hay package-lock.json en $(Get-Relativa $script:SerenityWeb); 'npm ci' no puede funcionar. Ejecuta 'npm install' una vez para generarlo."
}

Invoke-Npm -Argumentos @('ci') -Directorio $script:SerenityWeb

Write-Ok 'DEPENDENCIAS OK: SPA'
exit 0
