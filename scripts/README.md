# Scripts de desarrollo

Aquí viven los scripts que usa **quien desarrolla en Windows**. Son PowerShell
nativo (`.ps1`) y funcionan con el Windows PowerShell 5.1 que viene con
Windows 10; no hace falta instalar PowerShell 7, ni WSL, ni Cygwin, ni Git Bash.

Los scripts de **Linux y macOS** están en [`../scripts-agent-ai/`](../scripts-agent-ai)
(`.sh`). No son una versión antigua de estos: hacen cosas distintas, y en varios
casos cosas que en Windows no se pueden hacer. Se conservan intactos y los usan
la CI y la automatización.

---

## Puesta en marcha en Windows 10

Windows 10 trae la política de ejecución en `Restricted`, que **bloquea todos los
`.ps1`** con el mensaje *"la ejecución de scripts está deshabilitada en este
sistema"*. No es un fallo de estos scripts. Hay dos salidas:

**Opción A — permitirlo para tu usuario** (recomendada, se hace una vez):

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

`RemoteSigned` permite los scripts locales y exige firma a los descargados de
Internet. `CurrentUser` no toca la configuración del resto de usuarios ni
requiere permisos de administrador.

**Opción B — sin cambiar nada**, invocando cada script así:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\check.ps1
```

Desde la raíz del repositorio:

```powershell
# 0. Qué falta por instalar (no modifica nada, solo informa)
.\scripts\check-deps.ps1

# 1. Autotest: comprueba que esta capa funciona en ESTE Windows
.\scripts\selftest.ps1

# 2. Verificación completa del proyecto (equivalente a `make check`)
.\scripts\check.ps1

# Día a día
.\scripts\dev.ps1              # API en :8080 y SPA en :4200, en dos ventanas
.\scripts\dev-stop.ps1         # las para y deja libres los dos puertos
```

`dev.ps1` comprueba puertos y dependencias antes de abrir nada, espera a que la
API responda en `/api/health` y la SPA en su raíz, y entonces dice dónde está
cada mitad. Con `-Consola` las arranca en esta misma consola (Ctrl+C para las
dos); con `-Navegador` abre la SPA; con `-SoloApi` o `-SoloWeb` arranca una. Si
prefieres dos consolas propias, `api-run.ps1` y `web-start.ps1` siguen siendo
los scripts de cada mitad y hacen exactamente lo mismo.

El catálogo completo: `.\scripts\help.ps1`. La ayuda de cada script:
`Get-Help .\scripts\api-test.ps1 -Detailed`.

---

## Dependencias

| Herramienta | Para qué | Instalación |
|---|---|---|
| **JDK 21** | API de Java | `winget install EclipseAdoptium.Temurin.21.JDK` |
| **Maven 3.6+** | API de Java | `winget install Apache.Maven` |
| **Node 22 LTS** | SPA y suite E2E | `winget install OpenJS.NodeJS.LTS` |
| **Python 3.10+** | herramientas de `tools/` | `winget install Python.Python.3.12` |
| Ruff *(opcional)* | lint de `tools/` | `python -m pip install ruff` |
| Rust 1.88 *(opcional)* | módulo de auditoría técnica | `winget install Rustlang.Rustup` |

`.\scripts\check-deps.ps1` comprueba todo esto de una vez, dice la versión
detectada y da el comando concreto de lo que falta. Con `-Json` lo saca en JSON.

Cada script comprueba sus propias dependencias **antes** de hacer nada y termina
con un mensaje de qué instalar. No hay script que falle a mitad dejando el árbol
a medias por una herramienta que faltaba.

---

## Catálogo

| Script | Qué hace | Depende de | Equivalente |
|---|---|---|---|
| `check.ps1` | todas las puertas, con resumen final | las de cada puerta | `make check` |
| `check-deps.ps1` | diagnóstico de dependencias | ninguna | `bootstrap-*.sh` *(ver abajo)* |
| `selftest.ps1` | autotest de esta capa | ninguna | — |
| `help.ps1` | catálogo, y verifica que existe lo que lista | ninguna | `make help` |
| `api-build.ps1` | compila la API | JDK, Maven | `api-build.sh` |
| `api-test.ps1` | suite de la API (293 tests) | JDK, Maven | `api-test.sh` |
| `api-checkstyle.ps1` | estilo del Java | JDK, Maven | `api-checkstyle.sh` |
| `api-run.ps1` | arranca la API (8080) | JDK, Maven | `api-run.sh` |
| `web-install.ps1` | `npm ci` en la SPA | Node | `make web-install` |
| `web-build.ps1` | build de producción de la SPA | Node | `make web-build` |
| `web-test.ps1` | Jest (395 tests) | Node | `make web-test` |
| `web-lint.ps1` | ESLint | Node | `make web-lint` |
| `web-start.ps1` | servidor de desarrollo (4200) | Node | `make web-start` |
| `dev.ps1` | arranca API y SPA juntas (dos ventanas; `-Consola` para una) | JDK, Maven, Node | `make api-run` + `make web-start` |
| `dev-stop.ps1` | para las dos mitades y libera 8080/4200 | ninguna | — |
| `deps-check.ps1` | política de dependencias sobre `npm audit` | Node, Python | `make deps-check` |
| `tools-test.ps1` | pruebas de los 8 paquetes de `tools/` | Python | `make tools-test` |
| `tools-lint.ps1` | Ruff sobre `tools/` y `.github/scripts` | Python, Ruff | `make tools-lint` |
| `api-surface.ps1` | cruza llamadas del SPA con rutas del backend | Python | `make api-surface` |
| `version-show.ps1` | versión actual | Python | `make version-show` |
| `version-check.ps1` | coherencia en los cinco sitios | Python | `make version-check` |
| `version-next.ps1` | versión siguiente | Python | `make version-next` |
| `audit-rs-build.ps1` | compila el módulo de auditoría | Rust | `audit-rs-build.sh` |
| `audit-rs-test.ps1` | suite del módulo (`--all-targets` y `--doc`) | Rust | `audit-rs-test.sh` |
| `audit-rs-lint.ps1` | Clippy `-D warnings` y rustfmt | Rust + clippy + rustfmt | `audit-rs-lint.sh` |
| `audit-rs-demo.ps1` | cuadro de mando de ejemplo | Rust | `audit-rs-demo.sh` |
| `audit-rs-serve.ps1` | servicio de auditoría (8790) | Rust | `audit-rs-serve.sh` |
| `audit-rs-dashboard.ps1` | cuadro de mando en vivo | Rust + servicio en marcha | `audit-rs-dashboard.sh` |
| `audit-desktop-build.ps1` | compila la aplicación de escritorio de la auditoría | JDK 21, Maven | `audit-desktop-build.sh` |
| `audit-desktop-test.ps1` | pruebas de la aplicación de escritorio (headless) | JDK 21, Maven | `audit-desktop-test.sh` |
| `audit-desktop-lint.ps1` | Checkstyle sobre la aplicación de escritorio | JDK 21, Maven | `audit-desktop-lint.sh` |
| `audit-desktop-run.ps1` | abre la aplicación de escritorio | JDK 21 + servicio en marcha | `audit-desktop-run.sh` |
| `e2e.ps1` | suite Puppeteer | Node, API y SPA en marcha | `make e2e` |
| `clean.ps1` | borra artefactos de build | ninguna | `make clean` |

---

## Dependencias que NO se pueden migrar a Windows

No es una lista de tareas pendientes: son piezas cuyo equivalente no existe en
Windows dentro de este proyecto. Están aquí para que nadie las busque.

| Pieza | Por qué no | Dónde se ejecuta |
|---|---|---|
| **Zig** (`tools/guard`, el auditor estático) | `bootstrap-tools.sh` solo descarga binarios de Linux y macOS; no hay ruta de instalación automática en Windows | CI y Linux |
| **ShellCheck** (`make lint-sh`) | idem, y además analiza los `.sh`, que en Windows no se ejecutan | CI y Linux |
| **Bundle offline** (`bootstrap-deps.sh`) | el paquete contiene un **JDK de Linux** y une el classpath con `:`, que en Windows es `;` | CI y Linux |
| **`rust_target()`** | deriva la tripleta con `uname`, que no existe en Windows; aborta fuera de Linux y macOS | CI y Linux |
| **Toolchain de Rust fijada** (`bootstrap-rust.sh`) | en Windows se instala con rustup, que elige la tripleta correcta solo | — |

Consecuencia práctica: `check.ps1` ejecuta **11 de las 13 puertas** de
`make check`. Las dos que faltan (`lint-sh` y `audit`) las lista al final como
**«NO COMPROBADO»**, nunca como correctas. Ese detalle importa: una comprobación
que se salta en silencio parece que cubre algo que no cubre.

`check-deps.ps1` repite esta lista al final, para que se vea también cuando solo
se ejecuta el diagnóstico.

---

## Decisiones que conviene conocer

**Maven en vez del bundle offline.** Los `.sh` compilan con `javac` contra un
paquete de dependencias descargado aparte. Eso se hizo porque la CI de entonces
no tenía acceso a Maven Central. En Windows se usa Maven, que es lo que ya hace
la CI y lo que resuelve el `pom.xml` sin pasos manuales. Por eso no existe un
`bootstrap-deps.ps1`: no haría falta.

**`api-build.ps1` salta Checkstyle.** El `pom.xml` liga la ejecución
`check-style` a la fase `validate`, así que `mvn package` la dispararía. Se pasa
`-Dcheckstyle.skip=true` para mantener la separación del Makefile entre compilar
y comprobar estilo; `api-checkstyle.ps1` y `check.ps1` la pasan de forma aislada.
Con `-ConEstilo` se activa también en el build.

**Los mensajes son ASCII.** La consola de Windows usa de serie una página de
códigos (850 o 1252) donde los símbolos `✔ ▸ ✗` y parte de las tildes no se
representan bien. Los ficheros llevan BOM UTF-8 para que PowerShell lea bien las
tildes, pero los marcadores de salida son `[OK]`, `[..]`, `[ERROR]`: un mensaje
ilegible justo cuando algo falla es peor que un mensaje soso.

**Ningún script asume el directorio de trabajo.** Todas las rutas se resuelven
desde `$PSScriptRoot`, así que `scripts\api-test.ps1` funciona igual desde la
raíz que desde cualquier otra carpeta.

**Idempotencia.** Ningún script deja estado que impida volver a ejecutarlo.
`clean.ps1` no falla si no hay nada que borrar; `web-install.ps1` reinstala;
`check.ps1` se puede repetir tantas veces como se quiera.

**Compatibilidad con PowerShell 5.1.** Se evita a propósito lo que solo existe en
PowerShell 7: el operador `??`, el ternario `? :` y los encadenadores `&&` y
`||`. También se evita `$Host` como nombre de parámetro, que es una variable
automática de solo lectura.

---

## Verificación

Esta capa **no se ha podido ejecutar en Windows**: se escribió en un entorno
Linux sin PowerShell instalable. Lo que sí se ha comprobado, y cómo:

- **Sintaxis** de los 28 ficheros, con la gramática real de PowerShell
  (`tree-sitter-powershell`), no con heurísticas:
  `python3 scripts-agent-ai/ps1-verificar.py`. La puerta se autoverifica
  rechazando cuatro fragmentos deliberadamente rotos antes de validar nada.
- **Colisiones con variables automáticas**, BOM UTF-8, `#Requires` y carga de
  `lib.ps1`, en la misma puerta.
- **Lógica de negocio** de `lib.ps1` (comparación de versiones, extracción de
  números, composición de rutas) contrastada caso a caso en `selftest.ps1`.

Lo que queda por comprobar en una máquina Windows real, y es lo primero que
conviene hacer:

```powershell
.\scripts\selftest.ps1
```

Ese autotest ejecuta de verdad las funciones de la biblioteca, comprueba que
`Invoke-Programa` propaga el código de salida real del programa (con
`cmd.exe /c exit 3`), que `Stop-ConError` sale con el código pedido, que las
variables de entorno se restauran incluso si el bloque falla, y que los 28
ficheros cumplen las convenciones. Sale con 0 o 1, así que sirve de puerta.
