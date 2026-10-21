# ADR 0015: observabilidad por tracción y contrato generado desde el código

- **Estado**: aceptada
- **Fecha**: 2026-10-09
- **Decide**: cómo se deja leer el proceso desde fuera (métricas Prometheus)
  y cómo se publica el contrato de la API (OpenAPI) sin añadir una
  dependencia de ejecución ni una segunda fuente de verdad

## Contexto

Desde la 2.22.0 la observabilidad técnica se **empuja**: `TechSignalEmitter`
y `TechMetricCollector` envían incidentes y ventanas de métricas al servicio
externo `technical-audit-rs` (ADR 0007, `docs/TECHNICAL-AUDIT.md`) y el foro
no guarda ni muestra nada de eso. Funciona, pero deja fuera al despliegue
corriente de 2026: un Prometheus o un Grafana Agent que **tira** de un
`/metrics` cada quince segundos y no sabe recibir nada. Quien quiera
alertar sobre errores 5xx o sobre el montículo tenía que levantar el
servicio de auditoría entero.

El contrato de la API, por su parte, vive a mano en `docs/API.md`.
`api-surface-map` (2.88.0) garantiza que ese manual y los controladores no
se separen, pero un manual en Markdown no genera un cliente ni se carga en
un validador. Un documento OpenAPI escrito a mano sería una tercera copia,
y una tercera copia se desvía.

Las dos piezas se habían dejado como «pendiente» de B-10 con una condición:
**sin dependencia nueva de ejecución** (R27). Micrometer con el registro de
Prometheus y springdoc-openapi resolverían ambas en una tarde, al precio de
dos árboles de dependencias que hay que vigilar, un *classpath* de anotaciones
que invita a decorar controladores y, en springdoc, una exposición por defecto
(`/v3/api-docs`, Swagger UI) que luego hay que cerrar.

## Decisión

### Métricas: `GET /api/metrics` escrito a mano, con puerta de operador

1. **Formato de texto de Prometheus (0.0.4)**, generado por `PrometheusText`:
   `# HELP`, `# TYPE` y una muestra por línea. Son cincuenta líneas; el
   formato no cambia desde 2014 y OpenMetrics lo acepta.
2. **Qué se expone**: solo números que el proceso ya conoce. Los contadores de
   vida de `TechMetricCollector` —peticiones, errores por clase 4xx/5xx,
   duración acumulada y máxima—, el montículo y los hilos de la JVM, el
   tiempo de proceso, los contadores por proveedor de `AiGateway` (llamadas,
   fallos, respaldos, cortacircuitos abierto), los rechazos de `RateLimiter`
   por ámbito (desde 2.93.0) y la versión como etiqueta de
   `serenity_build_info`. Si el servicio de auditoría está configurado, el
   estado de su cola. **Ninguna consulta a la base de datos**: un raspador
   cada quince segundos no debe costarle nada al foro, y los números de
   negocio (hilos, miembros) ya los sirve `/api/stats`.
3. **Contadores de vida separados de la ventana**: `TechMetricCollector`
   reseteaba sus contadores en cada publicación hacia el servicio externo y
   ni siquiera contaba cuando ese servicio no existía. Los totales de vida se
   llevan aparte y siempre; el raspador hace sus propias ventanas con
   `rate()`.
4. **Puerta**: un **token de operador** en `serenity.metrics.token`
   (`SERENITY_METRICS_TOKEN`), enviado como `Authorization: Bearer` y
   comparado con `MessageDigest.isEqual`. Sin token configurado la ruta
   responde **404**: una instalación que nadie raspa no tiene nada que
   esconder porque no tiene puerta. Con token ausente o incorrecto, **403**.
   Un JWT de ADMIN también recibe 403: la franja del ADR 0007 separa
   administrar el foro de operar el proceso, y una cuenta de la comunidad
   comprometida no debe abrir el panel de la máquina. `JwtAuthenticationFilter`
   ignora los *bearer* que no son JWT, así que el token de operador no se
   confunde nunca con una sesión.

### Contrato: `GET /api/openapi.json` generado por reflexión

1. **Fuente**: `RequestMappingHandlerMapping`, es decir, lo que Spring ha
   mapeado de verdad. `OpenApiDocumentBuilder` recorre cada ruta bajo `/api`
   y lee de la anotación y de la firma lo que ya está escrito: `@PathVariable`,
   `@RequestParam` (obligatoriedad y valor por defecto), `@RequestHeader`,
   `@RequestBody`, `@RequestPart` (→ `multipart/form-data`), `@ResponseStatus`
   (201/204), `produces`, y el tipo devuelto (`ResponseEntity<T>` se
   desenvuelve, `void` no tiene cuerpo, `SseEmitter` es `text/event-stream`,
   `Resource` es binario).
2. **Esquemas**: `SchemaRegistry` convierte los `record` en esquemas con
   nombre bajo `components/schemas`, también los genéricos
   (`PageResponseThreadListItemDto`), y copia las restricciones de Bean
   Validation (`@NotBlank` → `required` + `minLength`, `@Size`, `@Min`/`@Max`,
   `@Pattern`, `@Email`). Un `record` que se contiene a sí mismo resuelve por
   referencia. No hay anotaciones nuevas en los controladores: lo que el
   código no expresa (intención, límites, ejemplos) sigue en `docs/API.md`,
   que es la fuente de **intención**; el JSON es la fuente de **forma**.
3. **Seguridad declarada desde la misma lista que se aplica**: las rutas
   anónimas se marcan con `security: []` consultando `PublicRoutes`, la clase
   de la que `SecurityConfig` toma sus `permitAll`. El documento no puede
   decir que una ruta es pública sin que lo sea.
4. **Público y cacheado**: el documento se construye en la primera petición y
   se guarda para la vida del proceso; se sirve con `Cache-Control:
   max-age=300`. Es público porque un generador de clientes lo necesita antes
   de tener sesión y porque no dice nada que `docs/API.md` no diga ya.
5. **Versión única**: `ApplicationVersion` lee una vez la versión
   (`BuildProperties`, manifiesto o `dev`) y la comparten salud, métricas y
   contrato.

## Alternativas descartadas

- **Micrometer + `micrometer-registry-prometheus`**: resuelve histogramas y
  percentiles que aquí no se exponen; a cambio, dos dependencias más y un
  registro global que el resto del código empezaría a usar sin criterio.
  Si algún día hacen falta percentiles por ruta, se añade entonces, con la
  cardinalidad decidida (R27).
- **Spring Boot Actuator** (`/actuator/prometheus`): trae consigo una docena
  de *endpoints* que hay que cerrar uno a uno y su propio modelo de
  seguridad. Lo que se quería era una ruta.
- **springdoc-openapi**: genera un documento más rico (ejemplos, `@Schema`),
  pero empuja a anotar los controladores para que lo sea, expone Swagger UI
  por defecto y añade un árbol de dependencias de ejecución. El generador
  propio hace lo que un cliente necesita; cuando necesite más, la respuesta
  es primero mejorar `SchemaRegistry`.
- **OpenAPI escrito a mano o exportado al repositorio**: una tercera copia.
  `api-surface-map` ya vigila que el manual no se separe del código; un
  archivo JSON en Git necesitaría otro vigilante.
- **Abrir `/api/metrics` con el rol ADMIN**: mezcla la franja de comunidad
  con la de operación (ADR 0007) y convierte una cuenta de moderación robada
  en un panel del proceso. El token de entorno vive donde viven los demás
  secretos de despliegue.

## Consecuencias

- Un Prometheus corriente puede alertar sobre el foro sin levantar
  `technical-audit-rs`; las dos vías conviven y leen los mismos contadores.
- Añadir una ruta la publica sola en `/api/openapi.json`; la puerta de
  calidad (`OpenApiDocumentTest`) comprueba que cada ruta mapeada aparezca
  una vez y que ninguna referencia quede colgando, así que un tipo de
  retorno que `SchemaRegistry` no sepa describir se verá en la revisión como
  un esquema vacío, no como una excepción en producción.
- Un nuevo *endpoint* público debe añadirse a `PublicRoutes`, no a
  `SecurityConfig` directamente; la lista aparece en dos lectores a la vez.
- Lo que el documento no sabe: percentiles por ruta, ejemplos de cuerpo,
  descripciones de operación. Se aceptan como límite conocido.

## Revisión 2.129.0 (B-59): los subsistemas que no se veían

El punto 2 se amplía sin tocar su regla. Tres cosas podían degradarse sin que
la exposición lo contara: el **pool de conexiones** (una base de datos
saturada se manifiesta primero como hilos esperando conexión y solo después
como 5xx), el **índice de búsqueda propio** (ADR 0025: su coste por consulta
y sus reconstrucciones) y el **correo saliente** (ADR 0024: un relé que
cambia de contraseña no rompe el foro, por eso nadie lo notaría). Las tres
fuentes son números en memoria del proceso —`HikariPoolMXBean`,
`SearchMetrics`, `MailMetrics`— y llegan al controlador en un único bean
`MetricSources`, así que la regla «ninguna consulta a la base de datos» se
mantiene. `MeteredOutboundMail` envuelve solo al adaptador SMTP: el adaptador
apagado no cuenta porque nada pasa por él, y el grabador de las pruebas
tampoco. Descartado: Micrometer/Actuator (R27 y el punto 1: cincuenta líneas
siguen bastando) y leer `search_index_state` en cada raspado (sería la
primera consulta de la exposición; el último informe se guarda en memoria).

## Verificación

- `MetricsEndpointTest`: sin cabecera 403, token incorrecto 403, JWT de ADMIN
  403, token correcto 200 con `text/plain; version=0.0.4; charset=utf-8` y
  `Cache-Control: no-store`; cada línea no comentada es `nombre valor` con
  valor numérico; sin token configurado, `NotFoundException`.
- `TechMetricCollectorTest`: los totales de vida se llevan aunque el servicio
  de auditoría no esté configurado.
- Desde 2.129.0: `MetricsEndpointTest` comprueba las familias del pool, del
  índice y del correo; `SmtpOutboundMailTest` cuenta aceptados y rechazados a
  través de `MeteredOutboundMail`; `SearchIndexFlowTest` ve crecer las
  consultas y las reconstrucciones en `SearchMetrics`.
- `OpenApiDocumentTest`: el conjunto `método ruta` del documento coincide
  exactamente con el de `RequestMappingHandlerMapping`; `operationId` únicos;
  parámetros de ruta y consulta con tipo, obligatoriedad y valor por defecto;
  cuerpo de `login` con `required` y `maxLength` leídos de Bean Validation;
  `multipart/form-data` para el avatar; `text/event-stream` para SSE; 204 sin
  cuerpo; `security: []` solo en rutas públicas; esquema genérico de página;
  propiedad calculada con `@JsonProperty`; ningún `$ref` colgante.
