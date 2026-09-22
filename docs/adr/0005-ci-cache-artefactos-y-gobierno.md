# ADR 0005 — Abaratar y ampliar la verificación: cachés, artefactos y gobierno

- **Estado**: aceptada (disparo automático en pausa desde 2026-09-22, ver [ADR 0009](0009-actions-desactivado-verificacion-local.md))
- **Fecha**: 2026-09-12
- **Decide**: cómo se hace la CI más rápida y más barata sin verificar menos, qué
  se añade de gobierno (versión obligatoria, release automático, dependencias) y
  qué se decide **no** hacer

## Contexto

El [ADR 0004](0004-estados-de-ci.md) dejó una CI que sirve para decidir: nueve
estados con nombre propio, política de dependencias escrita y anotaciones con la
línea del fallo. La primera ejecución completa (run 34707519946) tardó 3 min 52 s
de reloj y 445 s de trabajo sumado, con este reparto:

| Trabajo | Segundos | Observación |
| ------- | -------- | ----------- |
| E2E navegable | 139 | 53 suite · 18 arrancar web · 18 arrancar API · 17 `npm ci` · 17 empaquetar API · 7 dependencias de la suite |
| Tests Java | 83 | |
| npm audit | 46 | |
| Build web | 46 | |
| Herramientas | 45 | 17 s bajando las ruedas de Zig de PyPI en cada ejecución |
| Tests Web | 31 | |
| Lint web | 26 | |
| mvn build | 26 | Compila el jar que el E2E vuelve a empaquetar 17 s después |
| Resumen | 3 | |

Con eso a la vista, se veía trabajo repetido que se paga en cada push: `npm ci`
seis veces (cinco de ellas con `actions/setup-node` declarado aparte), el jar de
la API empaquetado dos veces, el navegador de Puppeteer descargado de cero, el
entorno de herramientas (Zig, Ruff, ShellCheck: unas 60 MB de ruedas) bajado de
PyPI en cada ejecución, y ninguna medición de cobertura. Además, tres cosas que
la CI no miraba: la vía offline de la API (`scripts-agent-ai/bootstrap-deps.sh` +
`scripts-agent-ai/api-test.sh`, la que se usa cuando no hay Maven Central), el suelo de
Python que los tres `pyproject` prometen (`>=3.10`) y el estilo de los scripts de
shell, que sí se revisaba a mano en local.

Y dos huecos de gobierno: la regla 4 de `CONTRIBUTING.md` («cada push lleva una
versión SemVer nueva») dependía de la memoria de quien la escribía —de hecho las
últimas versiones se quedaron sin etiqueta—, y las versiones no se publicaban en
GitHub: hay etiquetas hasta `v2.10.0` y **cero releases**.

## Decisión

### 1. Lo que se paga en cada push deja de pagarse entero

| Qué | Cómo | Por qué así |
| --- | ---- | ----------- |
| Entorno de herramientas | `actions/cache` sobre `~/.venv-tools`, clave = hash de `scripts-agent-ai/bootstrap-tools.sh`, `lib.sh` y los `pyproject` | Son ruedas con versión fijada: cambian cuando cambia el bootstrap, no entre ejecuciones |
| Navegador de Puppeteer | `actions/cache` sobre `/tmp/puppeteer-cache`, clave = hash de `scripts/e2e/package-lock.json` | El navegador solo cambia al subir Puppeteer |
| Paquete de dependencias de la API | `actions/cache` sobre `~/.m2/serenity` y `~/tools/jdk21`, clave = hash del `pom.xml` | El paquete que publica `ci/deps-cache` solo se regenera cuando cambia el pom |
| `npm ci` | Action compuesta [`.github/actions/setup-web`](../../.github/actions/setup-web/action.yml) | Cinco trabajos declaraban Node a mano; ahora la versión y la receta viven en un solo sitio, con la caché de npm activada |
| Jar de la API | `mvn build` lo publica como artefacto (`retention-days: 7`) y el E2E lo descarga | Empaquetar dos veces el mismo código no verifica nada |

La caché nunca es un requisito: si no está, se instala. La clave se calcula con
el hash del fichero que fija las versiones, así que una actualización de versión
invalida la caché sola, sin que nadie se acuerde de purgarla.

### 2. Las acciones se fijan por SHA

Una etiqueta (`@v5`) es un puntero móvil: si la acción se compromete, la etiqueta
puede apuntar a código nuevo sin que este repositorio cambie ni un fichero. Ahora
cada `uses:` lleva el SHA del commit revisado, con su `# v5` al lado para que se
lea, y **Dependabot es quien los actualiza**: en `.github/dependabot.yml`, el
ecosistema `github-actions` propone la subida con el SHA nuevo. Lo mismo para
`npm` (SPA y suite E2E) y `maven` (API), en grupos semanales para que la
actualización llegue como un PR revisable y no como veinte.

### 3. Se verifica más, no menos

- **ShellCheck en la CI** (`make lint-sh`): el linter de los scripts de shell ya
  estaba en el entorno de herramientas y se usaba a mano; ahora es un paso, y
  vigila `scripts/` y `.github/scripts/`. Ruff se amplía a `.github/scripts`.
- **Matriz de Python 3.10 y 3.13**: los tres `pyproject` declaran
  `requires-python = ">=3.10"` y nadie lo probaba. Se prueba el suelo (3.10) y la
  versión alta (3.13); las intermedias no aportan señal que estas dos no den, y
  cada versión de más es un trabajo más en cada push.
- **Cobertura medida y publicada, sin umbral**: `Jest --coverage` deja
  `coverage-summary.json`, el flujo lo resume en el panel de la ejecución
  (líneas, sentencias, funciones y ramas) y sube el informe como artefacto. **No
  hay umbral**: un umbral mal puesto convierte la cobertura en un examen que se
  aprueba escribiendo pruebas vacías. El día que haya una cifra estable y se
  quiera que no baje, el sitio para exigirlo es `.github/scripts/cobertura.py`,
  en un commit que lo discuta.
- **La vía offline, ejercitada** (estado `Vía offline (sin Maven)`): compila con
  `javac` contra el paquete de dependencias y ejecuta la suite con la consola de
  JUnit. Es la vía que usa el entorno sin red; hasta ahora podía romperse sin que
  la CI se enterara.
- **`npm ci --ignore-scripts`** en los trabajos que solo necesitan la SPA
  compilada: los scripts de instalación de una dependencia comprometida son
  ejecución de código arbitrario en el runner, y no hacen falta para construir
  Angular. En `npm audit` se mantiene el `npm ci` normal a propósito: ahí la
  coincidencia entre el `package.json` y el lockfile **es** la comprobación.
- **`npm audit signatures`** como aviso, no como bloqueo: sin claves de
  confianza configuradas no puede verificar nada, así que se informa mientras
  sirva de recordatorio; el día que haya claves, pasa a exigir.

### 4. El E2E se salta solo cuando no puede decir nada

Un cambio en el README no rompe la SPA. `.github/scripts/cambios.sh` compara el
push con su base y decide:

- el **E2E** se ejecuta si el cambio toca `apps/`, la propia suite o `ci.yml`;
- la **regla de versión** se exige si el cambio toca `apps/`.

Ante la duda se verifica todo: si no hay con qué comparar (rama nueva, historial
ausente), el script decide ejecutar. Un falso positivo cuesta unos minutos de
runner; un falso negativo cuesta un fallo que nadie vio. El E2E que no se ejecuta
publica el estado como `skipped`, y el resumen lo cuenta como omitido, no como
fallo.

### 5. La regla de la versión pasa de la memoria a la comprobación

El estado `Versión (SemVer)` ejecuta en cada push `serenity_version check --tag
--require-ahead`: los cinco sitios cuadran y, si el push toca `apps/`, la versión
tiene que ir **por delante** de la última etiqueta publicada. Quedarse en la
versión ya publicada es un error, no un aviso: es exactamente lo que dejó a las
últimas versiones sin etiqueta.

### 6. La versión se publica al llegar a `main`

`.github/workflows/release.yml` cierra el circuito: al fusionar en `main`, lee la
versión de los cinco sitios, escribe las notas con `serenity_version notes`
(las del CHANGELOG, que es donde se cuentan de verdad), crea la etiqueta anotada
y publica la release. Si la etiqueta ya existe, no hace nada: se puede relanzar a
mano (`workflow_dispatch`) para republicar una versión antigua sin miedo a
duplicar.

### 7. Lo que se decide no hacer (por ahora)

| Descartado | Motivo |
| ---------- | ------ |
| `dependency-review-action` y CodeQL | Exigen GitHub Advanced Security en repositorios privados (el README de la acción lo dice literalmente). `npm audit signatures` cubre, mal y pronto, la parte de cadena de suministro |
| Un umbral de cobertura | Antes hay que tener una cifra estable; ponerlo hoy sería fijar un examen sobre una medida que aún se mueve |
| Matriz de Java (21 y 25) | El proyecto despliega Spring Boot sobre Java 21; probar dos JDK duplica el trabajo del estado más lento sin cambiar lo que se despliega |
| Dejar de duplicar push + PR | Es lo que mantiene el estado verde en el historial de la rama; a cambio, `concurrency` cancela la ejecución anterior de la misma rama |
| Runners propios o *self-hosted* | Sin tráfico que lo justifique, un runner propio es mantenimiento y superficie de ataque |

## Alternativas consideradas

| Alternativa | Por qué no |
| ----------- | ---------- |
| `workflow_call` con un flujo reutilizable en lugar de una action compuesta | Sirve para encadenar trabajos, pero aquí lo que se repetía era una receta de pasos dentro de un mismo trabajo: la action compuesta resuelve eso sin la indirección de un flujo |
| Cachear `~/.m2/repository` completo | El proyecto usa el paquete de `ci/deps-cache`, no Maven Central; cachear un directorio que no se usa solo daría aciertos vacíos |
| Ejecutar el E2E siempre «por seguridad» | Dos minutos y medio de runner en cada retoque de documentación; el criterio de `cambios.sh` ya peca de conservador en los casos dudosos |
| Purgar las cachés de vez en cuando a mano | La clave derivada del hash de las versiones hace el trabajo: cuando algo cambia, la clave cambia |
| Nada de Dependabot, subir versiones a mano | Es lo que se hacía: los avisos se acumulan y nadie compara con la versión publicada. Un PR semanal con la verificación completa es más barato que una auditoría anual |

## Consecuencias

### Lo que se midió

Tres ejecuciones reales sobre el mismo repositorio: la de referencia del ADR 0004
(9 estados, sin cachés) y las dos primeras con este reparto (14 estados, las
cachés vacías en la primera y llenas en la segunda).

| | Referencia (34707519946) | Primera (34719079505) | Con cachés (34719504030) |
| --- | --- | --- | --- |
| Reloj | 3 min 52 s | 8 min 08 s | **3 min 45 s** |
| Suma de trabajos | 445 s | 583 s | 544 s |
| Estados | 9 | 14 | 14 |
| E2E | 139 s | 118 s | 120 s |
| Herramientas (Python y Zig) | 45 s | 49 s | 43 s |
| Vía offline (sin Maven) | — | 82 s | 69 s |
| Tests Java | 83 s | 96 s | 82 s |

Con más del doble de estados y una matriz de Python de dos versiones, el reloj
baja (3 min 45 s frente a 3 min 52 s) y el E2E se ahorra unos 20 s por el jar
reutilizado. La primera ejecución es la cara: el paquete de dependencias de la
vía offline, las ruedas de las herramientas y el navegador de Puppeteer se
descargan y se guardan para las siguientes. Las ejecuciones siguientes se
quedaron en 3 min 36 s (run 34719997093) y 3 min 41 s (run 34719999338), ya sin
ningún aviso de la ejecución. Y un push que solo toca documentación —el que
escribió estas líneas— terminó en 1 min 34 s (run 34720188756), con el E2E
omitido y el resumen contándolo como omitido: 13 estados en verde y uno
`skipped`.

- Un push que solo toca documentación termina en mucho menos tiempo, con el E2E
  omitido de forma explícita (el estado sale como `skipped` y el resumen lo
  cuenta como omitido, no como fallo).
- Los ficheros de dependencias (`package-lock.json`, `pom.xml`) pasan a tener un
  mantenedor automático; la política de `.deps-audit.json` sigue siendo la que
  decide qué aviso bloquea, así que una actualización que no arregle nada se
  verá igual de roja que antes.
- El reloj de la CI depende de GitHub para las cachés y para Dependabot: si el
  servicio falla, la verificación sigue funcionando (todo se instala si la caché
  no está), pero se pierde la rapidez.
- Queda pendiente lo que ya estaba: marcar los estados como obligatorios en la
  protección de `desarrollo` y `main`, que necesita permisos de administración y
  hace quien administra el proyecto (ver `CONTRIBUTING.md`).
