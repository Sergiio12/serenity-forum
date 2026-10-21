# Migración a Spring Boot 4 (B-38): estado, inventario y guion

**Estado (2026-10-14):** fase 0 hecha —inventario medido, puerta `make boot4-readiness` en
verde, dependencia muerta retirada—. **El salto en sí está bloqueado por el entorno**, no
por el código: ver «Por qué todavía no» y el guion del propietario. ADR: [0029](adr/0029-boot-4-en-dos-tiempos.md).

## Por qué todavía no

El cambio de versión es pequeño de escribir y grande de verificar. Para compilar y pasar
las 516 pruebas hacen falta los ~110 JAR de Boot 4 (Framework 7, Security 7, Hibernate 7,
Jackson 3, Tomcat 11, Flyway, Hibernate Validator 9, JUnit 6…) y en este entorno:

- **Maven Central no es alcanzable**; la API se compila contra el paquete offline de la rama
  `ci/deps-cache` (`scripts-agent-ai/bootstrap-deps.sh`), hoy con los JAR de Boot **3.5.4**
  (el `pom.xml` ya declara 3.5.16 desde la auditoría de seguridad S-01: ni siquiera ese
  salto menor está compilado aquí).
- El paquete solo lo regenera `deps-cache.yml`, y Actions está parado por facturación: las
  últimas ejecuciones fallan en 3 s con «recent account payments have failed» (ADR 0009).
- Descargar JAR de Spring de repositorios ajenos en GitHub (hay `.m2` subidos con Boot
  4.1.1) **se descarta**: sin suma de verificación contrastable con Central sería montar la
  plataforma sobre binarios de procedencia desconocida. Para dos JAR de prueba
  (`jakarta.mail`, `spring-context-support`, solo en el entorno del agente) se aceptó; para
  el *framework* entero, no.

Hacer el salto a ciegas —editar el pom, los imports y «dar por hecho» que compila— es
trabajo falso: queda prohibido por las reglas del proyecto.

## Inventario medido (`scripts-agent-ai/boot4-readiness.sh --inventory`)

La puerta cuenta en las fuentes los patrones que las guías oficiales (Spring Boot 4.0
Migration Guide, Spring Framework 7.0 Release Notes, Spring Security 7) señalan.

| Qué | Hoy | Qué toca en el salto |
| --- | --- | --- |
| `@MockBean`/`@SpyBean` | 0 (ya `@MockitoBean`) | nada |
| `javax.annotation`/`javax.inject` | 0 | nada |
| DSL de seguridad sin lambdas, `AntPathRequestMatcher` | 0 | nada; `requestMatchers(String…)` pasa a `PathPatternRequestMatcher` y nuestros patrones (`/api/**`, `/api/posts/*/location`) son válidos en `PathPattern` |
| Beans `HttpMessageConverter`, `Jackson2ObjectMapperBuilder`, `@JsonComponent` | 0 | nada |
| `HttpHeaders` usado como `MultiValueMap` | 0 (`set`, `setAllow`) | nada |
| Propiedades `spring.jackson.*`, `spring.dao.*` | 0 | nada |
| `@SpringBootTest` + MockMvc sin `@AutoConfigureMockMvc` | 0 (`BaseIntegrationTest` lo lleva) | import nuevo: `org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc` |
| `spring-security-test` | retirado en 2.116.0 (no se usaba; suite 516/516 sin el JAR) | nada |
| `@Mock`/`@Captor` sin `MockitoExtension` | 0 | nada |
| Imports Jackson 2 en `main` | 10 ficheros (`JsonNode`, `ObjectMapper`, `ObjectNode`, `ArrayNode`, `TypeReference`; `@JsonProperty` no cambia; `notification.Notice` y `NotificationService` desde v2.117.0) | `com.fasterxml.jackson.databind` → `tools.jackson.databind`, `com.fasterxml.jackson.core.type` → `tools.jackson.core.type`; `new ObjectMapper()` → `JsonMapper.builder().build()` en `HttpTechMetricSender`/`HttpTechSignalSender`; excepciones `JsonProcessingException` → `JacksonException` (unchecked) |
| Imports Jackson 2 en `test` | 50 ficheros (casi todos `JsonNode` vía `BaseIntegrationTest.jsonOf`) | mismo `sed` |
| Paquetes de Boot que se mueven | 3 ficheros (`AutoConfigureMockMvc`, `ServerProperties`, `Compression`, `LocalServerPort`) | `org.springframework.boot.webmvc.test.autoconfigure.*`, `org.springframework.boot.web.server.autoconfigure.ServerProperties`, `org.springframework.boot.web.server.test.LocalServerPort` (verificar en el javadoc 4.x al compilar) |
| SPI internas de Hibernate | 2 ficheros (`SearchIndexListener`, `SearchIndexConfiguration`: `PostInsert/Update/DeleteEventListener`, `EventListenerRegistry`, `Before/AfterTransactionCompletionProcess`) | Hibernate 7.1/7.2: comprobar firmas; es el punto con más riesgo de compilación |
| `AntPathMatcher` (spring-core) | 1 (`PublicRoutes`) | sigue existiendo en Framework 7; opcional pasar a `PathPatternParser` |
| Starters | `web`, `validation`, `security`, `mail`, `data-jpa`, `test` + `flyway-core`, `hibernate-envers`, `h2`, `postgresql`, `flyway-database-postgresql` | ver pom propuesto |

Fuera de la API: la SPA, `tools/`, `deploy/` y las migraciones no cambian. `schema-check`
reproduce las migraciones con H2 propio; `postgres-smoke` arranca la aplicación entera y es
la red de seguridad de Hibernate 7 (`ddl-auto: validate` contra las 52 migraciones).

## Pom propuesto (se aplica en la fase 1, no antes)

```xml
<parent>
  <groupId>org.springframework.boot</groupId>
  <artifactId>spring-boot-starter-parent</artifactId>
  <version>4.1.x</version>   <!-- la última de mantenimiento el día del salto -->
</parent>
<!-- main -->
spring-boot-starter-webmvc        (antes spring-boot-starter-web)
spring-boot-starter-validation
spring-boot-starter-security
spring-boot-starter-mail
spring-boot-starter-data-jpa
spring-boot-starter-flyway        (nuevo: flyway-core ya no basta solo)
hibernate-envers · h2 · postgresql · flyway-database-postgresql (sin cambio)
<!-- test: los starters de test traen spring-boot-starter-test -->
spring-boot-starter-webmvc-test
spring-boot-starter-security-test   (solo si algún test usa @WithMockUser; hoy ninguno)
spring-boot-starter-data-jpa-test
```

Se retiran los `<properties>` que fijan `tomcat.version`, `jackson-bom.version` y
`postgresql.version` (S-01): el BOM de 4.x ya trae versiones posteriores a los avisos; la
puerta `make deps-check-maven` lo confirma contra la GitHub Advisory DB.

No se añade `spring-boot-starter-classic`: con el inventario de arriba el camino directo
es corto y los *classic starters* solo retrasan el descubrimiento de imports.

## Guion del salto (fase 1)

Precondición (propietario): reactivar la facturación de Actions y lanzar a mano
`deps-cache.yml` (`gh workflow run deps-cache.yml --ref <rama>`) **con el pom ya en 4.x**
en esa rama; después `scripts-agent-ai/bootstrap-deps.sh` restaura el paquete nuevo. Sin
eso, el salto solo puede hacerse en un entorno con Maven Central.

1. Rama `b-38-boot4` desde la última versión; `make check` en verde antes de tocar nada.
2. Pom de arriba. `mvn -q dependency:tree > /tmp/arbol.txt`; revisar que no quede ningún
   `com.fasterxml.jackson.core:jackson-databind` arrastrado salvo `jackson-annotations`.
3. Imports mecánicos:
   ```sh
   grep -rl 'com.fasterxml.jackson.databind' apps/api-java/src | xargs sed -i 's/com\.fasterxml\.jackson\.databind/tools.jackson.databind/g'
   grep -rl 'com.fasterxml.jackson.core.type' apps/api-java/src | xargs sed -i 's/com\.fasterxml\.jackson\.core\.type/tools.jackson.core.type/g'
   ```
   y a mano los cuatro paquetes de Boot que se mueven (`AutoConfigureMockMvc`,
   `ServerProperties`, `Compression`, `LocalServerPort`).
4. `make api-build`; arreglar lo que Hibernate 7 cambie en `SearchIndexListener`
   (`requiresPostCommitHandling`, registro de *listeners*) y las excepciones de Jackson 3
   (`JacksonException` ya no es *checked*: quitar `catch (JsonProcessingException)` que
   deje de compilar).
5. `make api-test` (516) y `make postgres-smoke` (migraciones + recorrido real): la
   serialización de fechas/`Instant`, el orden de propiedades en JSON y los `null` son lo
   que más cambia entre Jackson 2 y 3; `OpenApiDocumentTest`, `ProblemResponsesTest`,
   `MemberExportFlowTest` y los `api-surface` *snapshots* son los que lo detectan. Si algo
   se desvía y no se quiere tocar el contrato, `spring.jackson.use-jackson2-defaults=true`
   es el puente documentado (y se anota como deuda).
6. Humo real: `scripts-agent-ai/api-run.sh` + `scripts-agent-ai/humo-api.py`; comprobar
   cabeceras de seguridad, compresión (`HttpCompressionLiveTest`) y SSE
   (`/api/notifications/stream`), que dependen de Tomcat 11.
7. `make check` completo; `deps-check-maven` sin avisos abiertos; CHANGELOG **mayor**
   (3.0.0: cambia la plataforma, no el contrato HTTP; si el contrato JSON cambiara en algo
   observable, documentarlo en «Cambiado»); ADR 0029 pasa de «aceptada» a «aplicada» con
   fecha; `docs/TECHNICAL-AUDIT.md`, `README` (badges y tabla de versiones) y este
   documento se actualizan con las versiones reales.

Criterio de aceptación: mismas 516+ pruebas en verde en H2 y PostgreSQL, `api-surface` sin
diferencias no explicadas, `humo-api.py` igual que antes, y ningún aviso crítico/alto
abierto en `deps-check-maven`.

Vuelta atrás: la rama se descarta; en producción el salto se despliega como cualquier
versión (`deploy/`), con la base de datos intacta (no hay migración nueva en el salto).

## Mientras tanto

- `make boot4-readiness` (en `make check` y en la CI) impide que vuelvan a entrar los
  patrones ya retirados: es barata (grep) y mantiene el inventario honesto.
- La línea 3.5 no recibe más parches OSS desde 2026-06: `deps-check-maven` sigue vigilando
  los avisos y S-01 fijó Tomcat/Jackson/pgjdbc por encima de los conocidos. Un aviso nuevo
  que solo se corrija en 7.x es el disparador para priorizar la precondición del guion.
