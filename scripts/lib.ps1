# Biblioteca compartida de los scripts de PowerShell del foro Serenity.
#
# Los demás scripts la cargan con punto en la cabeza:
#
#     . "$PSScriptRoot\lib.ps1"
#
# Qué aporta y por qué está aquí y no repetido en cada script:
#
#   - Rutas resueltas desde la ubicación del fichero, no desde el directorio de
#     trabajo. Así `scripts\api-test.ps1` funciona igual desde la raíz, desde
#     `apps\` o desde cualquier otro sitio.
#   - Mensajes con el mismo formato en todos los scripts, y en ASCII: la consola
#     de Windows usa de serie una página de códigos (850/1252) que no tiene ni
#     tildes fiables ni los símbolos del guion de Linux, y un mensaje ilegible
#     justo cuando algo falla es peor que un mensaje soso.
#   - `Invoke-Programa`, que comprueba SIEMPRE `$LASTEXITCODE`. Este es el error
#     más común al pasar de bash a PowerShell: un `.ps1` que no lo mira termina
#     en verde aunque la herramienta de dentro haya reventado, y eso hace que
#     el script mienta, que es exactamente lo que una comprobación no puede
#     permitirse.
#   - Comprobación de dependencias ANTES de hacer nada, con el mensaje de qué
#     instalar.
#
# Requisitos: Windows PowerShell 5.1 (el que viene con Windows 10) o posterior.
# Se evita a propósito lo que solo existe en PowerShell 7: el operador `??`, el
# operador ternario `? :` y los encadenadores `&&` y `||`.
#Requires -Version 5.1

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# ── Raíz del repositorio ──────────────────────────────────────────────────────
# $PSScriptRoot es el directorio de ESTE fichero, que vive en scripts/. Su padre
# es la raíz. Se calcula una sola vez y se expone como variable de script.
$script:SerenityRaiz = Split-Path -Parent $PSScriptRoot
$script:SerenityApi = Join-Path (Join-Path $script:SerenityRaiz 'apps') 'api-java'
$script:SerenityWeb = Join-Path (Join-Path $script:SerenityRaiz 'apps') 'web-angular'
$script:SerenityHerramientas = Join-Path $script:SerenityRaiz 'tools'
$script:SerenityAuditoria = Join-Path $script:SerenityRaiz 'technical-audit-rs'

# ── Mensajes ──────────────────────────────────────────────────────────────────
# Marcadores ASCII a propósito: funcionan en cualquier página de códigos.
function Write-Info {
    param([Parameter(Mandatory = $true, Position = 0)][string]$Mensaje)
    Write-Host "[..] $Mensaje"
}

function Write-Ok {
    param([Parameter(Mandatory = $true, Position = 0)][string]$Mensaje)
    Write-Host "[OK] $Mensaje"
}

function Write-Aviso {
    param([Parameter(Mandatory = $true, Position = 0)][string]$Mensaje)
    Write-Warning $Mensaje
}

function Write-Fallo {
    param([Parameter(Mandatory = $true, Position = 0)][string]$Mensaje)
    Write-Host "[ERROR] $Mensaje" -ForegroundColor Red
}

# Termina el proceso con un código distinto de cero. Se usa directamente en vez
# de `throw` para que el código de salida sea predecible para quien llame desde
# un CI o desde otro script.
function Stop-ConError {
    param(
        [Parameter(Mandatory = $true, Position = 0)][string]$Mensaje,
        [int]$Codigo = 1
    )
    Write-Fallo $Mensaje
    exit $Codigo
}

# ── Rutas ─────────────────────────────────────────────────────────────────────
# Construye una ruta dentro del repositorio con el separador correcto, sin que
# quien llama tenga que pensar en barras. Get-RepoPath 'apps','api-java'
function Get-RepoPath {
    param([Parameter(Mandatory = $true, Position = 0)][string[]]$Segmentos)
    $ruta = $script:SerenityRaiz
    foreach ($segmento in $Segmentos) {
        $ruta = Join-Path $ruta $segmento
    }
    return $ruta
}

# Ruta relativa al repositorio, para los mensajes. Usar la ruta absoluta en un
# mensaje de error lo hace difícil de leer y revela la carpeta de cada uno.
function Get-Relativa {
    param([Parameter(Mandatory = $true, Position = 0)][string]$Ruta)
    $completa = (Resolve-Path -LiteralPath $Ruta -ErrorAction SilentlyContinue)
    if ($null -eq $completa) { return $Ruta }
    $raiz = $script:SerenityRaiz.TrimEnd('\') + '\'
    $texto = $completa.Path
    if ($texto.StartsWith($raiz, [System.StringComparison]::OrdinalIgnoreCase)) {
        return $texto.Substring($raiz.Length)
    }
    return $texto
}

# ── Ejecución de programas externos ───────────────────────────────────────────
# Ejecuta un programa externo y comprueba su código de salida.
#
# Los argumentos van como lista, no como una cadena que se trocea: así las rutas
# con espacios (muy comunes en Windows, por ejemplo `C:\Archivos de programa`)
# llegan enteras al programa.
#
# Devuelve el código de salida; si `-Obligatorio` (por defecto) y no es cero,
# termina el script. Se devuelve el código en vez de lanzar excepción para que
# un script pueda decidir seguir con un fallo no crítico.
function Invoke-Programa {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true, Position = 0)][string]$Programa,
        [Parameter(Position = 1)][string[]]$Argumentos = @(),
        [string]$Directorio,
        [switch]$Opcional
    )

    $comando = Get-Command -Name $Programa -ErrorAction SilentlyContinue
    if ($null -eq $comando) {
        if ($Opcional) { return 127 }
        Stop-ConError "No se encuentra '$Programa' en el PATH."
    }

    if (-not [string]::IsNullOrEmpty($Directorio)) {
        if (-not (Test-Path -LiteralPath $Directorio)) {
            Stop-ConError "No existe el directorio: $Directorio"
        }
        Push-Location -LiteralPath $Directorio
    }

    # Relajado a propósito durante la llamada externa. En Windows PowerShell
    # 5.1, con 'Stop' y la salida del script redirigida, cada línea que un
    # programa externo escribe en stderr se convierte en un registro de error y
    # aborta el script. cargo, npm y Maven escriben su progreso normal en
    # stderr, así que sin esto el primer build fallaría sin motivo. El código de
    # salida se comprueba justo después, que es donde de verdad se decide.
    $preferenciaAnterior = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        # El reinicio es imprescindible: $LASTEXITCODE conserva el valor del
        # último programa externo ejecutado, así que sin esto un fallo se puede
        # confundir con el éxito de una llamada anterior.
        $global:LASTEXITCODE = 0
        & $comando.Source @Argumentos
        $codigo = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $preferenciaAnterior
        if (-not [string]::IsNullOrEmpty($Directorio)) { Pop-Location }
    }

    if ($codigo -ne 0 -and -not $Opcional) {
        Stop-ConError "'$Programa' terminó con código $codigo."
    }
    return $codigo
}

# ── Comprobación de dependencias ──────────────────────────────────────────────
# Comprueba que una herramienta existe y, si no, dice exactamente qué instalar.
# Se llama antes de hacer nada, no a mitad: un script que falla en el paso 4 de
# 6 deja el árbol a medias.
function Assert-Dependencia {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true, Position = 0)][string]$Programa,
        [Parameter(Mandatory = $true, Position = 1)][string]$ComoInstalarlo
    )
    if ($null -eq (Get-Command -Name $Programa -ErrorAction SilentlyContinue)) {
        Stop-ConError "Falta '$Programa'. Cómo instalarlo: $ComoInstalarlo"
    }
}

# Devuelve la versión de una herramienta, o $null si no está. Se usa en los
# mensajes de diagnóstico, nunca como comprobación (para eso está Assert-).
function Get-VersionHerramienta {
    param(
        [Parameter(Mandatory = $true, Position = 0)][string]$Programa,
        [string[]]$Argumentos = @('--version')
    )
    $comando = Get-Command -Name $Programa -ErrorAction SilentlyContinue
    if ($null -eq $comando) { return $null }
    $preferenciaAnterior = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        # El 2>&1 es necesario: algunas herramientas escriben su versión en
        # stderr (java -version, por ejemplo).
        $salida = & $comando.Source @Argumentos 2>&1 | Select-Object -First 1
        return "$salida".Trim()
    }
    catch {
        return $null
    }
    finally {
        $ErrorActionPreference = $preferenciaAnterior
    }
}

# Comprueba una versión mínima "X.Y". No compara cadenas: trocea y compara
# números, que es donde `10.2` y `9.9` se ordenan mal si se comparan como texto.
function Test-VersionMinima {
    param(
        [Parameter(Mandatory = $true, Position = 0)][string]$Version,
        [Parameter(Mandatory = $true, Position = 1)][string]$Minima
    )
    $partes = @($Version -split '\.' | ForEach-Object { ($_ -replace '[^0-9].*$', '') })
    $minimas = @($Minima -split '\.')
    for ($i = 0; $i -lt $minimas.Count; $i++) {
        $tenemos = 0
        if ($i -lt $partes.Count) { [void][int]::TryParse($partes[$i], [ref]$tenemos) }
        $quieren = 0
        [void][int]::TryParse($minimas[$i], [ref]$quieren)
        if ($tenemos -gt $quieren) { return $true }
        if ($tenemos -lt $quieren) { return $false }
    }
    return $true
}

# Extrae el primer número de versión que aparezca en una cadena. `mvn -v` o
# `node -v` mezclan texto y número, y cada uno en un formato distinto.
function Get-NumeroVersion {
    param([Parameter(Mandatory = $true, Position = 0)][string]$Texto)
    $m = [regex]::Match($Texto, '(\d+)\.(\d+)(?:\.(\d+))?')
    if (-not $m.Success) { return $null }
    return $m.Value
}

# ── Maven ─────────────────────────────────────────────────────────────────────
# Maven primero del wrapper del proyecto (que fija la versión y no depende de lo
# que cada uno tenga instalado) y, si no existe, del PATH.
function Get-Maven {
    $wrapper = Join-Path $script:SerenityApi 'mvnw.cmd'
    if (Test-Path -LiteralPath $wrapper) { return $wrapper }
    $comando = Get-Command -Name 'mvn' -ErrorAction SilentlyContinue
    if ($null -ne $comando) { return $comando.Source }
    return $null
}

# ── Python ────────────────────────────────────────────────────────────────────
# En Windows conviven `python`, el lanzador `py` y el alias de la Microsoft
# Store, que cuando Python no está instalado abre la tienda en vez de fallar.
# Se prueban por ese orden y se comprueba que responden de verdad.
function Get-Python {
    $personalizado = $env:SERENITY_PYTHON
    $candidatos = @()
    if (-not [string]::IsNullOrEmpty($personalizado)) { $candidatos += $personalizado }
    $candidatos += @('python', 'python3', 'py')

    foreach ($candidato in $candidatos) {
        $comando = Get-Command -Name $candidato -ErrorAction SilentlyContinue
        if ($null -eq $comando) { continue }
        $preferenciaAnterior = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            # `python --version` escribía en stderr hasta Python 3.4 y algunas
            # variantes lo siguen haciendo; de ahí el 2>&1.
            $salida = & $comando.Source --version 2>&1 | Out-String
            if ($salida -match 'Python\s+(\d+\.\d+)') {
                return [pscustomobject]@{ Ruta = $comando.Source; Version = $Matches[1] }
            }
        }
        catch { continue }
        finally { $ErrorActionPreference = $preferenciaAnterior }
    }
    return $null
}

# ── Cargo ─────────────────────────────────────────────────────────────────────
# rustup instala cargo en %USERPROFILE%\.cargo\bin y normalmente ya está en el
# PATH, pero si se instaló en esta misma sesión de consola todavía no lo está.
function Get-Cargo {
    $comando = Get-Command -Name 'cargo' -ErrorAction SilentlyContinue
    if ($null -ne $comando) { return $comando.Source }
    $convencional = Join-Path $env:USERPROFILE '.cargo\bin\cargo.exe'
    if (Test-Path -LiteralPath $convencional) { return $convencional }
    return $null
}

# ── Variables de entorno ──────────────────────────────────────────────────────
# Equivalente a `VAR=valor comando` de bash, que en PowerShell no existe. Fija
# la variable, ejecuta el bloque y la devuelve a su valor anterior, incluso si
# el bloque falla, para que un script no contamine a los siguientes.
function Invoke-ConEntorno {
    param(
        [Parameter(Mandatory = $true, Position = 0)][hashtable]$Variables,
        [Parameter(Mandatory = $true, Position = 1)][scriptblock]$Bloque
    )
    $anteriores = @{}
    foreach ($nombre in $Variables.Keys) {
        $anteriores[$nombre] = [Environment]::GetEnvironmentVariable($nombre)
    }
    try {
        foreach ($nombre in $Variables.Keys) {
            [Environment]::SetEnvironmentVariable($nombre, [string]$Variables[$nombre], 'Process')
        }
        & $Bloque
    }
    finally {
        foreach ($nombre in $anteriores.Keys) {
            [Environment]::SetEnvironmentVariable($nombre, $anteriores[$nombre], 'Process')
        }
    }
}

# ── Node y npm ────────────────────────────────────────────────────────────────
# Comprueba que hay Node y que es suficientemente nuevo. El Makefile pide Node 22
# para la SPA; se avisa sin cortar si es menor, porque un Node algo más viejo
# suele funcionar y un fallo aquí sería más molesto que útil.
function Assert-Node {
    [CmdletBinding()]
    param([string]$Minima = '22')

    Assert-Dependencia 'node' 'Instala Node LTS desde https://nodejs.org/ (o con `winget install OpenJS.NodeJS.LTS`).'
    Assert-Dependencia 'npm' 'Viene con Node. Si no está, reinstala Node marcando la opción de npm.'

    $version = Get-NumeroVersion (Get-VersionHerramienta 'node')
    if ($null -eq $version) {
        Write-Aviso 'No se pudo averiguar la versión de Node.'
    }
    elseif (-not (Test-VersionMinima -Version $version -Minima $Minima)) {
        Write-Aviso "Node $version es anterior a $Minima. Puede que la SPA no compile."
    }
}

# Ejecuta npm dentro de un directorio del proyecto.
#
# npm en Windows es `npm.cmd`, un script por lotes: hay que invocarlo con su
# extensión resuelta (Get-Command lo hace) y comprobar $LASTEXITCODE igual que
# con cualquier otro programa.
function Invoke-Npm {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true, Position = 0)][string[]]$Argumentos,
        [Parameter(Mandatory = $true, Position = 1)][string]$Directorio,
        [switch]$Opcional
    )
    return Invoke-Programa -Programa 'npm' -Argumentos $Argumentos -Directorio $Directorio -Opcional:$Opcional
}

# Comprueba que las dependencias de un paquete npm están instaladas. `npm ci`
# falla de forma poco clara si no hay lockfile, y `npm test` falla de forma
# todavía peor si no hay node_modules: los dos casos se detectan aquí.
function Assert-DependenciasNpm {
    param([Parameter(Mandatory = $true, Position = 0)][string]$Directorio)

    $lock = Join-Path $Directorio 'package-lock.json'
    if (-not (Test-Path -LiteralPath $lock)) {
        Stop-ConError "Falta package-lock.json en $(Get-Relativa $Directorio). Sin lockfile no hay instalación reproducible."
    }
    $modulos = Join-Path $Directorio 'node_modules'
    if (-not (Test-Path -LiteralPath $modulos)) {
        Stop-ConError "Faltan las dependencias de $(Get-Relativa $Directorio). Instálalas: scripts\web-install.ps1"
    }
}
