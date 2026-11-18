<#
.SYNOPSIS
    Autotest de la capa de PowerShell: comprueba que funciona en ESTE Windows.

.DESCRIPTION
    Los scripts se escribieron y se revisaron sin poder ejecutarlos en Windows,
    así que este fichero existe para cerrar ese hueco: se ejecuta una vez en la
    máquina real y dice qué pasa.

    Comprueba tres cosas distintas, y las tres importan:

    1. La biblioteca. Las funciones de `lib.ps1` que no dependen de herramientas
       externas se ejecutan de verdad y se contrasta su resultado: comparación de
       versiones, extracción de números de versión, construcción de rutas y
       restauración de variables de entorno.

    2. El mecanismo central. `Invoke-Programa` existe para que ningún script
       termine en verde cuando la herramienta de dentro ha fallado. Se comprueba
       con `cmd.exe /c exit 3`, que está en cualquier Windows y devuelve el código
       que se le pida: si la comprobación de $LASTEXITCODE no funciona, esto falla.

    3. La coherencia del conjunto. Que todos los ficheros lleven la marca de orden de
       bytes y `#Requires -Version 5.1`, que carguen la biblioteca y que las rutas
       del repositorio que usan existan de verdad. Sin esto, un script nuevo puede
       entrar sin seguir ninguna de las convenciones.

    Sale con 0 si todo pasa y 1 si algo falla, así que sirve también de puerta.

.EXAMPLE
    scripts\selftest.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

# Se carga a propósito SIN Set-StrictMode previo para probar la biblioteca tal
# como la cargan los demás scripts.
. "$PSScriptRoot\lib.ps1"

$script:Pasadas = 0
$script:Falladas = 0

function Test-Verdad {
    param(
        [Parameter(Mandatory = $true, Position = 0)][string]$Nombre,
        [Parameter(Mandatory = $true, Position = 1)][bool]$Condicion,
        [string]$Detalle = ''
    )
    if ($Condicion) {
        $script:Pasadas++
        Write-Host "  [OK]    $Nombre"
    }
    else {
        $script:Falladas++
        Write-Host "  [FALLO] $Nombre$(if ($Detalle) { " -- $Detalle" })" -ForegroundColor Red
    }
}

function Test-Igual {
    param(
        [Parameter(Mandatory = $true, Position = 0)][string]$Nombre,
        [Parameter(Position = 1)]$Obtenido,
        [Parameter(Position = 2)]$Esperado
    )
    Test-Verdad $Nombre ("$Obtenido" -eq "$Esperado") "obtenido '$Obtenido', esperado '$Esperado'"
}

Write-Host 'Autotest de la capa de PowerShell'
Write-Host ("=" * 62)
Write-Host "Windows PowerShell $($PSVersionTable.PSVersion) · $($PSVersionTable.OSVersion)"
Write-Host ''

# ── 1. Rutas ──────────────────────────────────────────────────────────────────
Write-Host 'Rutas del repositorio'
foreach ($par in @(
    @('raíz', $script:SerenityRaiz, '.git'),
    @('apps/api-java', $script:SerenityApi, 'pom.xml'),
    @('apps/web-angular', $script:SerenityWeb, 'package.json'),
    @('tools', $script:SerenityHerramientas, 'versioning'),
    @('technical-audit-rs', $script:SerenityAuditoria, 'Cargo.toml')
)) {
    Test-Verdad "$($par[0]) existe y contiene $($par[2])" `
        ((Test-Path -LiteralPath $par[1]) -and (Test-Path -LiteralPath (Join-Path $par[1] $par[2]))) `
        $par[1]
}

Test-Igual 'Get-RepoPath compone con el separador correcto' `
    (Get-RepoPath 'apps', 'api-java', 'pom.xml') `
    (Join-Path (Join-Path $script:SerenityRaiz 'apps\api-java') 'pom.xml')

Test-Igual 'Get-Relativa devuelve la ruta relativa' `
    (Get-Relativa (Join-Path $script:SerenityRaiz 'apps\api-java\pom.xml')) 'apps\api-java\pom.xml'

Test-Igual 'Get-Relativa deja intacta una ruta de fuera' (Get-Relativa 'C:\Windows') 'C:\Windows'

# ── 2. Comparación de versiones ───────────────────────────────────────────────
# No se comparan cadenas: '9.9' y '10.0' se ordenan al revés como texto, y ese es
# justo el caso que rompe cuando Node pasa de la 9 a la 10.
Write-Host ''
Write-Host 'Comparación de versiones'
foreach ($caso in @(
    @('22.22.3', '22', $true),
    @('22.0.0', '22', $true),
    @('18.19.1', '22', $false),
    @('10.0.0', '9.9', $true),
    @('9.9.9', '10.0', $false),
    @('3.10.11', '3.10', $true),
    @('3.9.13', '3.10', $false),
    @('1.88.0', '1.88', $true)
)) {
    Test-Igual "Test-VersionMinima $($caso[0]) >= $($caso[1])" `
        (Test-VersionMinima -Version $caso[0] -Minima $caso[1]) $caso[2]
}

Write-Host ''
Write-Host 'Extracción de números de versión'
Test-Igual 'de "v22.22.3"' (Get-NumeroVersion 'v22.22.3') '22.22.3'
Test-Igual 'de "Python 3.12.1"' (Get-NumeroVersion 'Python 3.12.1') '3.12.1'
Test-Igual 'de "npm 10.9.2"' (Get-NumeroVersion 'npm 10.9.2') '10.9.2'
Test-Igual 'de texto sin versión' (Get-NumeroVersion 'sin numeros aqui') $null

# ── 3. El mecanismo central: el código de salida ──────────────────────────────
Write-Host ''
Write-Host 'Propagación del código de salida (lo que evita un falso verde)'
# cmd.exe está en cualquier Windows y sale con el código que se le pida.
$codigo = Invoke-Programa -Programa 'cmd.exe' -Argumentos @('/c', 'exit 3') -Opcional
Test-Igual 'Invoke-Programa devuelve el código real del programa' $codigo 3

$codigo = Invoke-Programa -Programa 'cmd.exe' -Argumentos @('/c', 'exit 0') -Opcional
Test-Igual 'Invoke-Programa devuelve 0 cuando el programa tiene éxito' $codigo 0

$codigo = Invoke-Programa -Programa 'este-programa-no-existe-9f3a' -Opcional
Test-Igual 'un programa ausente devuelve 127 con -Opcional' $codigo 127

# Stop-ConError termina el proceso, así que solo se puede probar en un hijo.
$anfitrion = (Get-Process -Id $PID).Path
$preferencia = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& $anfitrion -NoProfile -ExecutionPolicy Bypass -Command ". '$PSScriptRoot\lib.ps1'; Stop-ConError 'comprobacion deliberada' -Codigo 7" | Out-Null
$ErrorActionPreference = $preferencia
Test-Igual 'Stop-ConError sale con el código pedido' $LASTEXITCODE 7

# ── 4. Variables de entorno ───────────────────────────────────────────────────
Write-Host ''
Write-Host 'Variables de entorno'
$env:SERENITY_AUTOTEST = 'antes'
Invoke-ConEntorno -Variables @{ SERENITY_AUTOTEST = 'durante' } -Bloque {
    $script:ValorDentro = $env:SERENITY_AUTOTEST
}
Test-Igual 'se ve el valor fijado dentro del bloque' $script:ValorDentro 'durante'
Test-Igual 'se restaura el valor anterior al salir' $env:SERENITY_AUTOTEST 'antes'
Remove-Item Env:\SERENITY_AUTOTEST -ErrorAction SilentlyContinue

$env:SERENITY_AUTOTEST = 'original'
try {
    Invoke-ConEntorno -Variables @{ SERENITY_AUTOTEST = 'temporal' } -Bloque { throw 'fallo deliberado' }
}
catch { }
Test-Igual 'se restaura incluso si el bloque falla' $env:SERENITY_AUTOTEST 'original'
Remove-Item Env:\SERENITY_AUTOTEST -ErrorAction SilentlyContinue

# ── 5. Coherencia del conjunto ────────────────────────────────────────────────
Write-Host ''
Write-Host 'Convenciones de los scripts'
$sinBom = @()
$sinRequires = @()
$sinLib = @()
foreach ($fichero in (Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.ps1')) {
    $bom = New-Object byte[] 3
    $flujo = [System.IO.File]::OpenRead($fichero.FullName)
    try { [void]$flujo.Read($bom, 0, 3) } finally { $flujo.Close() }
    # EF BB BF: sin estos tres bytes, Windows PowerShell 5.1 lee el fichero como
    # ANSI y las tildes de los mensajes salen mojibake.
    if (-not ($bom[0] -eq 0xEF -and $bom[1] -eq 0xBB -and $bom[2] -eq 0xBF)) { $sinBom += $fichero.Name }

    $texto = [System.IO.File]::ReadAllText($fichero.FullName, [System.Text.Encoding]::UTF8)
    if ($texto -notmatch '#Requires\s+-Version\s+5\.1') { $sinRequires += $fichero.Name }
    if ($fichero.Name -ne 'lib.ps1' -and $texto -notmatch 'lib\.ps1') { $sinLib += $fichero.Name }
}
Test-Verdad 'todos los .ps1 llevan BOM UTF-8' ($sinBom.Count -eq 0) ($sinBom -join ', ')
Test-Verdad 'todos declaran #Requires -Version 5.1' ($sinRequires.Count -eq 0) ($sinRequires -join ', ')
Test-Verdad 'todos cargan lib.ps1 (salvo la propia lib.ps1)' ($sinLib.Count -eq 0) ($sinLib -join ', ')

# La sintaxis no se puede comprobar desde aquí sin el analizador, pero sí que los
# que este script invoca como hijos existen y se cargan.
Write-Host ''
Write-Host 'Scripts invocables'
foreach ($nombre in @('help.ps1', 'check.ps1', 'check-deps.ps1')) {
    $ruta = Join-Path $PSScriptRoot $nombre
    if (-not (Test-Path -LiteralPath $ruta)) {
        Test-Verdad "$nombre existe" $false
        continue
    }
    $preferencia = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    # -Listar y el diagnóstico no lanzan ninguna herramienta externa, así que son
    # una prueba de carga real: si el fichero tiene un error al parsearse, falla.
    if ($nombre -eq 'check.ps1') { $argumentos = @('-Listar') } else { $argumentos = @() }
    & $anfitrion -NoProfile -ExecutionPolicy Bypass -File $ruta @argumentos *> $null
    $codigo = $LASTEXITCODE
    $ErrorActionPreference = $preferencia
    # check-deps.ps1 sale con 1 si falta alguna herramienta, que no es un fallo
    # del script: lo que se comprueba aquí es que no revienta al cargarse.
    $aceptables = if ($nombre -eq 'check-deps.ps1') { @(0, 1) } else { @(0) }
    Test-Verdad "$nombre se carga y termina bien (código $codigo)" ($aceptables -contains $codigo)
}

# ── Resumen ───────────────────────────────────────────────────────────────────
Write-Host ''
Write-Host ("=" * 62)
Write-Host "Comprobaciones: $($script:Pasadas) correctas, $($script:Falladas) fallidas"
if ($script:Falladas -gt 0) {
    Write-Fallo 'El autotest no pasa. Los scripts pueden no funcionar en este Windows.'
    exit 1
}
Write-Ok 'La capa de PowerShell funciona en este Windows.'
exit 0
