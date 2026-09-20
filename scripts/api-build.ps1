<#
.SYNOPSIS
    Compila la API de Java (apps/api-java).

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/api-build.sh`.

    NO es una traducción de ese script. El de Linux compila con `javac` contra
    un paquete de dependencias descargado aparte (bundle offline), porque la CI
    de entonces no tenía acceso a Maven Central; ese paquete contiene un JDK de
    Linux y une el classpath con ":", y ninguna de las dos cosas vale en
    Windows. Aquí se usa Maven, que es lo que ya hace la CI y lo que resuelve
    las dependencias del pom sin intervención manual.

    Requisito: Maven 3.6+ y JDK 21. Se comprueban antes de compilar.

.PARAMETER Limpiar
    Borra `target/` antes de compilar (`mvn clean package`).

.PARAMETER SinTests
    Por defecto. Se pasa `-DskipTests`. Usar -EjecutarTests para compilarlos.

.PARAMETER EjecutarTests
    Compila y ejecuta también la suite.

.PARAMETER ConEstilo
    No salta Checkstyle. Por defecto el build lo salta (`-Dcheckstyle.skip`) para
    mantener la separación del Makefile: compilar es una cosa y pasar el estilo
    es otra (`api-checkstyle.ps1`). En la CI y en `check.ps1` se ejecutan las
    dos, así que nada se cuela.

.EXAMPLE
    scripts\api-build.ps1

.EXAMPLE
    scripts\api-build.ps1 -Limpiar -ConEstilo
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [switch]$Limpiar,
    [switch]$EjecutarTests,
    [switch]$ConEstilo
)

. "$PSScriptRoot\lib.ps1"

Write-Info 'Compilando la API (Java)…'

# Dependencias, antes de tocar nada.
$maven = Get-Maven
if ($null -eq $maven) {
    Stop-ConError 'Falta Maven. Instálalo desde https://maven.apache.org/download.cgi y añade su carpeta bin al PATH, o ejecuta el proyecto con su wrapper (mvnw.cmd).'
}

# Maven necesita un JDK. Si JAVA_HOME apunta a un sitio que ya no existe, Maven
# falla con un mensaje críptico; mejor detectarlo aquí.
if (-not [string]::IsNullOrEmpty($env:JAVA_HOME)) {
    if (-not (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
        Stop-ConError "JAVA_HOME apunta a '$env:JAVA_HOME', que no contiene bin\java.exe. Corrígelo o déjalo vacío para usar el java del PATH."
    }
}
elseif ($null -eq (Get-Command -Name 'java' -ErrorAction SilentlyContinue)) {
    Stop-ConError 'No hay JDK: no está definido JAVA_HOME ni hay java en el PATH. Instala JDK 21 (por ejemplo Temurin) y define JAVA_HOME.'
}

$argumentos = @()
if ($Limpiar) { $argumentos += 'clean' }
$argumentos += 'package'
if (-not $EjecutarTests) { $argumentos += '-DskipTests' }
if (-not $ConEstilo) { $argumentos += '-Dcheckstyle.skip=true' }
$argumentos += @('-B', '--no-transfer-progress')

# -B y --no-transfer-progress: salida sin color y sin el progreso de descarga,
# que en PowerShell se renderiza como miles de líneas ilegibles.
Invoke-Programa -Programa $maven -Argumentos $argumentos -Directorio $script:SerenityApi

Write-Ok "BUILD OK: $(Get-Relativa (Join-Path $script:SerenityApi 'target'))"
exit 0
