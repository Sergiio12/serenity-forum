#!/usr/bin/env python3
"""Puerta estática de los scripts de PowerShell (`scripts/*.ps1`).

Escribe PowerShell desde Linux tiene un problema: no se puede ejecutar lo que se
escribe. Esta puerta cubre lo que sí se puede comprobar sin intérprete, y cada
uno de los cuatro chequeos existe porque algo concreto se rompió o se habría
roto sin él:

1. SINTAXIS, con la gramática real de PowerShell (`tree-sitter-powershell`), no
   con heurísticas propias. Detecta lo que detectaría el intérprete al cargar el
   fichero. Se comprueba que la gramática tiene dientes: si no encuentra errores
   en un fragmento deliberadamente roto, el chequeo no vale nada y la puerta
   falla.

2. VARIABLES AUTOMÁTICAS. `$Host` es de solo lectura y declarar
   `param([string]$Host)` hace que el script reviente al cargarse, no al usar el
   parámetro. Leer una variable automática es legítimo; escribir sobre ella no.

3. BOM UTF-8. Sin esos tres bytes, Windows PowerShell 5.1 lee el fichero como
   ANSI y las tildes de los mensajes salen ilegibles.

4. CONVENCIONES. `#Requires -Version 5.1` en todos, y que todos carguen
   `lib.ps1`, para que un script nuevo no entre saltándose la biblioteca.

Lo que NO cubre, dicho claro: nada de esto ejecuta los scripts. Los errores de
ejecución (un cmdlet inexistente, un tipo mal escrito, una ruta que no existe en
la máquina de destino) solo los detecta `scripts/selftest.ps1` en Windows.

Uso:  python3 scripts-agent-ai/ps1-verificar.py
Necesita: pip install tree-sitter tree-sitter-powershell
"""

import pathlib
import re
import sys

import tree_sitter_powershell as tsp
from tree_sitter import Language, Parser

RAIZ = pathlib.Path(__file__).resolve().parent.parent
SCRIPTS = RAIZ / "scripts"

PARSER = Parser(Language(tsp.language()))

# Variables automáticas de PowerShell. Son de solo lectura salvo LASTEXITCODE,
# que el propio intérprete escribe y que se reinicia a propósito antes de cada
# llamada externa.
AUTOMATICAS = {
    "args", "ConsoleFileName", "Error", "Event", "EventArgs", "EventSubscriber",
    "ExecutionContext", "false", "foreach", "HOME", "Host", "input", "IsCoreCLR",
    "IsLinux", "IsMacOS", "IsWindows", "Matches", "MyInvocation",
    "NestedPromptLevel", "null", "PID", "PROFILE", "PSBoundParameters",
    "PSCmdlet", "PSCommandPath", "PSCulture", "PSDebugContext", "PSHOME",
    "PSItem", "PSScriptRoot", "PSSenderInfo", "PSStyle", "PSUICulture",
    "PSVersionTable", "PWD", "ShellId", "StackTrace", "switch", "this", "true",
}
ESCRIBIBLES = {"LASTEXITCODE"}

RE_ASIGNACION = re.compile(r"(?m)^\s*(?:\[[^\]]+\]\s*)?\$([A-Za-z_]\w*)\s*(?:=|\+=|-=)")
RE_PARAMETRO = re.compile(r"\[[^\]]+\]\s*\$([A-Za-z_]\w*)")
RE_AMBITO = re.compile(r"\$(global|script|local|env):([A-Za-z_]\w*)\s*=")

# Fragmentos que la gramática DEBE rechazar. Si alguno pasa, el chequeo de
# sintaxis se ha quedado ciego y no se puede confiar en el resto.
MUESTRAS_ROTAS = {
    "param sin cerrar": "[CmdletBinding()]\nparam(\n    [string]$Nombre\nWrite-Host 'x'\n",
    "llave sin cerrar": "function T {\n    if ($x -eq 1) {\n        Write-Host 'x'\n",
    "cadena sin cerrar": "$s = 'cadena sin terminar\nWrite-Host $s\n",
    "foreach sin paréntesis": "foreach $i in $l { Write-Host $i }\n",
}


def nodos_error(arbol, lineas):
    """Nodos ERROR y MISSING del árbol, con su número de línea."""
    encontrados = []
    pila = [arbol.root_node]
    while pila:
        nodo = pila.pop()
        if nodo.type == "ERROR" or nodo.is_missing:
            numero = nodo.start_point[0] + 1
            texto = lineas[numero - 1].strip() if numero <= len(lineas) else ""
            encontrados.append((numero, nodo.type, texto[:80]))
        pila.extend(nodo.children)
    return encontrados


def gramatica_tiene_dientes():
    """Comprueba que el analizador detecta errores en muestras rotas."""
    for nombre, muestra in MUESTRAS_ROTAS.items():
        arbol = PARSER.parse(muestra.encode("utf-8"))
        if not nodos_error(arbol, muestra.splitlines()):
            print(f"  [FALLO] la gramática no detecta: {nombre}")
            return False
    return True


def comprobar_sintaxis(fichero, datos, texto):
    arbol = PARSER.parse(datos)
    return nodos_error(arbol, texto.splitlines())


def comprobar_variables(fichero, texto):
    """Escrituras sobre variables automáticas, que revientan al cargar."""
    problemas = []
    for regex in (RE_ASIGNACION, RE_PARAMETRO):
        for coincidencia in regex.finditer(texto):
            nombre = coincidencia.group(1)
            if nombre in AUTOMATICAS and nombre not in ESCRIBIBLES:
                problemas.append(f"escritura sobre ${nombre}")
    for coincidencia in RE_AMBITO.finditer(texto):
        ambito, nombre = coincidencia.groups()
        if ambito != "env" and nombre in AUTOMATICAS and nombre not in ESCRIBIBLES:
            problemas.append(f"escritura sobre ${ambito}:{nombre}")
    return sorted(set(problemas))


def main():
    ficheros = sorted(SCRIPTS.glob("*.ps1"))
    if not ficheros:
        print("No hay ningún .ps1 que comprobar.")
        return 1

    print("Comprobando que el analizador detecta errores conocidos…")
    if not gramatica_tiene_dientes():
        print("El analizador no es fiable: no se puede validar nada.")
        return 1
    print(f"  [OK]    {len(MUESTRAS_ROTAS)} muestras rotas detectadas")
    print()

    total = 0
    for fichero in ficheros:
        datos = fichero.read_bytes()
        texto = datos.decode("utf-8-sig")
        fallos = []

        for numero, tipo, linea in comprobar_sintaxis(fichero, datos, texto):
            fallos.append(f"sintaxis, línea {numero} ({tipo}): {linea}")
        for problema in comprobar_variables(fichero, texto):
            fallos.append(f"variable automática: {problema}")
        if not datos.startswith(b"\xef\xbb\xbf"):
            fallos.append("falta el BOM UTF-8 (las tildes saldrán ilegibles en PowerShell 5.1)")
        if "#Requires" not in texto or not re.search(r"#Requires\s+-Version\s+5\.1", texto):
            fallos.append("falta '#Requires -Version 5.1'")
        if fichero.name != "lib.ps1" and "lib.ps1" not in texto:
            fallos.append("no carga lib.ps1")

        total += len(fallos)
        marca = "OK   " if not fallos else "FALLO"
        print(f"[{marca}] {fichero.name:<24} {len(texto.splitlines()):>4} líneas")
        for fallo in fallos:
            print(f"          {fallo}")

    print()
    print(f"{len(ficheros)} ficheros · {total} problemas")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main())
