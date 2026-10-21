# Contribuir a Serenity Forum

Gracias por tu interés. Este documento resume cómo trabajar dentro del
proyecto sin fricción: qué ramas usar, cómo se versiona y qué se espera de
cada cambio.

## Cómo está montado el repositorio

```
apps/api-java/      API REST (Spring Boot 3.5, Java 21, H2 + Flyway)
apps/web-angular/   SPA (Angular 22 standalone, signals, SCSS propio)
tools/versioning/   versionado SemVer y CHANGELOG (Python)
tools/audit-viewer/ visor del registro de auditoría (Python + Tkinter)
tools/deps-audit/   política de dependencias sobre `npm audit` y Maven (Python)
tools/guard/        auditor estático del repositorio (Zig)
scripts/            build/test/lint/run de la API + suite E2E (scripts/e2e/)
docs/               ARCHITECTURE.md, API.md, BUNDLE-AUDIT.md, ROADMAP.md y adr/
.github/            CI (workflows/), acciones propias (actions/),
                    scripts auxiliares de la CI (scripts/), Dependabot,
                    plantillas de issues y PR, políticas
```

Los nombres de directorio dicen el **rol y el lenguaje** de cada aplicación
(`api-java`, `web-angular`), nunca la herramienta que la compila. Ver
«Estructura del repositorio y nombres de directorio» en
`docs/ARCHITECTURE.md` antes de proponer renombrados o directorios nuevos.

## Flujo de trabajo

1. Partir siempre de la rama de trabajo vigente (nunca commitear sobre
   `main` directamente).
2. Un cambio amplio y coherente por commit: código + tests + README +
   CHANGELOG en el mismo commit, con mensaje detallado en estilo
   profesional (qué, por qué y verificación realizada).
3. Antes de persistir cualquier cambio de interfaz: verificarlo en un
   navegador real y guardar la captura de evidencia. Nada se sube sin
   verificación visual. Sin navegador de escritorio (sandbox, contenedor,
   CI), `scripts-agent-ai/bootstrap-browser.sh` prepara un Chromium sin
   cabeza y `scripts-agent-ai/ui-shots.sh plan.json` captura las pantallas
   del plan con sesión y tema elegidos, avisando de cualquier error de
   JavaScript que la pantalla esconda y de cualquier elemento que desborde
   el ancho de la ventana —el fallo típico en móvil— (formato en la
   cabecera de `ui-shots.mjs`). Las sesiones se reutilizan entre planes
   (caché en el directorio temporal), porque la API limita los inicios de
   sesión por usuario y una tarde de capturas los agotaba. Para que las
   capturas muestren datos realistas, `scripts-agent-ai/semilla-demo.py`
   enriquece la semilla de una API en marcha a través de sus propios endpoints.
4. Cada push que toca la aplicación lleva una versión SemVer nueva
   (`apps/web-angular/package.json`, `apps/api-java/pom.xml`,
   `package-lock.json`) y entrada de CHANGELOG correspondiente. Lo comprueba el
   estado `Versión (SemVer)`: ver «Versión y publicación».

## Calidad exigida (lo comprueba la CI)

Cada verificación es un **estado** que GitHub publica sobre el commit, en
cualquier rama y en cada pull request. La rama se pone verde cuando pasan todos:

| Estado | Qué comprueba | En local |
| ------ | ------------- | -------- |
| `Cambios del push` | Decide si el E2E puede aportar algo y si el push toca la aplicación | — |
| `mvn build` | Compila la API (Checkstyle incluido, en la fase `validate`) | `make api-build` |
| `Tests Java (JUnit + MockMvc)` | Suite de integración de la API sobre H2, con cobertura JaCoCo y su suelo (ADR 0023) | `make api-test` · `make api-coverage` |
| `Vía offline (sin Maven)` | Compila con `javac` contra el paquete de dependencias y ejecuta la suite | `bash scripts-agent-ai/api-test.sh` |
| `PostgreSQL 16 (migraciones y recorrido real)` | Arranca la aplicación entera contra el motor de producción: las 49 migraciones del dialecto, `ddl-auto: validate`, el barrido de todos los GET y las historias de escritura de miembro, moderación y administración | `make postgres-smoke` (servidor efímero de `bootstrap-tools.sh`, o `SERENITY_DB_URL`) |
| `Tests Web (Jest)` | Suite de la SPA, con la cobertura en el resumen | `make web-test` |
| `Build web (Angular)` | Build de producción, sin warnings (`scripts-agent-ai/web-build.sh`, el mismo script en los dos sitios); AOT comprueba las plantillas con tipos estrictos, cosa que ni Jest ni `tsc` hacen; las métricas del build (inicial, trozos perezosos, tiempo) salen al resumen y al artefacto `metricas-web` | `make web-build` |
| — (local) | Tipos de la SPA con `tsc --noEmit`: Jest no los comprueba entre ficheros y un modelo nuevo puede romper solo el build | `make web-typecheck` |
| `Lint web (ESLint)` | Estilo de TypeScript y de las plantillas | `make web-lint` |
| `npm audit` | Política de dependencias (`.deps-audit.json`) y firmas de npm | `make deps-check` |
| `Avisos Maven (GitHub Advisory DB)` | La misma política sobre las dependencias del pom | `make deps-check-maven` |
| `Versión (SemVer)` | Los cinco sitios cuadran y, si el push toca `apps/`, la versión sube | `make version-check` |
| `Herramientas (Python y Zig)` | Pruebas, Ruff y ShellCheck (con `TOOLS_STRICT=1`: una herramienta ausente falla, no se salta), pruebas del auditor, auditoría estática (`--strict`: los avisos también bloquean), superficie API, esquema, paridad y **migraciones aplicadas en un PostgreSQL 16 real con el catálogo cotejado**, contraste, diccionarios de la interfaz, variables de despliegue, configuración de nginx (`nginx -t` sobre la plantilla renderizada), compatibilidad hacia Spring Boot 4 (patrones ya retirados en la 4.x) y el cableado de las propias puertas | `make tools-test tools-lint lint-sh guard-test audit api-surface schema-check schema-parity postgres-migrate a11y-check i18n-check deploy-env-check nginx-check boot4-readiness gates-check` |
| `Herramientas en Python 3.10` y `… 3.13` | El suelo de Python que prometen los `pyproject` (la matriz publica los dos estados) | `make tools-test` con ese Python |
| `E2E navegable (Puppeteer)` | Flujos críticos en un navegador real (se omite si el push no toca `apps/`) | `make check-all` |
| `Resumen de la verificación` | Resume todos los anteriores | — |

El porqué de este reparto está en
[`docs/adr/0004`](docs/adr/0004-estados-de-ci.md) y, para lo añadido después
(cachés, artefactos, Dependabot, versión obligatoria y release automático), en
[`docs/adr/0005`](docs/adr/0005-ci-cache-artefactos-y-gobierno.md).

Antes de subir nada, `make check` ejecuta de una vez todo lo que la CI
comprueba sin navegador (API, web, dependencias, herramientas, lint de shell y
auditoría); con una API y una SPA arrancadas en dos terminales, `make check-all`
añade la suite E2E. Lo que se espera de cada capa:

- **API**: la suite de integración completa en verde y Checkstyle Sun checks sin
  avisos. Una prueba nueva se escribe para que no dependa del orden en que se
  ejecute: la CI la ejecuta sola y contra una base de datos recién creada.
  Cada migración nueva se escribe dos veces (H2 y `db/migration-postgres`) y se
  comprueba con `make schema-parity` (misma forma y sin grafías de H2 en la
  carpeta PostgreSQL), `make postgres-migrate` (la aplica de verdad en un
  PostgreSQL 16 efímero, sin JVM, y coteja el catálogo con el texto) y
  `make postgres-smoke` (arranca la aplicación entera encima); `tools/doctor`
  avisa si falta la copia.
- **Dependencias nuevas del pom**: el paquete offline de `ci/deps-cache` no se
  actualiza solo. Tras cambiar `pom.xml`, lanza `deps-cache.yml`
  (`workflow_dispatch`); mientras tanto `bootstrap-deps.sh` y `tools/doctor`
  nombran los JAR que faltan, y en la CI (`TOOLS_STRICT=1`) es fallo. Un `@Transactional(readOnly = true)` no puede llamar a nada
  que escriba: H2 lo deja pasar, PostgreSQL devuelve 500.
- **Web**: build de producción **sin warnings**, tests en verde y ESLint sin
  errores.
- **Herramientas**: pruebas de los siete paquetes de Python de `tools/`
  (`python3 -m unittest`) y del auditor en Zig (`make guard-test`), Ruff limpio,
  ShellCheck limpio en `scripts-agent-ai/`, `deploy/` y `.github/scripts/`
  (`make lint-sh`), auditoría del repositorio sin hallazgos **ni avisos**
  (`make audit` pasa `--strict`: los techos de `.guard` son techos) y la versión
  coherente en los cinco sitios (`make version-check`). Las herramientas solo
  usan la librería estándar y declaran `requires-python >= 3.10`: se prueban en
  3.10 y 3.13.
- **Las puertas no pueden quedar huecas**: `make gates-check`
  (`.github/scripts/puertas.py`) comprueba que todo trabajo de `ci.yml` cuelga
  del resumen, que todo `make` que ejecuta la CI es requisito de `make check`,
  que toda herramienta con `tests/` está en `make tools-test` y que los lints
  opcionales corren con `TOOLS_STRICT=1` (y el módulo Rust con
  `AUDIT_RS_STRICT=1`). En local, sin Ruff o ShellCheck instalados, `make
  tools-lint` y `make lint-sh` avisan y pasan; la CI los exige. La suite de la
  API (`api-test.sh`) falla si no descubre ninguna prueba (`--fail-if-no-tests`).
- **Dependencias**: `make deps-check` aplica la política; ver la sección
  siguiente antes de añadir o actualizar una dependencia.

## Reglas del proyecto

- **Dependencias mínimas**: cualquier dependencia nueva necesita
  justificación de seguridad o escalabilidad. Lo que cabe en 30 líneas
  propias, se escribe (ver R27 en `docs/ARCHITECTURE.md`).
- **Sin emojis** en la interfaz: los iconos son SVG del componente
  `app-icon`.
- **Seguridad del personal inviolable**: las acciones de moderación nunca
  se ocultan solo en frontend; el backend es la autoridad.
- **Diálogos anchos y accesibles**: todo modal nuevo debe cerrarse con
  Escape y revisarse en `onEscape()` del hilo cuando aplique.
- **Accesibilidad de plantillas verificada**: ESLint aplica el set
  `templateAccessibility` de angular-eslint a todos los HTML, externos e
  inline (clicks con teclado, etiquetas asociadas, aria válido, sin
  `autofocus`); `make web-lint` falla si una plantilla nueva la rompe. Los
  externos entraron de verdad en 2.104.1 (`lintFilePatterns` solo listaba
  `*.ts` hasta entonces): no vuelvas a estrechar ese patrón.
- **Fondo de un diálogo**: cierra con `dismissX($event)` (solo si
  `event.target === event.currentTarget`) y `(keydown.escape)`; nada de
  `(click)="$event.stopPropagation()"` en la tarjeta, que es justo lo que la
  regla de teclado detecta. Para enfocar un campo al aparecer, `appFocusOnShow`.
- Mensajería informativa solo para cambios no visibles sin refresco;
  nada de toasts para acciones triviales.

## Entorno local en 6 comandos

```bash
bash scripts-agent-ai/bootstrap-deps.sh            # bundle offline de la API (solo si no hay Maven Central)
bash scripts-agent-ai/bootstrap-tools.sh           # Python (versionado/visor), Zig (auditor),
                                          # Ruff y ShellCheck (linters)
cd apps/web-angular && npm ci             # SPA
JAVA_HOME=$HOME/tools/jdk21 scripts-agent-ai/api-build.sh
scripts-agent-ai/api-run.sh 8080                   # terminal 1
cd apps/web-angular && npm start          # terminal 2 → http://localhost:4200
```

Y para trabajar en las herramientas: `make tools-test` (pruebas), `make audit`
(auditoría del repositorio), `make lint-sh` (ShellCheck de los scripts) y
`make help` para ver todos los objetivos.

## Entorno local en Windows 10 (PowerShell)

Todo lo anterior es bash. En Windows 10 no hace falta WSL, Cygwin ni Git Bash:
los equivalentes son PowerShell nativo y están en [`scripts/`](scripts/).

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned  # una sola vez, tu usuario

.\scripts\check-deps.ps1        # qué falta por instalar y con qué comando
.\scripts\selftest.ps1          # autotest: ¿funciona esta capa en mi Windows?
.\scripts\web-install.ps1       # SPA
.\scripts\api-run.ps1           # terminal 1 → http://localhost:8080
.\scripts\web-start.ps1         # terminal 2 → http://localhost:4200
.\scripts\check.ps1             # verificación completa, equivalente a `make check`
```

Dos cosas que conviene saber antes de empezar:

- **`check.ps1` cubre 11 de las 13 puertas** de `make check`. Las dos que faltan
  (`lint-sh` y `audit`) necesitan ShellCheck y Zig, cuyos instaladores solo
  reparten binarios de Linux y macOS. El script las lista al final como
  **«NO COMPROBADO»**, no como correctas; las ejecuta la CI.
- **En Windows se usa Maven, no el bundle offline.** El paquete de dependencias
  de `bootstrap-deps.sh` contiene un JDK de Linux y une el classpath con `:`, que
  en Windows es `;`. Por eso no existe `bootstrap-deps.ps1`: no haría falta.

El detalle completo —cada script, sus dependencias y lo que no se puede migrar—
está en [`scripts/README.md`](scripts/README.md). Los `.sh` siguen en
[`scripts-agent-ai/`](scripts-agent-ai/), intactos, para Linux, macOS y la CI.


## Dependencias y avisos de seguridad

`npm audit` informa, pero quien decide si un aviso bloquea es
[`.deps-audit.json`](.deps-audit.json), que aplica
[`tools/deps-audit`](tools/deps-audit/README.md). Dos cosas que se esperan de
cualquier cambio que añada o suba una dependencia:

1. **Se acepta un aviso concreto, nunca un paquete**: el identificador
   (`GHSA-…`), con su motivo y su fecha de revisión, en el mismo commit del
   cambio que lo justifica.
2. **La fecha se cumple**: cuando vence, la CI se pone roja aunque no haya nada
   nuevo. Es el recordatorio de que la excepción era temporal; se renueva
   discutiéndola, no cambiando la fecha sin más.

Un aviso nuevo por encima del umbral (`fail-at` en la política) se arregla
actualizando la dependencia; si el arreglo exige un salto de versión mayor, se
acepta con fecha y con la migración apuntada en la hoja de ruta.

### Dependencias al día, sin que nadie se acuerde

[`.github/dependabot.yml`](.github/dependabot.yml) abre cada lunes un pull
request por ecosistema (SPA, suite E2E, API y las acciones del flujo), agrupado
para que sea un PR revisable y no veinte. Un PR de estos pasa la misma
verificación que cualquier otro cambio: si rompe algo, se ve en el propio PR.

Las acciones del flujo están fijadas por **SHA**, no por etiqueta: una etiqueta
es un puntero móvil y podría apuntar a código nuevo sin que este repositorio
cambiara. Dependabot es también quien sube esos SHA, con el `# v5` al lado para
que se lea. Al añadir una acción nueva, fija el commit: `gh api
repos/ACCIÓN/git/ref/tags/vN --jq .object.sha`.

## Versión y publicación

Dos reglas, y las dos las comprueba la CI:

1. **Los cinco sitios cuadran** (`make version-check`): la versión es la misma en
   `pom.xml`, `package.json`, el lockfile, el CHANGELOG y la insignia del README.
2. **Un push que toca `apps/` sube la versión** (`serenity_version check --tag
   --require-ahead`): quedarse en la última versión publicada es un error, no un
   aviso. Un push que solo toca documentación o herramientas no necesita subirla.

La publicación ya no es un paso manual: al fusionar en `main`,
[`.github/workflows/release.yml`](.github/workflows/release.yml) lee la versión,
escribe las notas con las del CHANGELOG y crea la etiqueta anotada y la release.
Si una versión antigua se quedó sin etiqueta, se relanza ese flujo a mano
(`workflow_dispatch`) y la publica; si ya estaba publicada, no hace nada.

## Exigir los estados (protección de ramas)

> **Mientras GitHub Actions esté en pausa** ([ADR 0009](docs/adr/0009-actions-desactivado-verificacion-local.md))
> no se exigen estados: bloquearían toda fusión. La puerta es `make check` en local
> antes de cada push, con el resultado anotado en el CHANGELOG.

Los estados se configuran en GitHub, no en el repositorio (aunque el nombre de
cada uno está en `.github/workflows/ci.yml`). Quien administre el proyecto puede
hacerlo desde **Settings → Rules → Rulesets** (o **Branches**) marcando como
obligatorios, para `desarrollo` y `main`, al menos `Resumen de la verificación`
—o los trece estados, si se quiere además saber cuál falló— y prohibiendo el
push directo.

Por API, con un token con permisos de administración:

```bash
gh api -X PUT repos/Sergiio12/serenity-forum/branches/desarrollo/protection \
  -f required_status_checks[strict]=true \
  -f required_status_checks[contexts][]=Resumen de la verificación \
  -F enforce_admins=false \
  -F required_pull_request_reviews=null \
  -F restrictions=null
```

## Reportar problemas

Usa las plantillas de issue (bug / propuesta). Para vulnerabilidades de
seguridad, sigue `SECURITY.md` — no abras un issue público.
