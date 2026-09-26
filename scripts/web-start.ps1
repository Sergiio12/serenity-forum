<#
.SYNOPSIS
    Arranca el servidor de desarrollo de la SPA.

.DESCRIPTION
    Equivalente del objetivo `web-start` del Makefile. Sirve la SPA y proxifica
    /api a la API, así que hace falta tener la API arrancada en otra consola
    (`scripts\api-run.ps1`).

.PARAMETER Puerto
    Puerto del servidor de desarrollo. Por defecto 4200.

.PARAMETER Interfaz
    Interfaz en la que escuchar. Por defecto 'localhost', que es lo que quiere
    quien desarrolla en su máquina. Solo hay que cambiarlo si se sirve desde un
    contenedor o detrás de un proxy.

    El parámetro no se llama -Host a propósito: $Host es una variable automática
    de PowerShell (el objeto anfitrión) y es de solo lectura, así que declararlo
    habría hecho que el script fallara al cargar.

.PARAMETER AllowedHosts
    Nombres de host que el servidor acepta además del suyo. Hace falta cuando se
    accede a través de un proxy que usa otro nombre público.

.EXAMPLE
    scripts\web-start.ps1

.EXAMPLE
    scripts\web-start.ps1 -Puerto 4300
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [int]$Puerto = 4200,
    [string]$Interfaz = 'localhost',
    [string]$AllowedHosts
)

. "$PSScriptRoot\lib.ps1"

Assert-Node
Assert-DependenciasNpm -Directorio $script:SerenityWeb

$ocupado = Get-NetTCPConnection -LocalPort $Puerto -State Listen -ErrorAction SilentlyContinue |
           Select-Object -First 1
if ($null -ne $ocupado) {
    Stop-ConError "El puerto $Puerto ya está en uso. Usa otro: scripts\web-start.ps1 -Puerto 4300"
}

$argumentos = @('start', '--', '--port', "$Puerto", '--host', $Interfaz)
if (-not [string]::IsNullOrEmpty($AllowedHosts)) { $argumentos += @('--allowed-hosts', $AllowedHosts) }

Write-Info "Arrancando la SPA en http://$($Interfaz):$Puerto (Ctrl+C para parar)…"
Invoke-Npm -Argumentos $argumentos -Directorio $script:SerenityWeb
exit 0
