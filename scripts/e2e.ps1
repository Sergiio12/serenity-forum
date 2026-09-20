<#
.SYNOPSIS
    Ejecuta la suite E2E (Puppeteer) contra una API y una SPA ya arrancadas.

.DESCRIPTION
    Equivalente del objetivo `e2e` del Makefile: `node suite.js` dentro de
    scripts/e2e.

    No arranca nada: necesita la API y la SPA en marcha en otras dos consolas
    (`scripts\api-run.ps1` y `scripts\web-start.ps1`). Se comprueba que responden
    antes de lanzar Puppeteer, porque si no lo que se obtiene es una lista de
    errores de navegador que no dicen que el problema es que no hay servidor.

    La suite vive en scripts/e2e, no en scripts-agent-ai: es un paquete de Node,
    funciona igual en Windows y es del desarrollador.

.PARAMETER ApiUrl
    Dirección de la API. Por defecto http://localhost:8080.

.PARAMETER WebUrl
    Dirección de la SPA. Por defecto http://localhost:4200.

.EXAMPLE
    scripts\e2e.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$ApiUrl = 'http://localhost:8080',
    [string]$WebUrl = 'http://localhost:4200'
)

. "$PSScriptRoot\lib.ps1"

Assert-Node
$directorioE2e = Join-Path $PSScriptRoot 'e2e'
if (-not (Test-Path -LiteralPath (Join-Path $directorioE2e 'suite.js'))) {
    Stop-ConError "No se encuentra suite.js en $(Get-Relativa $directorioE2e)."
}
Assert-DependenciasNpm -Directorio $directorioE2e

# Se comprueba que los dos servidores responden. Invoke-WebRequest con -UseBasicParsing
# porque en Windows PowerShell 5.1 el motor por defecto es Internet Explorer, que
# exige un primer arranque interactivo y falla en una consola sin sesión.
function Test-Servidor {
    param([string]$Url, [string]$Nombre)
    try {
        $respuesta = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 10 -ErrorAction Stop
        Write-Info "$Nombre responde ($($respuesta.StatusCode)) en $Url"
        return $true
    }
    catch {
        Write-Fallo "$Nombre no responde en $Url"
        return $false
    }
}

$preparado = (Test-Servidor $ApiUrl 'La API') -and (Test-Servidor $WebUrl 'La SPA')
if (-not $preparado) {
    Stop-ConError 'Arranca los dos servidores antes: scripts\api-run.ps1 y scripts\web-start.ps1, cada uno en su consola.'
}

Write-Info 'Ejecutando la suite E2E…'
Invoke-Programa -Programa 'node' -Argumentos @('suite.js') -Directorio $directorioE2e

Write-Ok 'E2E OK'
exit 0
