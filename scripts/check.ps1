<#
.SYNOPSIS
    Verificación completa del proyecto, equivalente a `make check` en Windows.

.DESCRIPTION
    Ejecuta las mismas puertas que `make check` y que la CI, una detrás de otra,
    y al final resume qué pasó, qué falló y —esto es lo importante— qué NO se ha
    podido comprobar en Windows y por qué.

    Cada puerta se ejecuta en un proceso hijo. No es por gusto: los scripts
    terminan con `exit`, y ejecutarlos en el mismo proceso mataría este script en
    la primera puerta. De paso, cada uno arranca en un estado limpio.

    Por defecto NO se para en el primer fallo: sigue y lo cuenta todo al final,
    porque arreglar de uno en uno obligaría a lanzar la comprobación completa una
    vez por cada error. Con -PararEnElPrimero se comporta como un CI estricto.

    Las puertas que no se pueden ejecutar en Windows se listan al final como
    «no comprobado», nunca como «correcto». Una comprobación que se salta en
    silencio es peor que una que no existe, porque parece que cubre algo.

.PARAMETER Solo
    Ejecuta solo las puertas cuyos nombres contengan este texto.

.PARAMETER PararEnElPrimero
    Se detiene en cuanto una puerta falla.

.PARAMETER Listar
    Muestra las puertas y termina, sin ejecutar nada.

.EXAMPLE
    scripts\check.ps1

.EXAMPLE
    scripts\check.ps1 -Solo api

.EXAMPLE
    scripts\check.ps1 -Listar
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Solo,
    [switch]$PararEnElPrimero,
    [switch]$Listar
)

. "$PSScriptRoot\lib.ps1"

# Las puertas, en el mismo orden que el objetivo `check` del Makefile.
$puertas = @(
    [pscustomobject]@{ Nombre = 'version-check';   Script = 'version-check.ps1' }
    [pscustomobject]@{ Nombre = 'api-checkstyle';  Script = 'api-checkstyle.ps1' }
    [pscustomobject]@{ Nombre = 'api-test';        Script = 'api-test.ps1' }
    [pscustomobject]@{ Nombre = 'web-test';        Script = 'web-test.ps1' }
    [pscustomobject]@{ Nombre = 'web-lint';        Script = 'web-lint.ps1' }
    [pscustomobject]@{ Nombre = 'deps-check';      Script = 'deps-check.ps1' }
    [pscustomobject]@{ Nombre = 'tools-test';      Script = 'tools-test.ps1' }
    [pscustomobject]@{ Nombre = 'tools-lint';      Script = 'tools-lint.ps1' }
    [pscustomobject]@{ Nombre = 'api-surface';     Script = 'api-surface.ps1' }
    [pscustomobject]@{ Nombre = 'audit-rs-lint';   Script = 'audit-rs-lint.ps1' }
    [pscustomobject]@{ Nombre = 'audit-rs-test';   Script = 'audit-rs-test.ps1' }
    [pscustomobject]@{ Nombre = 'audit-desktop-lint'; Script = 'audit-desktop-lint.ps1' }
    [pscustomobject]@{ Nombre = 'audit-desktop-test'; Script = 'audit-desktop-test.ps1' }
)

# Lo que `make check` ejecuta y aquí no se puede, con el motivo. Se muestra
# siempre: quien lance esto tiene que saber qué queda sin cubrir.
$noMigrables = @(
    [pscustomobject]@{
        Nombre = 'lint-sh'
        Motivo = 'Pasa ShellCheck a los scripts de shell. En Windows no hay shell que analizar: los .sh viven en scripts-agent-ai/ y solo se ejecutan en Linux y macOS.'
    }
    [pscustomobject]@{
        Nombre = 'deploy-env-check'
        Motivo = 'Cruza deploy/.env.example con compose.yml (scripts-agent-ai/deploy-env-check.sh). Es bash de veinte líneas sobre ficheros que solo se despliegan desde Linux; la CI lo ejecuta en cada push.'
    }
    [pscustomobject]@{
        Nombre = 'audit'
        Motivo = 'El auditor estático (tools/guard) está escrito en Zig y su bootstrap solo reparte binarios de Linux y macOS. Ejecútalo en la CI o en Linux.'
    }
)

if (-not [string]::IsNullOrEmpty($Solo)) {
    $puertas = @($puertas | Where-Object { $_.Nombre -like "*$Solo*" })
    $noMigrables = @($noMigrables | Where-Object { $_.Nombre -like "*$Solo*" })
    if ($puertas.Count -eq 0) {
        Stop-ConError "Ninguna puerta coincide con '$Solo'. Usa -Listar para verlas."
    }
}

if ($Listar) {
    Write-Host 'Puertas que se ejecutan en Windows:'
    foreach ($puerta in $puertas) { Write-Host "  $($puerta.Nombre)" }
    Write-Host ''
    Write-Host 'Puertas que NO se pueden ejecutar en Windows:'
    foreach ($item in $noMigrables) { Write-Host "  $($item.Nombre)" }
    exit 0
}

# Se usa el mismo ejecutable que está corriendo este script, para que las puertas
# se ejecuten con el mismo motor (Windows PowerShell 5.1 o PowerShell 7) y no
# haya diferencias de comportamiento entre ellas.
$anfitrion = (Get-Process -Id $PID).Path

$resultados = @()
foreach ($puerta in $puertas) {
    $ruta = Join-Path $PSScriptRoot $puerta.Script
    if (-not (Test-Path -LiteralPath $ruta)) {
        $resultados += [pscustomobject]@{ Nombre = $puerta.Nombre; Estado = 'AUSENTE'; Codigo = 127 }
        Write-Fallo "No existe $($puerta.Script)"
        continue
    }

    Write-Host ''
    Write-Host "=== $($puerta.Nombre) ===" -ForegroundColor Cyan
    $inicio = Get-Date

    # -NoProfile: que el perfil del usuario no cambie lo que se está comprobando.
    & $anfitrion -NoProfile -ExecutionPolicy Bypass -File $ruta
    $codigo = $LASTEXITCODE

    $segundos = [math]::Round(((Get-Date) - $inicio).TotalSeconds, 1)
    $estado = if ($codigo -eq 0) { 'OK' } else { 'FALLO' }
    $resultados += [pscustomobject]@{ Nombre = $puerta.Nombre; Estado = $estado; Codigo = $codigo }

    if ($codigo -eq 0) { Write-Ok "$($puerta.Nombre) ($($segundos)s)" }
    else { Write-Fallo "$($puerta.Nombre) terminó con código $codigo ($($segundos)s)" }

    if ($codigo -ne 0 -and $PararEnElPrimero) { break }
}

# ── Resumen ───────────────────────────────────────────────────────────────────
Write-Host ''
Write-Host 'Resumen:'
foreach ($resultado in $resultados) {
    $marca = switch ($resultado.Estado) {
        'OK'      { '[OK]   ' }
        'FALLO'   { '[FALLO]' }
        default   { '[--]   ' }
    }
    Write-Host "  $marca $($resultado.Nombre)"
}

$fallidas = @($resultados | Where-Object { $_.Estado -ne 'OK' })
$noEjecutadas = @($puertas | Where-Object { $nombre = $_.Nombre; -not ($resultados.Nombre -contains $nombre) })

if ($noMigrables.Count -gt 0) {
    Write-Host ''
    Write-Host 'NO COMPROBADO en Windows (no es un fallo, pero tampoco está cubierto):'
    foreach ($item in $noMigrables) {
        Write-Host "  [SALTA] $($item.Nombre) -- $($item.Motivo)"
    }
}
foreach ($puerta in $noEjecutadas) {
    Write-Host "  [SIN EJECUTAR] $($puerta.Nombre) -- se cortó antes por un fallo"
}

Write-Host ''
if ($fallidas.Count -gt 0) {
    Stop-ConError "Comprobación con fallos: $(($fallidas | ForEach-Object { $_.Nombre }) -join ', ')"
}
Write-Ok "Comprobación en verde ($($resultados.Count) puertas). Quedan sin cubrir en Windows: $(($noMigrables | ForEach-Object { $_.Nombre }) -join ', ')."
exit 0
