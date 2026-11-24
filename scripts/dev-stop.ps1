<#
.SYNOPSIS
    Para la API y la SPA de desarrollo y deja libres sus puertos.

.DESCRIPTION
    Cierra primero las ventanas que abrio `scripts\dev.ps1` (sus identificadores
    quedan en %TEMP%\serenity-dev.json) y despues comprueba los puertos, por si
    se arranco cada mitad a mano en su propia consola.

    Solo termina procesos `java` o `node`, que son los que levantan Spring Boot y
    `ng serve`. Si en el puerto hay otra cosa, se niega y lo dice en vez de
    cerrar lo que no le corresponde; `-Forzar` salta esa comprobacion.

    Se lleva el arbol entero de cada proceso (taskkill /T): matar solo al padre
    deja el hijo con el puerto tomado y el siguiente arranque falla por un motivo
    que ya no esta en pantalla.

.PARAMETER PuertoApi
    Puerto de la API. Por defecto 8080.

.PARAMETER PuertoWeb
    Puerto de la SPA. Por defecto 4200.

.PARAMETER Forzar
    Termina tambien procesos que no son java ni node. Usalo solo si sabes que ese
    puerto es del foro.

.EXAMPLE
    scripts\dev-stop.ps1

.EXAMPLE
    scripts\dev-stop.ps1 -Forzar
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [int]$PuertoApi = 8080,
    [int]$PuertoWeb = 4200,
    [switch]$Forzar
)

. "$PSScriptRoot\lib.ps1"

if ($PuertoApi -eq $PuertoWeb) {
    Stop-ConError "La API y la SPA no pueden compartir el puerto $PuertoApi."
}

function Stop-ArbolProceso {
    param([Parameter(Mandatory = $true, Position = 0)][int]$Numero)

    # taskkill /T /F se lleva el proceso y sus hijos. Start-Process deja mirar el
    # codigo de salida sin que el texto de la herramienta se mezcle con el nuestro.
    $kill = Start-Process -FilePath 'taskkill.exe' `
        -ArgumentList @('/PID', "$Numero", '/T', '/F') -WindowStyle Hidden -Wait -PassThru
    return $kill.ExitCode
}

$registro = Join-Path $env:TEMP 'serenity-dev.json'
$seguros = @('java', 'javaw', 'node')
$detenidos = 0
$fallos = 0

# 1. Las ventanas que abrio dev.ps1. Se cierran antes que los puertos porque
#    taskkill /T se lleva tambien a mvn y a npm, que son sus hijos.
if (Test-Path -LiteralPath $registro) {
    $anotado = $null
    try {
        $anotado = Get-Content -LiteralPath $registro -Raw -ErrorAction Stop | ConvertFrom-Json
    }
    catch {
        Write-Aviso "No se pudo leer $registro; se sigue solo con los puertos."
    }
    if ($null -ne $anotado) {
        $propiedad = $anotado.PSObject.Properties['Procesos']
        if ($null -ne $propiedad) {
            foreach ($numero in @($propiedad.Value)) {
                if ($null -eq $numero) { continue }
                $ventana = Get-Process -Id $numero -ErrorAction SilentlyContinue
                if ($null -eq $ventana) { continue }
                if ($ventana.ProcessName -notmatch '^(powershell|pwsh)$') { continue }
                Write-Info "Cerrando la ventana '$($ventana.ProcessName)' (PID $numero)..."
                if ((Stop-ArbolProceso -Numero $numero) -eq 0) { $detenidos++ } else { $fallos++ }
            }
        }
    }
    Remove-Item -LiteralPath $registro -Force -ErrorAction SilentlyContinue
    # Cerrar la ventana mata a sus hijos, pero el socket tarda un instante en
    # soltarse; sin esta pausa el puerto pareceria ocupado y se intentaria
    # matar otra vez a un proceso que ya se esta yendo.
    Start-Sleep -Milliseconds 700
}

# 2. Lo que siga escuchando, se haya abierto como se haya abierto.
foreach ($entrada in @(
    @{ Puerto = $PuertoApi; Nombre = 'API' },
    @{ Puerto = $PuertoWeb; Nombre = 'SPA' }
)) {
    $puerto = $entrada.Puerto
    $ocupado = Get-NetTCPConnection -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue |
               Select-Object -First 1
    if ($null -eq $ocupado) {
        Write-Info "Nada escucha en el puerto $puerto ($($entrada.Nombre))."
        continue
    }

    $proceso = Get-Process -Id $ocupado.OwningProcess -ErrorAction SilentlyContinue
    if ($null -eq $proceso) {
        Write-Info "El puerto $puerto se esta liberando: el proceso que lo tenia ya no existe."
        continue
    }
    $nombre = $proceso.ProcessName
    $esSeguro = $seguros -contains $nombre.ToLowerInvariant()
    if (-not $esSeguro -and -not $Forzar) {
        Write-Aviso "El puerto $puerto ($($entrada.Nombre)) lo usa '$nombre' (PID $($ocupado.OwningProcess)), que no es java ni node. No se toca: si es del foro, repite con -Forzar."
        $fallos++
        continue
    }

    Write-Info "Parando '$nombre' (PID $($ocupado.OwningProcess)) del puerto $puerto..."
    if ((Stop-ArbolProceso -Numero $ocupado.OwningProcess) -eq 0) {
        $detenidos++
        Write-Ok "Puerto $puerto libre."
    }
    else {
        $fallos++
        Write-Fallo "No se pudo terminar el proceso del puerto $puerto."
    }
}

Write-Host ''
if ($fallos -gt 0) {
    Write-Fallo "No se pudieron parar $fallos procesos. Revisa los avisos de arriba."
    exit 1
}
if ($detenidos -eq 0) {
    Write-Info 'No habia nada que parar.'
}
else {
    Write-Ok "Parados $detenidos procesos."
}
exit 0
