# ADR 0002 — Lenguajes de las herramientas propias

- **Estado**: aceptada
- **Fecha**: 2026-09-12
- **Decide**: en qué lenguajes se escribe el software de `tools/` y con qué criterios se
  acepta uno nuevo

## Contexto

El proyecto necesitaba tres cosas que no encajan en la aplicación web ni en la API:

1. **Versionado**: mantener la misma versión SemVer en `pom.xml`, `package.json`, el
   lockfile, el CHANGELOG y la insignia del README, y calcular notas de release.
2. **Visor del registro de auditoría**: leer lo que el foro registra (altas, accesos
   fallidos, invitaciones, cambios de configuración) sin desplegar nada ni consultar la
   base de datos a mano, con capacidad de redactar datos personales antes de compartirlo.
3. **Auditoría estática del repositorio**: vigilar en cada pull request que no se cuelan
   secretos, credenciales literales, migraciones destructivas, salidas de depuración,
   pruebas enfocadas, deuda anotada ni ficheros desmesurados.

Se evaluaron cuatro lenguajes: los dos que ya usa el proyecto (Java y TypeScript), Python,
y tres candidatos de sistemas: Rust, C/C++ y Zig. El foro declara en su README que el
proyecto debe poder **construirse y ejecutarse sin sorpresas durante años**, con
dependencias fijadas al detalle; ese es el criterio que pesa más aquí.

## Criterios de aceptación de un lenguaje nuevo

1. **Verificable en el mismo entorno que el resto**: si no se puede compilar y probar de
   forma reproducible (aquí y en la CI), no entra.
2. **Sin dependencias externas** para lo que tenemos que hacer: las herramientas del
   repositorio no pueden ser la puerta por la que entran 300 paquetes de terceros.
3. **Coste de mantenimiento** proporcional al problema. Una herramienta de 500 líneas no
   justifica una cadena de compilación nueva.
4. **Distribución sencilla** para quien colabora: `python3` o un binario único.

## Decisión

| Herramienta | Lenguaje | Motivo |
| ----------- | -------- | ------ |
| `tools/versioning` | **Python 3 (stdlib)** | Lee y escribe XML, JSON y Markdown, habla con Git y ordena texto; todo está en la biblioteca estándar. Se ejecuta sin instalar nada y cualquiera lo lee. |
| `tools/audit-viewer` | **Python 3 (stdlib + Tkinter)** | El mismo motivo, más una interfaz de escritorio que ya viene con Python en Windows, macOS y Linux. Sin dependencias gráficas que instalar. |
| `tools/guard` | **Zig** | Recorre el árbol de ficheros y aplica patrones a decenas de millas de líneas: es trabajo de sistemas. Zig produce **un binario único sin runtime**, compila cruzado y su compilador se instala desde PyPI (mismo canal que ya usa `tools/`), así que no añade una cadena de herramientas nueva. |

Los tres comparten una regla: **pruebas propias** (`python3 -m unittest`, `zig build test`
y una prueba de oro de la salida del auditor) y una CLI con códigos de salida
distinguibles (0 correcto, 1 hallazgos, 2 uso incorrecto), para que se puedan encadenar en
la CI y en el `Makefile`.

## Alternativas consideradas

| Lenguaje | Por qué no (hoy) |
| -------- | ---------------- |
| **Rust** | El mejor candidato técnico para el auditor, pero añade `rustup` y el ecosistema de *crates* a un proyecto que se caracteriza por no depender de repositorios de terceros, y obliga a mantener dos cadenas de compilación para herramientas pequeñas. Queda **aplazado, no descartado**: la interfaz del auditor (CLI, `--format text\|json\|github`, códigos de salida, `.guard`) es independiente del lenguaje, así que la reescritura es un cambio local el día que haga falta análisis sintáctico de verdad (AST) en lugar de patrones. |
| **C / C++** | Mismo coste de cadena de compilación y gestión manual de memoria en código que lee ficheros de terceros: precisamente el tipo de superficie donde aparecen fallos silenciosos. No aporta nada que Zig no dé, con más herramientas que aprender. |
| **Java** | Ya está en el proyecto, pero arrancar una JVM para recorrer un árbol de ficheros en un *hook* de commit es desproporcionado, y el visor de auditoría necesita una GUI de escritorio que Java no trae de serie. |
| **Node/TypeScript** | Necesita `node_modules` para cualquier cosa seria (y las herramientas se niegan a depender de paquetes): la ventaja de compartir lenguaje con la SPA no compensa el peso. |

## Consecuencias

- `scripts-agent-ai/bootstrap-tools.sh` instala en un entorno virtual aislado lo único que hace
  falta descargar: el compilador de Zig (rueda de PyPI) y Ruff para el estilo de Python.
  Todo lo demás es biblioteca estándar.
- El auditor en Zig no puede usar paquetes: si una necesidad no cabe en la biblioteca
  estándar, se replantea la regla, no se añade una dependencia.
- La decisión de Rust se revisa si aparece una necesidad real de análisis sintáctico; la
  de C/C++ no se espera revisar.
