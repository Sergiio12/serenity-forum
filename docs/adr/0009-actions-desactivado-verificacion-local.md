# ADR 0009 — GitHub Actions en pausa: la puerta de calidad es local

- **Estado**: aceptada
- **Fecha**: 2026-09-22
- **Decide**: que los tres flujos de `.github/workflows/` dejan de dispararse
  solos y qué sustituye, mientras tanto, a los estados de la CI que definen los
  ADR [0004](0004-estados-de-ci.md) y [0005](0005-ci-cache-artefactos-y-gobierno.md)

## Contexto

Desde el 2026-09-20 ninguna ejecución de GitHub Actions del repositorio llega a
empezar. No falla el código: GitHub anota en cada trabajo «The job was not
started because recent account payments have failed or your spending limit
needs to be increased». Es un bloqueo de facturación de la cuenta propietaria,
externo al repositorio, y se observa en todas las ramas y en todos los
commits, también en los anteriores a cualquier cambio reciente.

Mientras dure, cada push produce una ejecución roja al nacer. Eso tiene un
coste real: el PR abierto contra `desarrollo` muestra ✗ en todos los estados,
la insignia del README dice «failing», y quien mire el proyecto lee «la
verificación falla» cuando lo cierto es «la verificación no se ejecuta».
Además, el instalador de Windows (2.55.0) depende de un trabajo de
`release.yml` que tampoco arranca.

El propietario pidió expresamente desactivar las compilaciones en GitHub
Actions.

## Decisión

### 1. Los tres flujos solo se lanzan a mano

`ci.yml`, `deps-cache.yml` y `release.yml` conservan **todos** sus trabajos
tal cual —no se borra ni se degrada nada— pero su bloque `on:` queda reducido
a `workflow_dispatch`. Los disparadores originales (`push`, `pull_request`,
`paths`, `branches: [main]`) están comentados en la cabecera de cada fichero,
al lado del motivo y la fecha, para que reactivar la CI sea restaurar cinco
líneas y no reconstruir nada.

Se eligió esto y no borrar los ficheros ni el botón de desactivar de la
interfaz de GitHub porque:

- El repositorio sigue siendo la única fuente de verdad de su verificación: la
  definición de los trece estados, las cachés, los artefactos y la release
  siguen versionadas y revisables.
- La desactivación desde la interfaz no deja rastro en el código ni en el
  historial, y el agente que ejecuta este cambio no tiene permiso de
  administración sobre el repositorio para hacerla.
- `workflow_dispatch` permite ejecutar cualquiera de los tres flujos a mano
  en cuanto la facturación se resuelva, sin esperar a un push.

### 2. La puerta de calidad es `make check`

Los estados de la CI son, por diseño (ADR 0004), la misma lista de pasos que
`make check` ejecuta en local: compilación y Checkstyle de la API, 359
pruebas de integración, 503 pruebas Jest, build y lint de la SPA, política de
dependencias, coherencia de la versión, herramientas propias, módulo Rust con
Clippy y `rustfmt`, aplicación de escritorio con sus 28 pruebas headless. En
Windows, `scripts\check.ps1` hace lo mismo con la capa de PowerShell.

Mientras la CI esté en pausa:

- **Ningún commit se empuja sin `make check` en verde** en la máquina de
  quien lo hace. El resultado (recuentos de pruebas) se anota en la sección
  «Verificación» de la entrada del CHANGELOG de la versión, que es donde ya se
  venía escribiendo.
- Lo que solo se puede ejecutar en la CI o en otro sistema (el E2E con
  navegador, el instalador `.exe` en un runner Windows, la matriz de Python
  3.10/3.13) se declara **no verificado** de forma explícita en el CHANGELOG
  en lugar de darse por hecho.
- La insignia de la CI se sustituye en el README por una que apunta a la
  sección «Calidad y CI», que explica el estado.

### 3. Qué no cambia

- La protección de ramas descrita en `CONTRIBUTING.md` sigue siendo la
  recomendación cuando la CI vuelva; con la CI parada, exigir sus estados
  bloquearía toda fusión, así que no se configura ahora.
- La release sigue existiendo: `release.yml` lanzado a mano etiqueta, publica
  las notas del CHANGELOG y construye el instalador de Windows. Solo ha
  dejado de hacerlo por sí solo al llegar a `main`.
- Dependabot no se toca (queda fuera de este ADR por decisión previa).

## Alternativas consideradas

| Alternativa | Por qué no |
| ----------- | ---------- |
| Borrar `.github/workflows/` | Se perdería la definición de la verificación, que es documentación ejecutable del proyecto. Volver a la CI sería reescribirla. |
| Desactivar los flujos desde la interfaz de GitHub | No deja rastro en el repositorio, y el cambio se pidió a un agente sin permiso de administración; además, el propietario puede hacerlo cuando quiera **además** de esto. |
| Dejar los flujos como estaban «hasta que se arregle la facturación» | Es lo que había: cada push, una ejecución roja que no dice nada, y un PR con trece ✗ que engaña a quien lo lea. |
| Mover la CI a otro proveedor | Cambio de infraestructura que nadie ha pedido, con coste de mantenimiento propio; la causa es administrativa y temporal. |

## Consecuencias

- Los pushes ya no generan ejecuciones fallidas ni correos de aviso, y el PR
  deja de mostrar estados rojos por una causa ajena al código.
- La responsabilidad de verificar se traslada a la máquina de quien empuja.
  `make check` tarda unos tres minutos con el entorno repuesto
  (`scripts-agent-ai/bootstrap-*.sh`); sin él, lo dice y se detiene.
- Mientras no haya CI, no hay E2E con navegador en cada push ni matriz de
  versiones de Python: son huecos declarados, no ocultos.
- Reactivar la CI es un commit de cinco líneas por fichero, sin ADR nuevo:
  este queda como registro de por qué estuvo en pausa y desde cuándo.
