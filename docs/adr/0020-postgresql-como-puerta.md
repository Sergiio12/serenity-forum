# ADR 0020 — PostgreSQL es puerta: smoke real en cada verificación

**Estado:** aceptada · **Fecha:** 2026-10-10 · **Versión:** 2.104.3

## Contexto

La suite de la API (481 pruebas) corre sobre H2 en memoria: rápida, sin
infraestructura, y por eso la puerta de calidad local y de la CI. El motor de
producción es PostgreSQL (`compose.postgres.yml`, perfil `prod,postgres`), con
su propio dialecto de cada migración en `db/migration-postgres`.

Hasta la 2.104.3 lo único que tocaba PostgreSQL era `PostgresSmokeTest`,
condicionado a una variable de entorno y lanzado desde un flujo de GitHub
Actions que solo arrancaba a mano (y que, con Actions en pausa —ADR 0009—,
nadie lanzaba). La primera vez que corrió de verdad encontró que **ningún
despliegue sobre PostgreSQL podía pasar de la migración V26**: la V27 del
dialecto usaba una grafía de H2. También encontró que la exportación de datos
hacía un `INSERT` dentro de una transacción de solo lectura, que H2 tolera y
PostgreSQL rechaza. Dos defectos de producción invisibles para 481 pruebas en
verde, y una herramienta de paridad (`schema-map`) que daba los dos dialectos
por iguales porque ignoraba justo la sentencia que fallaba.

## Decisión

1. **El smoke de PostgreSQL forma parte de `make check`** (`make postgres-smoke`)
   y de `ci.yml` (estado `PostgreSQL 16 (migraciones y recorrido real)`, colgado
   del resumen). No sustituye a la suite sobre H2: la complementa con lo que H2
   no puede ver. Arranca la aplicación entera (migraciones del dialecto,
   `ddl-auto: validate`), comprueba que el historial de Flyway tiene una fila
   por fichero —el número se lee del classpath, no se escribe a mano— y recorre
   por HTTP los caminos que se comportan distinto en PostgreSQL (escrituras,
   búsqueda, exportación en transacción de solo lectura, colas de la consola).
   Desde la 2.104.6 barre además todos los GET que Spring publica (B-29) y
   desde la 2.104.11 recorre las escrituras como tres historias
   (`PostgresWriteSmokeTest`: miembro, moderación con el camino de crisis,
   administración), donde cada paso debe responder 2xx y los fallos se
   anotan en lugar de lanzarse, para que uno no tape a los siguientes (B-34).
2. **En local no hace falta Docker ni un servidor instalado.**
   `bootstrap-tools.sh` instala `pgserver` desde PyPI con `--no-deps` (solo se
   usan sus binarios: PostgreSQL 16 completo, ~33 MB, ruedas para Linux, macOS
   y Windows) y el script levanta un clúster efímero: `initdb` en una carpeta
   temporal, puerto libre de `127.0.0.1`, `fsync=off`, destruido al salir pase
   lo que pase. Con `SERENITY_DB_URL` se usa un servidor propio. Sin ninguno de
   los dos el objetivo avisa y se salta; con `TOOLS_STRICT=1` (la CI) falta es
   fallo, el mismo criterio que para Ruff y ShellCheck (ADR 0004, B-25).
3. **En la CI el smoke va por Maven**, no por el paquete offline: el driver y
   `flyway-database-postgresql` son `runtime` en el pom y Maven los resuelve
   siempre, mientras que el paquete de `ci/deps-cache` solo los trae si se
   regeneró después de añadirlos. En local, `require_bundle_jars` convierte un
   paquete desfasado en un mensaje que dice qué regenerar.
4. **La paridad de dialecto también se lee.** `schema-map` entiende renombrados,
   cambios de tipo y de nulabilidad (así `docs/SCHEMA.md` vuelve a ser verdad) y
   `make schema-parity` rechaza en la carpeta PostgreSQL las grafías que solo
   H2 acepta. Es un aviso en milisegundos; la prueba de verdad sigue siendo el
   smoke.
5. **Una migración PostgreSQL que nunca pudo ejecutarse se corrige en el sitio.**
   La regla «una migración publicada no se edita» protege los checksums de lo
   ya aplicado; PostgreSQL deshace una migración fallida sin anotarla, así que
   V27 no estaba aplicada en ninguna instalación y no hay nada que preservar.
   Si alguna vez una migración defectuosa hubiera llegado a aplicarse, el
   camino sería una migración nueva, no esta excepción.

## Alternativas descartadas

| Alternativa | Por qué no |
| --- | --- |
| Testcontainers | Dependencia nueva de test (R27) y Docker obligatorio en cada máquina; el entorno sin red del proyecto no lo tiene. |
| Ejecutar las 481 pruebas sobre PostgreSQL | Se hizo una vez para medir: 472 pasan y las 10 restantes son del arnés (contextos que fijan su propia URL H2, datos compartidos entre contextos sobre una base única). Arreglar el arnés para una ejecución de varios minutos más por push no compensa frente a un smoke de 30 s que recorre lo que cambia de motor. Queda como ejecución manual (`SPRING_PROFILES_INCLUDE=postgres` + `SPRING_DATASOURCE_*`). |
| Mantener el flujo manual aparte | Es exactamente lo que dejó V27 rota durante veintidós versiones. |
| Regenerar el paquete offline con los JAR de PostgreSQL desde este cambio | No se puede sin Maven Central; queda como acción de la propietaria (`deps-cache.yml`). Mientras tanto el smoke local lo dice en claro. |

## Consecuencias

- `make check` tarda ~30 s más y necesita `make tools-setup` actualizado.
- Cada migración nueva se comprueba tres veces antes de publicarse: la suite H2,
  `schema-parity` (forma y grafía) y el smoke sobre PostgreSQL real.
- Un servicio `@Transactional(readOnly = true)` no puede delegar en nada que
  escriba. La guía de contribución lo recoge.
- El contrato público no cambia; la exportación solo deja de escribir.
