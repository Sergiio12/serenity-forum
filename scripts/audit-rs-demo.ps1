<#
.SYNOPSIS
    Dibuja el cuadro de mando de ejemplo del módulo de auditoría técnica.

.DESCRIPTION
    Equivalente en Windows de `scripts-agent-ai/audit-rs-demo.sh`. No necesita
    base de datos, puerto ni servicio arrancado: compone un lienzo con datos
    inventados, marcados como tales en la propia cabecera, y lo vuelca.

.PARAMETER Ansi
    Salida con color. Por defecto es texto plano, que es lo que se puede
    redirigir a un fichero y leer en cualquier editor.

.NOTES
    En la consola clásica de Windows (conhost) los códigos ANSI de color solo se
    interpretan en Windows 10 a partir de la actualización 1511; en Windows
    Terminal y en PowerShell 7 funcionan siempre. Sin -Ansi no hay ningún riesgo.

.EXAMPLE
    scripts\audit-rs-demo.ps1

.EXAMPLE
    scripts\audit-rs-demo.ps1 -Ansi
#>
#Requires -Version 5.1
[CmdletBinding()]
param(
    [switch]$Ansi
)

. "$PSScriptRoot\lib.ps1"

$cargo = Get-Cargo
if ($null -eq $cargo) {
    Stop-ConError 'Falta la toolchain de Rust. Instálala con rustup: https://rustup.rs/'
}

$argumentos = @('run', '--quiet', '--example', 'demo', '--')
if ($Ansi) { $argumentos += '--ansi' }

Invoke-Programa -Programa $cargo -Argumentos $argumentos -Directorio $script:SerenityAuditoria
exit 0
