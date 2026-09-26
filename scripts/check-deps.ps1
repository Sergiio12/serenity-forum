<#
.SYNOPSIS
    Diagnóstico de dependencias: qué hay instalado y qué falta.

.DESCRIPTION
    En Linux los `bootstrap-*.sh` DESCARGAN las dependencias. Eso no es
    trasladable a Windows: el bootstrap del proyecto reparte un JDK de Linux, los
    binarios de Zig y ShellCheck para Linux y macOS, y una toolchain de Rust
    elegida con `uname`. Ninguno vale aquí.

    Lo que sí es trasladable es la intención: que nadie empiece a trabajar y
    descubra en el paso cuatro que le falta una herramienta. Este script
    comprueba todo de una vez, dice la versión detectada y, cuando falta algo, el
    comando de instalación concreto.

    Sale con código 0 si todo lo imprescindible está, 1 si falta algo de lo
    imprescindible. Lo opcional (Ruff, Rust) se informa pero no hace fallar.

.PARAMETER Json
    Salida en JSON, para integrarlo en otra herramienta.

.EXAMPLE
    scripts\check-deps.ps1

.EXAMPLE
    scripts\check-deps.ps1 -Json
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [switch]$Json
)

. "$PSScriptRoot\lib.ps1"

function New-Entrada {
    param(
        [string]$Nombre,
        [string]$Version,
        [bool]$Presente,
        [bool]$Imprescindible,
        [string]$Instalacion,
        [string]$Nota = ''
    )
    return [pscustomobject]@{
        herramienta    = $Nombre
        presente       = $Presente
        version        = $Version
        imprescindible = $Imprescindible
        instalacion    = $Instalacion
        nota           = $Nota
    }
}

$resultado = @()

# Node: imprescindible para la SPA y para la suite E2E.
$node = Get-Command -Name 'node' -ErrorAction SilentlyContinue
$resultado += New-Entrada 'node' (Get-NumeroVersion (Get-VersionHerramienta 'node')) ($null -ne $node) $true `
    'winget install OpenJS.NodeJS.LTS  (o https://nodejs.org/)'

# npm viene con Node, pero se comprueba aparte porque hay instalaciones rotas.
$npm = Get-Command -Name 'npm' -ErrorAction SilentlyContinue
$resultado += New-Entrada 'npm' (Get-NumeroVersion (Get-VersionHerramienta 'npm')) ($null -ne $npm) $true `
    'Se instala con Node. Si falta, reinstala Node marcando la opción de npm.'

# Java. Se mira JAVA_HOME primero, que es lo que usa Maven.
$javaRuta = $null
if (-not [string]::IsNullOrEmpty($env:JAVA_HOME)) {
    $candidato = Join-Path $env:JAVA_HOME 'bin\java.exe'
    if (Test-Path -LiteralPath $candidato) { $javaRuta = $candidato }
}
if ($null -eq $javaRuta) {
    $javaCmd = Get-Command -Name 'java' -ErrorAction SilentlyContinue
    if ($null -ne $javaCmd) { $javaRuta = $javaCmd.Source }
}
$javaVersion = $null
if ($null -ne $javaRuta) {
    $salida = & $javaRuta -version 2>&1 | Out-String
    $m = [regex]::Match($salida, '"(\d+)(?:\.(\d+))?')
    if ($m.Success) { $javaVersion = $m.Groups[1].Value }
}
$resultado += New-Entrada 'java' $javaVersion ($null -ne $javaRuta) $true `
    'winget install EclipseAdoptium.Temurin.21.JDK  (el proyecto usa JDK 21)' `
    $(if (-not [string]::IsNullOrEmpty($env:JAVA_HOME)) { "JAVA_HOME=$env:JAVA_HOME" } else { 'JAVA_HOME sin definir; se usa el java del PATH' })

# Maven: imprescindible. El wrapper del proyecto no existe en este repositorio,
# así que no hay red de seguridad.
$maven = Get-Maven
$resultado += New-Entrada 'maven' (Get-NumeroVersion (Get-VersionHerramienta 'mvn')) ($null -ne $maven) $true `
    'winget install Apache.Maven  (o https://maven.apache.org/download.cgi y añade bin al PATH)'

# Python: imprescindible para las herramientas de tools/.
$python = Get-Python
$pythonNota = ''
if ($null -ne $python -and -not (Test-VersionMinima -Version $python.Version -Minima '3.10')) {
    $pythonNota = "Python $($python.Version) es anterior a 3.10, que es lo mínimo que piden las herramientas."
}
$resultado += New-Entrada 'python' $(if ($null -ne $python) { $python.Version } else { $null }) ($null -ne $python) $true `
    'winget install Python.Python.3.12  (marca "add to PATH" si usas el instalador web)' $pythonNota

# Git: no lo llama ningún script, pero sin él no se puede trabajar en el repo.
$git = Get-Command -Name 'git' -ErrorAction SilentlyContinue
$resultado += New-Entrada 'git' (Get-NumeroVersion (Get-VersionHerramienta 'git')) ($null -ne $git) $true `
    'winget install Git.Git'

# Ruff: opcional. tools-lint.ps1 se salta sin él.
$ruff = Get-Command -Name 'ruff' -ErrorAction SilentlyContinue
$resultado += New-Entrada 'ruff' (Get-NumeroVersion (Get-VersionHerramienta 'ruff')) ($null -ne $ruff) $false `
    'python -m pip install ruff' 'Opcional: tools-lint.ps1 se salta si falta.'

# Rust: opcional. Solo lo necesitan los scripts audit-rs-*.
$cargo = Get-Cargo
$resultado += New-Entrada 'cargo' (Get-NumeroVersion (Get-VersionHerramienta 'rustc')) ($null -ne $cargo) $false `
    'winget install Rustlang.Rustup  (y luego: rustup component add clippy rustfmt)' `
    'Opcional: solo para el módulo de auditoría técnica (technical-audit-rs).'

if ($Json) {
    $resultado | ConvertTo-Json -Depth 3
    exit 0
}

Write-Host 'Dependencias del proyecto'
Write-Host ("=" * 60)
$faltanImprescindibles = @()
foreach ($item in $resultado) {
    $etiqueta = if ($item.imprescindible) { 'necesaria ' } else { 'opcional  ' }
    if ($item.presente) {
        Write-Host ("[OK]    {0} {1,-8} {2}" -f $etiqueta, $item.herramienta, $item.version)
    }
    else {
        $marca = if ($item.imprescindible) { '[FALTA]' } else { '[opt.] ' }
        Write-Host ("{0} {1} {2,-8} -- {3}" -f $marca, $etiqueta, $item.herramienta, $item.instalacion)
        if ($item.imprescindible) { $faltanImprescindibles += $item.herramienta }
    }
    if (-not [string]::IsNullOrEmpty($item.nota)) { Write-Host "            $($item.nota)" }
}

Write-Host ''
Write-Host 'No trasladable a Windows (se ejecuta solo en Linux y macOS):'
Write-Host '  zig        el auditor estático tools/guard; el bootstrap solo reparte binarios de Linux y macOS'
Write-Host '  shellcheck lint de los scripts .sh, que en Windows no se ejecutan'
Write-Host '  bundle     el paquete offline de JAR con JDK de Linux (scripts-agent-ai/bootstrap-deps.sh)'

if ($faltanImprescindibles.Count -gt 0) {
    Write-Host ''
    Stop-ConError "Faltan dependencias imprescindibles: $($faltanImprescindibles -join ', ')"
}
Write-Host ''
Write-Ok 'Todas las dependencias imprescindibles están instaladas.'
exit 0
