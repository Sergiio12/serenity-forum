# ADR 0004 — Estados de verificación de la CI y política de dependencias

- **Estado**: aceptada (disparo automático en pausa desde 2026-09-22, ver [ADR 0009](0009-actions-desactivado-verificacion-local.md))
- **Fecha**: 2026-09-12
- **Decide**: qué comprueba la integración continua, cómo se llama cada
  comprobación y qué se hace con los avisos de seguridad de dependencias

## Contexto

La CI existía, pero no servía para decidir: tres trabajos enormes («Backend»,
«Frontend», «E2E») donde un fallo de estilo, de tests y de compilación se veían
igual, un solo trabajo por capa que había que abrir entero para saber qué se
había roto, y un disparador limitado a `main` y a las ramas `arena/**`, de modo
que una rama cualquiera podía estar roja sin que nadie se enterara.

Además, el proyecto tiene una cadena de dependencias de JavaScript con avisos
de seguridad abiertos (hoy 29 según `npm audit`, casi todos en herramientas de
compilación) y ninguna política escrita: ni modo de distinguir un aviso nuevo y
grave del ruido acumulado, ni forma de que `npm audit` significara algo.

La lista de estados de este ADR se amplió después con el [ADR 0005](0005-ci-cache-artefactos-y-gobierno.md), que añade `Cambios del push`, `Vía offline (sin Maven)` y `Herramientas en Python 3.10 y 3.13`. Los nombres de los que ya estaban no cambian: son los que se marcan en la protección de ramas.

Un detalle que descubrió esta revisión: en el push anterior la CI había fallado
y nadie lo sabía, porque un trabajo grande en rojo no dice **qué** falló y el
registro del trabajo no siempre se puede descargar. Dos fallos reales
escondidos en ese rojo: una prueba de integración que dependía del orden de
ejecución y el paquete de dependencias que se generaba en el directorio
equivocado tras el renombrado del monorepo.

## Decisión

### 1. Una comprobación, un estado, con nombre propio

Cada verificación es un trabajo independiente, y su **nombre es el estado** que
GitHub publica sobre el commit. Esos nombres son los que se marcan como
obligatorios en la protección de ramas:

| Estado | Qué comprueba | Se ejecuta en local con |
| ------ | ------------- | ----------------------- |
| `mvn build` | Compila la API; Checkstyle corre en la fase `validate` | `make api-build` |
| `Tests Java (JUnit + MockMvc)` | 125 pruebas de integración sobre H2 | `make api-test` |
| `Tests Web (Jest)` | 90 pruebas de la SPA | `make web-test` |
| `Build web (Angular)` | Build de producción, sin warnings | `make web-build` |
| `Lint web (ESLint)` | Estilo de TypeScript y plantillas | `make web-lint` |
| `npm audit` | Política de dependencias (`.deps-audit.json`) | `make deps-check` |
| `Herramientas (Python y Zig)` | Pruebas, Ruff, auditoría estática y coherencia de versión | `make tools-test tools-lint audit version-check` |
| `E2E navegable (Puppeteer)` | Flujos críticos en un navegador real | `make check-all` |
| `Resumen de la verificación` | Resume todos los anteriores en un solo estado | — |

Tres reglas que hacen que esto sirva de algo:

1. **Se ejecuta en cualquier push**, sea la rama que sea (la única excepción es
   la rama `ci/deps-cache`, que la escribe una máquina y no contiene código).
2. **Los trabajos son independientes**: un fallo de estilo no impide ver el
   resultado de los tests, y todos los estados se publican en la misma pasada.
3. **Un estado por comprobación, no por herramienta**: si mañana la SPA se
   escribe en otra cosa, el estado cambia de contenido pero no de nombre, y las
   reglas de protección de ramas siguen valiendo.

El trabajo `E2E navegable` espera a `mvn build`, `Tests Java`, `Tests Web` y
`Build web`: no tiene sentido levantar dos servidores y un navegador para
descubrir lo que ya dijeron los tests. Cuando no se ejecuta, se publica como
`skipped`, y el resumen lo cuenta como omitido, no como fallo.

### 2. Los avisos de dependencias se juzgan con una política escrita

`npm audit` no decide: informa. En un proyecto con Angular y su cadena de
herramientas casi siempre encuentra algo, casi nunca explotable desde el foro, y
mezcla los avisos nuevos con el ruido. Se resuelve con
[`.deps-audit.json`](../../.deps-audit.json), aplicado por
[`tools/deps-audit`](../../tools/deps-audit/README.md):

- **Umbral** (`fail-at: high`): de esa gravedad hacia arriba, sin aceptar, el
  estado se pone rojo. Hoy es `high` porque lo que se despliega es lo que
  importa (los avisos moderados y bajos se informan, no bloquean).
- **Excepciones con nombre y apellidos**: se aceptan avisos concretos
  (`GHSA-xxxx-xxxx-xxxx`), nunca paquetes enteros. Aceptar «`tar`» aceptaría el
  duodécimo aviso de `tar` sin que nadie lo mirara.
- **Motivo y fecha de revisión por grupo**: pasada la fecha, la comprobación
  falla aunque no haya aparecido nada nuevo. Una excepción sin caducidad deja de
  ser una excepción y pasa a ser un descuido.
- **Lo que ya no aparece se señala**: sin bloquear, para poder limpiar la
  política.

### 3. Los fallos se publican como anotaciones

Un estado dice que algo ha fallado; la anotación dice **qué**. Los trabajos de
tests traducen el informe de Surefire y la salida de la suite E2E a
`::error::` con la línea exacta, y el de dependencias publica una anotación por
aviso sin aceptar. El resumen del flujo deja una tabla con el resultado de cada
estado.

## Alternativas consideradas

| Alternativa | Por qué no |
| ----------- | ---------- |
| Un solo trabajo con todos los pasos | Es lo que había: un fallo de estilo oculta el resultado de los tests, y hay que abrir el registro entero para saber qué se rompió. Además, `needs` no permite reutilizar los artefactos entre pasos de un mismo trabajo sin repetirlos. |
| Reutilizar trabajos con `workflow_call` para no repetir `npm ci` | Cuatro instalaciones en paralelo cuestan menos que la complejidad de encadenar flujos, y cada estado puede fallar y publicarse por separado, que es el objetivo. |
| `npm audit --audit-level=high --omit=dev` y a otra cosa | Silencia los avisos de las herramientas (que sí interesan: un paquete comprometido en el pipeline puede publicar un bundle manipulado) y no distingue lo conocido de lo nuevo. |
| `npm audit --audit-level=critical` para que siempre pase | Un estado que no puede fallar no verifica nada. |
| Aceptar los avisos en bloque con `npm audit --omit=dev` o un `.nsprc` | Acepta lo que venga después sin que nadie lo mire, que es exactamente lo que hay que evitar. |
| Exigir los estados con un fichero del repositorio | GitHub no permite configurar la protección de ramas desde el repositorio: se hace en los ajustes del proyecto o con la API. Queda documentado en `CONTRIBUTING.md`. |

## Consecuencias

- La rama que se quiera proteger se marca con estos estados (al menos
  `Resumen de la verificación`, o los ocho). Cualquier push, en cualquier rama,
  publica su resultado sobre el commit.
- Como el resumen es el estado que se exige, **todo trabajo nuevo tiene que
  colgar de su `needs`**: uno que quede fuera puede fallar sin que el veredicto
  lo cuente (pasó con el de la aplicación de escritorio hasta la 2.104.2). Desde
  entonces `make gates-check` (`.github/scripts/puertas.py`), que corre en el
  trabajo de herramientas, lo comprueba en cada push, junto con que todo `make`
  del flujo esté en `make check` y que los lints opcionales corran en modo
  estricto.
- Un aviso de seguridad nuevo y grave **rompe la rama** hasta que se arregle o
  se acepte por escrito en `.deps-audit.json`, con su motivo y su fecha. Esa
  decisión se lee en el diff.
- El coste es más trabajos por push (unos minutos más de runner, en paralelo) y
  cuatro `npm ci` en lugar de uno. A cambio, cada estado es interpretable y se
  puede volver a ejecutar solo el que falló.
- Cuando se migre a Angular 20, la excepción de los ocho avisos de runtime se
  borra de la política en el mismo commit; si la migración se aplaza, se discute
  la renovación de esa fecha, no se pospone en silencio.
