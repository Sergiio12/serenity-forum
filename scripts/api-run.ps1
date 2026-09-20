<#
.SYNOPSIS
    Arranca la API en local.

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/api-run.sh`, que compila contra el
    bundle offline y lanza `java -jar`. Aquí se usa `mvn spring-boot:run`, que es
    lo que ya se hace a mano en Windows: compila lo que haga falta y arranca la
    aplicación con el perfil de desarrollo.

.PARAMETER Puerto
    Puerto HTTP. Por defecto 8080, el mismo que usa el Makefile.

.PARAMETER Perfil
    Perfil de Spring activo. Por defecto no se fija ninguno y manda
    application.yml.

.PARAMETER Jar
    Arranca el JAR de `target/` en vez de `spring-boot:run`. Útil para probar el
    artefacto real; exige haber compilado antes con `api-build.ps1`.

.EXAMPLE
    scripts\api-run.ps1

.EXAMPLE
    scripts\api-run.ps1 -Puerto 9090

.EXAMPLE
    scripts\api-run.ps1 -Jar
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [int]$Puerto = 8080,
    [string]$Perfil,
    [switch]$Jar
)

. "$PSScriptRoot\lib.ps1"

# Un puerto ocupado da un error de Spring largo y poco claro. Comprobarlo antes
# cuesta una línea y el mensaje dice qué proceso lo tiene.
$ocupado = Get-NetTCPConnection -LocalPort $Puerto -State Listen -ErrorAction SilentlyContinue |
           Select-Object -First 1
if ($null -ne $ocupado) {
    $proceso = Get-Process -Id $ocupado.OwningProcess -ErrorAction SilentlyContinue
    $nombre = if ($null -ne $proceso) { $proceso.ProcessName } else { 'desconocido' }
    Stop-ConError "El puerto $Puerto ya lo está usando '$nombre' (PID $($ocupado.OwningProcess)). Usa otro: scripts\api-run.ps1 -Puerto 9090"
}

if ($Jar) {
    $jarRuta = Get-ChildItem -LiteralPath (Join-Path $script:SerenityApi 'target') -Filter '*.jar' -ErrorAction SilentlyContinue |
               Where-Object { $_.Name -notmatch '(sources|javadoc)\.jar$' } |
               Sort-Object LastWriteTime -Descending |
               Select-Object -First 1
    if ($null -eq $jarRuta) {
        Stop-ConError "No hay JAR en target/. Compila antes: scripts\api-build.ps1"
    }

    Write-Info "Arrancando $($jarRuta.Name) en el puerto $Puerto…"
    $argumentos = @('-jar', $jarRuta.FullName, "--server.port=$Puerto")
    if (-not [string]::IsNullOrEmpty($Perfil)) { $argumentos += "--spring.profiles.active=$Perfil" }
    Invoke-Programa -Programa 'java' -Argumentos $argumentos
    exit 0
}

$maven = Get-Maven
if ($null -eq $maven) {
    Stop-ConError 'Falta Maven. Instálalo desde https://maven.apache.org/download.cgi y añade su carpeta bin al PATH.'
}

$argumentos = @('spring-boot:run', '-B', '--no-transfer-progress')
$opcionSpring = "--server.port=$Puerto"
if (-not [string]::IsNullOrEmpty($Perfil)) { $opcionSpring += " --spring.profiles.active=$Perfil" }
# Los argumentos de la aplicación van en una sola propiedad, separados por
# espacios dentro de ella: es el formato que espera el plugin de Spring Boot.
$argumentos += "-Dspring-boot.run.arguments=$opcionSpring"

Write-Info "Arrancando la API en http://localhost:$Puerto (Ctrl+C para parar)…"
Invoke-Programa -Programa $maven -Argumentos $argumentos -Directorio $script:SerenityApi
exit 0
