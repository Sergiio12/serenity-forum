<#
.SYNOPSIS
    Genera el instalador de Windows (.exe) de la aplicación de escritorio de la auditoría técnica.

.DESCRIPTION
    Construye un instalador profesional con las herramientas del propio JDK:

      1. `mvn package` deja el JAR ejecutable (technical-audit-rs\desktop\target).
      2. `jlink` recorta un runtime Java con solo los módulos que usa la aplicación
         (java.base, java.desktop, java.net.http y los proveedores de TLS), así el
         usuario final NO necesita tener Java instalado y el instalador pesa ~40 MB
         en vez de los ~300 MB de un JDK completo.
      3. `jpackage --type exe` envuelve el JAR y ese runtime en un instalador MSI
         dentro de un .exe: entrada en «Aplicaciones instaladas», acceso en el menú
         Inicio, icono propio, licencia, desinstalador y actualización en sitio
         (el UUID de actualización es fijo: instalar una versión nueva sustituye a
         la anterior en vez de duplicarla).

    No se puede ejecutar desde Linux ni macOS: jpackage solo produce instaladores
    para el sistema donde corre. El trabajo `instalador-windows` de
    .github\workflows\release.yml lanza este mismo script en un runner Windows y
    adjunta el .exe a cada release.

    Firma de código: el script no firma. Sin firma Authenticode, SmartScreen
    muestra «editor desconocido» la primera vez; cuando haya certificado, se firma
    el .exe resultante con signtool (véase el README del módulo).

.PARAMETER Salida
    Carpeta donde dejar el instalador. Por defecto technical-audit-rs\desktop\target\installer.

.PARAMETER Tipo
    exe (por defecto), msi, o app-image: solo la carpeta de la aplicación con su
    runtime, sin instalador; no necesita WiX y sirve para probar el empaquetado.

.PARAMETER SinBuild
    No vuelve a compilar: usa el JAR que ya hay en target.

.EXAMPLE
    scripts\audit-desktop-installer.ps1

.EXAMPLE
    scripts\audit-desktop-installer.ps1 -Salida C:\entregas

.NOTES
    Requisitos: Windows 10/11 x64, JDK 21 completo (con jlink y jpackage; el de
    Temurin o Microsoft valen), Maven, y WiX Toolset 3.x en el PATH (jpackage lo
    usa para construir el MSI): https://github.com/wixtoolset/wix3/releases
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Salida,
    [ValidateSet('exe', 'msi', 'app-image')]
    [string]$Tipo = 'exe',
    [switch]$SinBuild
)

. "$PSScriptRoot\lib.ps1"

if ($env:OS -ne 'Windows_NT') {
    Stop-ConError 'jpackage solo genera instaladores para el sistema donde corre: este script hay que lanzarlo en Windows.'
}

$directorio = Join-Path $script:SerenityAuditoria 'desktop'
$empaquetado = Join-Path $directorio 'packaging'
$destino = Join-Path (Join-Path $directorio 'target') 'installer'
if (-not [string]::IsNullOrEmpty($Salida)) { $destino = $Salida }

# ── Herramientas ─────────────────────────────────────────────────────────────
foreach ($herramienta in @('java', 'jlink', 'jpackage')) {
    if ($null -eq (Get-Command -Name $herramienta -ErrorAction SilentlyContinue)) {
        Stop-ConError "Falta '$herramienta' en el PATH. Hace falta un JDK 21 completo (por ejemplo Temurin: https://adoptium.net/) — un JRE no trae jlink ni jpackage."
    }
}
$versionJava = (& java -version 2>&1 | Select-Object -First 1) -replace '.*"([0-9]+)[.".].*', '$1'
if ([int]$versionJava -lt 21) {
    Stop-ConError "Se necesita JDK 21 o superior; el java del PATH es la versión $versionJava."
}
if ($Tipo -ne 'app-image' -and $null -eq (Get-Command -Name 'candle.exe' -ErrorAction SilentlyContinue)) {
    Stop-ConError 'Falta WiX Toolset 3.x (candle.exe/light.exe) en el PATH. jpackage lo necesita para el MSI: https://github.com/wixtoolset/wix3/releases'
}

# ── 1. JAR ───────────────────────────────────────────────────────────────────
if (-not $SinBuild) {
    & (Join-Path $PSScriptRoot 'audit-desktop-build.ps1')
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
[xml]$pom = Get-Content -LiteralPath (Join-Path $directorio 'pom.xml') -Encoding UTF8
$versionModulo = $pom.project.version
$jar = Join-Path (Join-Path $directorio 'target') "audit-desktop-$versionModulo.jar"
if (-not (Test-Path -LiteralPath $jar)) {
    Stop-ConError "No existe $jar. Ejecuta scripts\audit-desktop-build.ps1 primero."
}

# ── 2. Runtime recortado ─────────────────────────────────────────────────────
$trabajo = Join-Path (Join-Path $directorio 'target') 'jpackage'
if (Test-Path -LiteralPath $trabajo) { Remove-Item -LiteralPath $trabajo -Recurse -Force }
$entrada = Join-Path $trabajo 'input'
$runtime = Join-Path $trabajo 'runtime'
New-Item -ItemType Directory -Path $entrada -Force | Out-Null
Copy-Item -LiteralPath $jar -Destination $entrada

Write-Info 'jlink: runtime Java mínimo (java.base, java.desktop, java.net.http, TLS)…'
# jdk.crypto.ec: curvas elípticas para TLS 1.3 contra un servicio https.
# jdk.localedata: formato de fechas/números fuera del locale inglés.
Invoke-Programa -Programa 'jlink' -Argumentos @(
    '--add-modules', 'java.base,java.desktop,java.net.http,jdk.crypto.ec,jdk.localedata',
    '--include-locales', 'es,en',
    '--strip-debug', '--no-header-files', '--no-man-pages', '--compress', 'zip-6',
    '--output', $runtime
)

# ── 3. Instalador ────────────────────────────────────────────────────────────
New-Item -ItemType Directory -Path $destino -Force | Out-Null
$licencia = Join-Path $script:SerenityRaiz 'LICENSE'
$icono = Join-Path $empaquetado 'icon.ico'
# La versión del instalador es la del proyecto (la de la release), no la del pom
# del módulo: así «Serenity Auditoria 2.55.0» en Aplicaciones instaladas coincide
# con la etiqueta v2.55.0. Windows Installer solo admite x.y.z numérico, de modo
# que un sufijo de preversión (2.55.0-rc.1) se recorta.
[xml]$pomProyecto = Get-Content -LiteralPath (Join-Path $script:SerenityApi 'pom.xml') -Encoding UTF8
$versionApp = ($pomProyecto.project.version -replace '[^0-9.].*$', '')

Write-Info "jpackage: $Tipo de Serenity Auditoría $versionApp…"
$argumentos = @(
    '--type', $Tipo,
    '--name', 'Serenity Auditoria',
    '--app-version', $versionApp,
    '--vendor', 'Serenity',
    '--description', 'Auditoria tecnica del foro Serenity: explorador de incidentes y metricas',
    '--copyright', 'Serenity. Licencia AGPL-3.0.',
    '--icon', $icono,
    '--input', $entrada,
    '--main-jar', (Split-Path -Leaf $jar),
    '--main-class', 'com.serenity.audit.desktop.Main',
    '--runtime-image', $runtime,
    '--java-options', '-Dfile.encoding=UTF-8',
    '--java-options', '-Dsun.java2d.uiScale.enabled=true',
    '--dest', $destino
)
if ($Tipo -ne 'app-image') {
    # Opciones que jpackage solo admite en instaladores (no en app-image).
    # El UUID de actualización es fijo a propósito: Windows Installer lo usa para
    # reconocer que una versión nueva sustituye a la anterior. No cambiarlo nunca.
    $argumentos += @(
        '--license-file', $licencia,
        '--about-url', 'https://github.com/Sergiio12/serenity-forum',
        '--win-menu',
        '--win-menu-group', 'Serenity',
        '--win-shortcut-prompt',
        '--win-dir-chooser',
        '--win-help-url', 'https://github.com/Sergiio12/serenity-forum/blob/desarrollo/technical-audit-rs/README.md',
        '--win-upgrade-uuid', '7e2f3a1c-5b8d-4c6e-9f0a-2d4b6c8e0a13'
    )
}
Invoke-Programa -Programa 'jpackage' -Argumentos $argumentos -Directorio $trabajo

if ($Tipo -eq 'app-image') {
    Write-Ok "IMAGEN OK -> $destino\Serenity Auditoria (carpeta portátil; el lanzador está en su raíz)"
    exit 0
}
$exe = Get-ChildItem -LiteralPath $destino -Filter "*.$Tipo" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($null -eq $exe) {
    Stop-ConError "jpackage terminó pero no hay ningún .$Tipo en $destino."
}
$tamano = [math]::Round($exe.Length / 1048576, 1)
$hash = (Get-FileHash -LiteralPath $exe.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $($exe.Name)" | Set-Content -LiteralPath "$($exe.FullName).sha256" -Encoding ASCII
Write-Ok "INSTALADOR OK -> $($exe.FullName) ($tamano MB)"
Write-Host "SHA-256: $hash"
Write-Host 'Sin firma Authenticode: SmartScreen avisara de editor desconocido la primera vez.'
exit 0
