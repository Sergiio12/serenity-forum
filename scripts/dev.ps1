<#
.SYNOPSIS
    Arranca la API y la SPA a la vez, cada una en su ventana.

.DESCRIPTION
    Equivalente de `make api-run` y `make web-start` en una sola orden. Por
    defecto abre dos ventanas de PowerShell: si una mitad se cae, la otra y su
    salida siguen delante, que es lo que hace falta para leer el error de verdad
    en vez de perderlo entre las dos trazas mezcladas.

    Antes de arrancar nada comprueba los puertos y las dependencias, así que no
    deja media pareja levantada porque faltaba Maven o porque el 4200 estaba
    ocupado. Después espera a que la API responda en /api/health y la SPA en su
    raíz, y solo entonces dice dónde está cada cosa.

    El proxy de la SPA apunta a http://localhost:8080 (apps/web-angular/proxy.conf.json).
    Por eso no se permite arrancar la SPA junto a una API en otro puerto: la SPA
    cargaría y todas sus llamadas fallarían, que es peor que un error claro aquí.

.PARAMETER PuertoApi
    Puerto de la API. Por defecto 8080, el mismo que usa el Makefile.

.PARAMETER PuertoWeb
    Puerto del servidor de desarrollo de la SPA. Por defecto 4200.

.PARAMETER Perfil
    Perfil de Spring activo para la API. Por defecto, el que fija application.yml.

.PARAMETER SoloApi
    Arranca únicamente la API.

.PARAMETER SoloWeb
    Arranca únicamente la SPA. La API tiene que estar ya en marcha.

.PARAMETER Consola
    Arranca las dos en esta misma consola, con la salida mezclada. Ctrl+C para
    las dos. Es lo que se quiere cuando no hay escritorio o dentro de una tarea.

.PARAMETER Navegador
    Abre la SPA en el navegador cuando ya responde.

.PARAMETER Espera
    Segundos que se espera a que cada mitad responda. 180 por defecto: es lo que
    puede tardar Maven la primera vez que compila.

.EXAMPLE
    scripts\dev.ps1

.EXAMPLE
    scripts\dev.ps1 -Perfil dev -Navegador

.EXAMPLE
    scripts\dev.ps1 -SoloApi -PuertoApi 9090
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [int]$PuertoApi = 8080,
    [int]$PuertoWeb = 4200,
    [string]$Perfil,
    [switch]$SoloApi,
    [switch]$SoloWeb,
    [switch]$Consola,
    [switch]$Navegador,
    [int]$Espera = 180
)

. "$PSScriptRoot\lib.ps1"

if ($SoloApi -and $SoloWeb) {
    Stop-ConError 'Elige una: -SoloApi o -SoloWeb. Sin ninguna de las dos se arrancan ambas.'
}
if ($PuertoApi -eq $PuertoWeb) {
    Stop-ConError "La API y la SPA no pueden compartir el puerto $PuertoApi."
}
if ($Espera -lt 1) {
    Stop-ConError 'La espera tiene que ser de al menos un segundo.'
}
if (-not [string]::IsNullOrEmpty($Perfil) -and $Perfil -match '\s') {
    Stop-ConError "El perfil '$Perfil' no puede contener espacios."
}

$arrancaApi = -not $SoloWeb
$arrancaWeb = -not $SoloApi
$urlApi = "http://localhost:$PuertoApi"
$urlWeb = "http://localhost:$PuertoWeb"
$registro = Join-Path $env:TEMP 'serenity-dev.json'

# Un puerto ocupado se detecta antes de abrir ninguna ventana: media pareja
# arrancada y un error de Spring en la otra es la forma más lenta de descubrirlo.
function Test-PuertoLibre {
    param(
        [Parameter(Mandatory = $true, Position = 0)][int]$Puerto,
        [Parameter(Mandatory = $true, Position = 1)][string]$Nombre
    )
    $ocupado = Get-NetTCPConnection -LocalPort $Puerto -State Listen -ErrorAction SilentlyContinue |
               Select-Object -First 1
    if ($null -eq $ocupado) { return }
    $proceso = Get-Process -Id $ocupado.OwningProcess -ErrorAction SilentlyContinue
    $quien = if ($null -ne $proceso) { $proceso.ProcessName } else { 'desconocido' }
    Stop-ConError "El puerto $Puerto ($Nombre) ya lo usa '$quien' (PID $($ocupado.OwningProcess)). Paralo con scripts\dev-stop.ps1 o elige otro puerto."
}

if ($arrancaApi) {
    Assert-Dependencia 'java' 'Instala un JDK 21: winget install EclipseAdoptium.Temurin.21.JDK'
    if ($null -eq (Get-Maven)) {
        Stop-ConError 'Falta Maven. Instalalo desde https://maven.apache.org/download.cgi o con winget install Apache.Maven.'
    }
}
if ($arrancaWeb) {
    Assert-Node
    Assert-DependenciasNpm -Directorio $script:SerenityWeb
    if ($arrancaApi -and $PuertoApi -ne 8080) {
        Stop-ConError "El proxy de la SPA apunta a http://localhost:8080 y la API se arrancaria en $PuertoApi. Arranca solo la API con -SoloApi, o cambia apps\web-angular\proxy.conf.json."
    }
}

if ($arrancaApi) { Test-PuertoLibre -Puerto $PuertoApi -Nombre 'API' }
if ($arrancaWeb) { Test-PuertoLibre -Puerto $PuertoWeb -Nombre 'SPA' }

if ($Navegador -and -not $arrancaWeb) {
    Write-Aviso 'Con -SoloApi no hay SPA que abrir; se ignora -Navegador.'
}

# El anfitrion es el propio PowerShell que ejecuta esto: asi la ventana hija usa
# la misma version y las mismas politicas que la de al lado.
function Get-Anfitrion {
    return (Get-Process -Id $PID).Path
}

# Los argumentos de una ventana nueva viajan codificados en base64
# (-EncodedCommand) en vez de como texto entre comillas: una ruta con espacios o
# con comillas deja de ser un problema de escapado.
function Start-EnVentana {
    param(
        [Parameter(Mandatory = $true, Position = 0)][string]$Titulo,
        [Parameter(Mandatory = $true, Position = 1)][string]$Script,
        [Parameter(Position = 2)][string[]]$Argumentos = @()
    )

    $raizEscapada = $script:SerenityRaiz -replace "'", "''"
    $rutaEscapada = (Join-Path $PSScriptRoot $Script) -replace "'", "''"
    $comando = "`$Host.UI.RawUI.WindowTitle = '$Titulo'; Set-Location -LiteralPath '$raizEscapada'; & '$rutaEscapada'"
    foreach ($argumento in $Argumentos) {
        $comando += " $argumento"
    }

    $codificado = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($comando))
    return Start-Process -FilePath (Get-Anfitrion) `
        -ArgumentList @('-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $codificado) `
        -WorkingDirectory $script:SerenityRaiz -PassThru
}

function Wait-Respuesta {
    param(
        [Parameter(Mandatory = $true, Position = 0)][string]$Url,
        [Parameter(Mandatory = $true, Position = 1)][string]$Nombre,
        [Parameter(Mandatory = $true, Position = 2)][int]$Segundos,
        # Procesos que deben seguir vivos. Cuando una mitad se cae a los dos
        # segundos (una dependencia mal puesta, un puerto que se ocupo despues),
        # esperar los 180 s completos no informa de nada: el error esta en la
        # otra punta y hay que soltar el turno ya.
        [object[]]$Vigilar = @()
    )

    Write-Info "Esperando a que $Nombre responda en $Url (hasta $Segundos s)..."
    $fin = (Get-Date).AddSeconds($Segundos)
    while ((Get-Date) -lt $fin) {
        foreach ($vigilado in $Vigilar) {
            if ($vigilado.HasExited) { return $false }
        }
        try {
            $respuesta = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5
            if ($respuesta.StatusCode -ge 200 -and $respuesta.StatusCode -lt 400) { return $true }
        }
        catch {
            # Mientras compila o migra no hay nada escuchando: es lo normal.
        }
        Start-Sleep -Seconds 2
    }
    return $false
}

function Stop-ArbolProceso {
    param([Parameter(Mandatory = $true, Position = 0)][int]$Numero)

    # taskkill /T /F se lleva el proceso y sus hijos (mvn -> java, npm -> node).
    # Se lanza con Start-Process para poder mirar su código de salida sin que su
    # texto se mezcle con el de los servidores.
    $kill = Start-Process -FilePath 'taskkill.exe' `
        -ArgumentList @('/PID', "$Numero", '/T', '/F') -WindowStyle Hidden -Wait -PassThru
    return $kill.ExitCode
}

function Write-DondeEstan {
    $donde = @()
    if ($arrancaApi) { $donde += "API en $urlApi" }
    if ($arrancaWeb) { $donde += "SPA en $urlWeb" }
    Write-Ok ($donde -join ' y ')
}

$argumentosApi = @('-Puerto', "$PuertoApi")
if (-not [string]::IsNullOrEmpty($Perfil)) { $argumentosApi += @('-Perfil', $Perfil) }

if ($Consola) {
    # En una sola consola el script se queda delante: si se va, se lleva las dos
    # mitades con el finally, que es lo que espera quien pulsa Ctrl+C.
    $procesos = @()
    try {
        if ($arrancaApi) {
            Write-Info "Arrancando la API en $urlApi..."
            $rutaApi = Join-Path $PSScriptRoot 'api-run.ps1'
            $procesos += Start-Process -FilePath (Get-Anfitrion) `
                -ArgumentList (@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$rutaApi`"") + $argumentosApi) `
                -NoNewWindow -WorkingDirectory $script:SerenityRaiz -PassThru
        }
        if ($arrancaWeb) {
            Write-Info "Arrancando la SPA en $urlWeb..."
            $rutaWeb = Join-Path $PSScriptRoot 'web-start.ps1'
            $procesos += Start-Process -FilePath (Get-Anfitrion) `
                -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$rutaWeb`"", '-Puerto', "$PuertoWeb") `
                -NoNewWindow -WorkingDirectory $script:SerenityRaiz -PassThru
        }

        $listo = $true
        if ($arrancaApi -and -not (Wait-Respuesta -Url "$urlApi/api/health" -Nombre 'la API' -Segundos $Espera -Vigilar $procesos)) { $listo = $false }
        if ($arrancaWeb -and -not (Wait-Respuesta -Url "$urlWeb/" -Nombre 'la SPA' -Segundos $Espera -Vigilar $procesos)) { $listo = $false }

        if (-not $listo) {
            Write-Aviso "Alguna mitad no respondio en $Espera s o termino antes de arrancar. Se para todo para no dejar un arranque a medias."
            exit 1
        }

        Write-DondeEstan
        Write-Info 'Ctrl+C para parar las dos mitades.'
        if ($Navegador) { Start-Process $urlWeb | Out-Null }

        while ($true) {
            foreach ($proceso in $procesos) {
                if ($proceso.HasExited) {
                    Write-Aviso "Una de las mitades termino (codigo $($proceso.ExitCode)). Se para la otra."
                    exit 1
                }
            }
            Start-Sleep -Seconds 2
        }
    }
    finally {
        # taskkill /T se lleva tambien los hijos (mvn -> java, npm -> node). Matar
        # solo el proceso lanzado dejaria el puerto tomado y el siguiente arranque
        # fallaria por un motivo que ya no esta en pantalla.
        foreach ($proceso in $procesos) {
            if (-not $proceso.HasExited) {
                [void](Stop-ArbolProceso -Numero $proceso.Id)
            }
        }
        if (Test-Path -LiteralPath $registro) { Remove-Item -LiteralPath $registro -Force -ErrorAction SilentlyContinue }
    }
    exit 0
}

if ($arrancaApi -and $arrancaWeb) {
    Write-Info 'Arrancando la API y la SPA en ventanas separadas...'
}
elseif ($arrancaApi) {
    Write-Info 'Arrancando la API en una ventana aparte...'
}
else {
    Write-Info 'Arrancando la SPA en una ventana aparte...'
}
$ventanas = @()
if ($arrancaApi) {
    $ventanas += Start-EnVentana -Titulo 'Serenity API' -Script 'api-run.ps1' -Argumentos $argumentosApi
}
if ($arrancaWeb) {
    $ventanas += Start-EnVentana -Titulo 'Serenity SPA' -Script 'web-start.ps1' -Argumentos @('-Puerto', "$PuertoWeb")
}

# Los identificadores quedan en %TEMP% para que dev-stop.ps1 cierre estas
# mismas ventanas en vez de adivinar por el puerto.
$ids = @()
foreach ($ventana in $ventanas) { $ids += $ventana.Id }
[pscustomobject]@{
    Iniciado = (Get-Date).ToString('s')
    PuertoApi = $PuertoApi
    PuertoWeb = $PuertoWeb
    Procesos = $ids
} | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $registro -Encoding ASCII -ErrorAction SilentlyContinue
if (-not (Test-Path -LiteralPath $registro)) {
    # Sin este fichero dev-stop.ps1 sigue funcionando por puertos; solo se pierde
    # la comodidad de cerrar tambien las ventanas.
    Write-Aviso "No se pudo anotar los procesos en $registro; dev-stop.ps1 tendra que buscarlos por el puerto."
}

$listo = $true
if ($arrancaApi -and -not (Wait-Respuesta -Url "$urlApi/api/health" -Nombre 'la API' -Segundos $Espera)) { $listo = $false }
if ($arrancaWeb -and -not (Wait-Respuesta -Url "$urlWeb/" -Nombre 'la SPA' -Segundos $Espera)) { $listo = $false }

Write-Host ''
if (-not $listo) {
    Write-Aviso "Alguna mitad no respondio en $Espera s. Las ventanas siguen abiertas: lee el error en la que fallo."
    exit 1
}

Write-DondeEstan
Write-Info 'Para pararlas: scripts\dev-stop.ps1  (o Ctrl+C en cada ventana).'
if ($Navegador) { Start-Process $urlWeb | Out-Null }
exit 0
