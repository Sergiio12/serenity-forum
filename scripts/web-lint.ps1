<#
.SYNOPSIS
    Pasa ESLint a la SPA.

.DESCRIPTION
    Equivalente del objetivo `web-lint` del Makefile: `npm run lint` dentro de
    apps/web-angular.

.EXAMPLE
    scripts\web-lint.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

Assert-Node
Assert-DependenciasNpm -Directorio $script:SerenityWeb
Write-Info 'Pasando ESLint a la SPA…'

Invoke-Npm -Argumentos @('run', 'lint') -Directorio $script:SerenityWeb

Write-Ok 'LINT OK: SPA'
exit 0
