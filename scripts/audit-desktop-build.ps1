<#
.SYNOPSIS
    Compila la aplicación de escritorio de la auditoría técnica (Java 21 + Swing).

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/audit-desktop-build.sh`.

    El de Linux invoca javac del bundle offline sin classpath (la aplicación solo
    usa módulos del JDK). Aquí se usa Maven con el pom del módulo, que declara las
    mismas opciones (`--release 21`, `-Xlint:all -Werror`) y deja un JAR
    ejecutable en technical-audit-rs\desktop\target.

.EXAMPLE
    scripts\audit-desktop-build.ps1
#>
#Requires -Version 5.1
[CmdletBinding()]
param()

. "$PSScriptRoot\lib.ps1"

$maven = Get-Maven
if ($null -eq $maven) {
    Stop-ConError 'Falta Maven. Instálalo desde https://maven.apache.org/download.cgi y añade su carpeta bin al PATH.'
}

$directorio = Join-Path $script:SerenityAuditoria 'desktop'
Write-Info 'Compilando la aplicación de escritorio (technical-audit-rs\desktop)…'
# -Dcheckstyle.skip: el estilo tiene su propio script; aquí solo se compila.
Invoke-Programa -Programa $maven -Argumentos @(
    'package', '-B', '--no-transfer-progress', '-DskipTests', '-Dcheckstyle.skip=true'
) -Directorio $directorio
Write-Ok 'BUILD OK -> technical-audit-rs\desktop\target\audit-desktop-0.1.0.jar'
exit 0
