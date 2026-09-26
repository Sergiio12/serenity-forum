<#
.SYNOPSIS
    Build de producción de la SPA.

.DESCRIPTION
    Equivalente del objetivo `web-build` del Makefile: `npm run build` dentro de
    apps/web-angular. El resultado queda en apps/web-angular/dist.

.EXAMPLE
    scripts\web-build.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

Assert-Node
Assert-DependenciasNpm -Directorio $script:SerenityWeb
Write-Info 'Compilando la SPA…'

Invoke-Npm -Argumentos @('run', 'build') -Directorio $script:SerenityWeb

Write-Ok "BUILD OK: $(Get-Relativa (Join-Path $script:SerenityWeb 'dist'))"
exit 0
