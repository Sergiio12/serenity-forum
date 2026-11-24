# Arquitectura — Serenity Forum

Decisiones de diseño del proyecto: cómo está organizado, por qué, y cómo evoluciona.
Complemento de `README.md` (instalación y funcionalidades) y `API.md` (contrato REST).

## Visión general

```
Navegador (Angular 22, SPA)
   │  /api/** vía proxy de desarrollo (proxy.conf.json)
   ▼
Spring Boot 3.5 (Tomcat embebido, :8080)
   │  Controladores REST → Servicios (@Transactional) → Repositorios (Spring Data JPA)
   │                                                    │
   │  Spring Security: filtro JWT + reglas por ruta     ▼
   │  Flyway: migraciones V1–V46                H2 embebida (fichero)
   ▼
Estado del foro: usuarios, hilos, mensajes, trofeos, denuncias…
```

## Decisiones fundamentales

| #  | Decisión | Justificación |
| -- | -------- | ------------- |
| V1 | Monolito Spring Boot único | Un foro comunitario no necesita microservicios; un despliegue, una base, cero orquestación. |
| V2 | Java 21 LTS + Spring Boot 3.5 | Soporte largo plazo; el stack más maduro para APIs transaccionales. |
| V3 | Angular 22 standalone + signals | Componentes sin módulos Ng, estado reactivo sin librerías externas; se sube una versión mayor cada vez, con la suite completa como red (ADR 0017). |
| V4 | H2 embebida en fichero | Cero infraestructura: la base vive en `apps/api-java/data/`, se copia y se borra sin ceremonia. El dialecto `MODE=LEGACY` mantiene compatibilidad. |
| V5 | Flyway con migraciones inmutables | El esquema evoluciona con ficheros `V{n}__*.sql` que nunca se editan tras aplicarse: cualquier base antigua se pone al día sola al arrancar. |
| V6 | JWT sin estado + BCrypt | Escala sin sesiones de servidor; contraseñas con factor de trabajo estándar. |
| V7 | Paquetes por dominio | `auth`, `thread`, `post`, `user`, `moderation`… cada paquete contiene sus controladores, servicios, repositorios y DTOs: un cambio de una funcionalidad toca un paquete. |
| V8 | DTOs explícitos (records) | La API nunca expone entidades JPA: contratos estables y sin lazy-loading accidental. |
| V9 | Tests de integración MockMvc | Cada flujo se prueba sobre el contexto real con H2 en memoria: la cobertura no depende de mocks frágiles. |
| V10 | Sistema de diseño propio (SCSS, tokens) | Estética XenForo/oscura con variables CSS (`--panel`, `--brand`…), sin frameworks CSS. |
| V11 | Iconos SVG inline propios | Sin dependencias de iconos: un componente `IconComponent` con paths con nombre. |
| V12 | Presencia por heartbeat | El usuario marca actividad al pedir datos; `presence` calcula conectados con ventana de minutos. |
| V13 | Historial de ediciones inmutable | Cada edición crea una revisión (`edithistory`); restaurar crea una revisión nueva, nunca borra historia. |
| V15 | Bajas como tumbas | Eliminar una cuenta marca `deleted_at`: sin login, invisible en listados y con perfil 404, pero sus mensajes conservan el historial y su nombre queda reservado. El filtro JWT invalida sus tokens y la protección abarca a todo el equipo. |
| V16 | Configuración en tabla clave/valor | Nombre, lema, normas y apertura del registro viven en `site_settings`: la administración los cambia sin redeploy y el registro cerrado se aplica en el endpoint de alta. |
| V17 | Muro con conversación | Cada publicación del muro admite comentarios anidados con likes propios; los DTOs traen `likesUsernames` para las cajas «A X le gusta esto.» y el borrado de un post limpia sus comentarios. |
| — | Identidad única | El nombre de usuario es el identificador público único: validado por patrón, comprobación de disponibilidad en vivo y lista de nombres reservados del equipo. |
| — | Hilos relacionados | La relación entre hilos se calcula en memoria: etiquetas compartidas primero (orden por respuestas) y respaldo con lo último del mismo foro; `GET /threads/{id}/similar` es público y cacheable. |
| — | Contadores globales | Las cifras del foro (hilos y mensajes) solo cuentan contenido visible: los hilos borrados blandamente y sus mensajes quedan fuera de `GET /stats`. |
| — | Blindaje propio | Sesiones HS256 (codec manual, comparación de firma en tiempo constante), limitador de ventanas deslizantes en memoria, filtro de modo privado y cabeceras de endurecimiento: todo en `security/`, sin dependencias externas. El registro de seguridad (`audit_log`) se escribe en transacciones propias para sobrevivir a rollbacks. |
| V14 | Cumpleaños con cálculo en memoria | `birth_date DATE` en `users`; `BirthdayService` calcula próximo aniversario (clamp 29-F→28-F) y ordena hoy primero. El RSS (`feed`) es solo lectura sobre datos existentes. |
| V29 | Diario de eventos único | `event_journal` con canal, nivel, actor, IP y `correlation_id`. Retirada en V35: era un espejo de `audit_log` y `moderation_log` sin ningún lector. La correlación que aportaba viaja ahora en el detalle de `audit_log`. |
| V30–V32 | Claves públicas antes que PK | Las URL de contenido nombran por `public_key` (UUID con backfill): hilos y conversaciones (V30), posts (V31) y muro de perfil (V32); los `*Refs` aceptan la referencia dual —clave desde el navegador, PK desde consolas staff— así la superficie pública no enumera ni adivina. |
| — | Límites anti-abuso en la propia app | Además del muro de autenticación por IP, el sondeo de nombres (60/h/IP) y los canales de creación por cuenta (hilos 5/h, respuestas 60/h, muro 30/h, privados 120/h, reportes 10/h) cortan el spray de spam sino de que comprometida una cuenta; toda paginación pasa por `Pagination.limited` (techo 100). El SSE se abre con tickets de un uso ligados a la cuenta, nunca con el token en la URL. |
| — | Presupuesto de consultas por página | Cada listado cuesta un número fijo de sentencias SQL, sea cual sea su número de filas: las relaciones que la página pinta viajan con la consulta principal (`join fetch` con `countQuery` propia), las fichas de miembro se leen con `UserMapper.toCards` (una lectura de ajustes para toda la página, nunca `toCard` dentro de un bucle) y lo que no cabe en el join se resuelve por lotes (`findWithRelationsByIdIn`, `findOpeningPosts`, `findLatestByConversationIdIn`). `QueryBudgetTest`, `ListingQueryBudgetTest` y `WidgetQueryBudgetTest` miden con las estadísticas de Hibernate y fijan el presupuesto medido de cada página; una vuelta a «una consulta por fila» falla en CI. |
| V18 | Monorepo `apps/` + `tools/` | Las aplicaciones desplegables viven en `apps/` y el software propio que no se despliega, en `tools/`. El nombre de cada aplicación dice primero el rol y después el lenguaje (`api-java`, `web-angular`): con varios lenguajes en el repositorio, el sufijo evita tener que abrir el directorio para saber con qué se compila. Las herramientas se llaman por lo que hacen, no por cómo están escritas. |

## Estructura del repositorio y nombres de directorio

```
apps/api-java/        API REST: Spring Boot 3.5, Java 21, H2 + Flyway
apps/web-angular/     SPA: Angular 22 standalone, signals, SCSS propio
technical-audit-rs/   módulo EXTERNO de auditoría técnica (Rust, sin crates): otro proceso,
                      otra base de datos (SQLite), otra autenticación. No es una aplicación
                      del producto y por eso no vive en apps/: la administración funcional
                      no puede leerlo ni verlo.
tools/versioning/     versionado SemVer y CHANGELOG del proyecto (Python, sin dependencias)
tools/audit-viewer/   visor de escritorio del registro de auditoría (Python + Tkinter)
tools/deps-audit/     política de dependencias sobre `npm audit` (Python)
tools/guard/          auditor estático del repositorio (Zig, binario único)
tools/doctor/          diagnóstico integral del entorno: versiones, migraciones, config, artefactos, puertos y vida (Python)
tools/schema-map/      mapa vivo del esquema a partir de las migraciones Flyway: resumen, docs y Mermaid (Python)
tools/a11y-audit/      auditor de contraste WCAG AA de los tokens del tema, con política en .a11y-audit.json (Python)
scripts/              PowerShell para Windows 10 (28 .ps1) + suite E2E en navegador
scripts-agent-ai/     shell para Linux y macOS: build/test/lint/run + bootstraps
deploy/               despliegue de referencia en contenedores: Dockerfile de la API (JRE 21)
                      y de la SPA (nginx con proxy a /api), compose.yml con H2 en volumen
docs/                 decisiones y contratos (ARCHITECTURE, API, BUNDLE-AUDIT, ROADMAP)
.github/              CI, plantillas, políticas de contribución y seguridad
```

**Por qué los nombres llevan rol y lenguaje.** El rol (`api`, `web`) dice qué hace
cada aplicación y es lo que se lee al hablar del proyecto; el lenguaje
(`java`, `angular`) dice con qué se construye, que en un repositorio con
cuatro lenguajes es información útil y no un detalle de implementación.
Es la convención que usan los monorepos políglotas (por ejemplo
`apps/api-go` junto a `apps/api-java` en un mismo `apps/`): el `apps/` de
Nx y Turborepo, con el sufijo del lenguaje cuando hay más de uno.

**Por qué no se llaman `angular-cli` ni `java-cli`.** Los nombres por herramienta
envejecen mal: `angular-cli` es además el nombre del compilador oficial de
Angular (`@angular/cli`), y `java-cli` sugeriría un programa de consola
donde hay un servicio web. Kubernetes (`cmd/`, `pkg/`), el núcleo Linux
(`arch/`, `drivers/`) o VS Code (`src/vs/`) nombran por función o dominio,
no por el binario que los compila.

**Regla de crecimiento.** Un directorio nuevo en `apps/` o en `tools/` entra con
su README, sus pruebas y su entrada en la CI, en el mismo commit. Si
apareciera un tercer desplegable (móvil, BFF, trabajador en segundo plano),
`apps/` ya está preparado: no hay que reorganizar el repositorio.

## Herramientas propias (`tools/`)

Software del proyecto que no se despliega: se ejecuta en la máquina de quien
desarrolla y en la CI. Son nueve y el catálogo vive en
[`tools/README.md`](../tools/README.md); aquí no se duplica. Llegó a haber tres
copias manuales de este inventario y se desincronizaron —la de esta página listaba
cuatro de las nueve y las llamaba «los tres»—, así que el inventario se mantiene
en un solo sitio y desde los demás se enlaza.

Lo que sí es decisión de arquitectura:

- **Ninguna tiene dependencias de ejecución.** Python y Zig solo con su biblioteca
  estándar; el único ingrediente externo es el compilador de Zig, que
  `scripts-agent-ai/bootstrap-tools.sh` trae como rueda de PyPI a un entorno aislado. El
  porqué de estos lenguajes, en [`adr/0002`](adr/0002-lenguajes-de-las-herramientas.md).
- **La política vive fuera del código** —`.guard`, `.deps-audit.json`,
  `.a11y-audit.json`—: cambiar una regla es un cambio de datos revisable en el diff.
- **Códigos de salida encadenables** (`0` correcto, `1` hallazgos, `2` uso
  incorrecto), para que el `Makefile` y la CI las compongan.

## Paquetes del backend (`com.serenity.forum`)

**39 paquetes, uno por dominio** (V7): cada uno con sus controladores, servicios,
repositorios y DTOs, así que un cambio de una funcionalidad toca un paquete. El
inventario está en el `README`; la tabla que había aquí era otra copia y había
perdido cuatro paquetes (`access`, `mood`, `security`, `tag`).

De esos 39, cuatro son decisiones documentadas aparte y conviene no leerlos como un
paquete más: **`moderation`** aplica el límite de roles del ADR 0007 (lo confidencial
y la configuración, ADMIN; las consolas de trabajo, staff) y atraviesa hilos,
mensajes, muro, conversaciones y usuarios; **`audit`** implementa el ADR 0006, con
`/api/admin/records/**` consultando por **SQL nativo** las filas que el filtro de
visibilidad ya no carga; **`ai`** es el puerto de IA del ADR 0014; **`openapi`** genera
el contrato del ADR 0015.

### Puerto de IA (`ai`, ADR 0014)

No hay «módulo de IA»: hay una identidad (`AiProvider`: id, `AiLocality`
LOCAL/EXTERNAL, capacidades) y una única puerta por la que se le llama
(`AiGateway`). La puerta no conoce la tarea; impone lo que toda tarea debe
respetar: presupuesto de tiempo por llamada (`serenity.ai.timeout-millis`),
hilos acotados, cortacircuitos por proveedor (N fallos seguidos lo apartan una
ventana; una sonda lo readmite), *fallback* obligatorio —quien llama siempre
recibe respuesta— y contadores sin contenido. En el arranque **rechaza** cualquier
proveedor `EXTERNAL` mientras `serenity.ai.allow-external` sea falso: un
proveedor que saque texto del servidor es una decisión escrita del propietario,
no una dependencia que alguien añade.

Los puertos de dominio los define quien los consume, no el paquete `ai`:
`safety.RiskClassifier extends AiProvider` es el primero (capacidad
`RISK_CLASSIFICATION`). La implementación que se envía es `LocalRiskClassifier`
(`local-rules`): lee el léxico curado por la administración y mira las palabras
alrededor de cada coincidencia (`RiskCues`: negación en las tres palabras
anteriores, tono de broma en la misma frase o la siguiente). Solo puede **bajar**
una señal alta a media cuando *todas* las coincidencias están atenuadas; nunca
inventa vocabulario, nunca sube severidad, nunca bloquea. `SafetyScreener` es lo
que llama el resto del dominio: pasa por la puerta y, si el clasificador no
responde a tiempo, contesta el léxico a secas. Cada señal guarda quién produjo el
veredicto (`assessed_by`) y una frase para quien revisa (`assessment_note`), así
la cola enseña cuándo intervino una regla automática. Las demás capacidades
(moderación, recomendación, *embeddings*, asistente) se añadirán al enum cuando
exista un consumidor, no antes.

### Pausa de bienestar (`user`, `notification`, ADR 0016)

Una sola columna (`user_settings.quiet_until`, V48) y una regla: mientras está en el
futuro, `NotificationService` **guarda** cada notificación social (`NotificationType.isSocial()`:
respuestas, menciones, reacciones, mensajes, muro, seguidores, soluciones, etiquetas)
pero no la empuja por SSE ni por Web Push; las de seguridad y moderación se entregan
siempre. `SelfDto.quietUntil` se lo cuenta a la SPA en cada arranque y la cabecera
esconde los contadores (campana, mensajes, racha de ánimo). Nada se borra ni al pausar
ni al reanudar: al terminar, lo acumulado está en la campana con su recuento. La API
limita la petición a 30 días y la persona puede terminarla antes desde Ajustes.

### Resumen semanal por correo (`mail`, ADR 0024)

El único correo que envía el foro, y solo a quien lo pidió dos veces. `OutboundMail` es el
puerto (`SmtpOutboundMail` con Jakarta Mail cuando hay `serenity.mail.host`,
`DisabledOutboundMail` si no; `MailConfiguration` elige a mano). `EmailDigestService` lleva
la suscripción —pendiente al pedirla desde Ajustes, activa solo con el enlace firmado del
correo, baja sin sesión desde el enlace de cada resumen—, `MailTokenService` firma esos
enlaces (HMAC-SHA256, clave derivada del secreto JWT, sin tabla), `EmailDigestComposer`
escribe el texto plano con titulares públicos (hilos vigilados con respuestas, hilos nuevos en
etiquetas vigiladas, lo más comentado; nada privado, nada de extractos; vacío = sin correo) y
`EmailDigestScheduler` lo envía los lunes si `serenity.mail.digest.enabled`, acotado y
destinatario a destinatario. La baja de cuenta (ADR 0018) borra la fila y su historial.

### Índice de búsqueda propio (`search`, ADR 0025)

El buscador de hilos y mensajes no recorre `LIKE %q%` sobre las tablas: lee dos tablas
invertidas (`search_thread_terms`, `search_post_terms`) sin ninguna dependencia nueva.
`SearchAnalyzer` es el contrato de los dos lados (documento y consulta): minúsculas, sin
acentos, troceo por letras y dígitos, lista corta de palabras vacías en castellano y raíz
ligera de plural; `VERSION` cambia cuando cambia su salida y el arranque reconstruye el
índice si el guardado (`search_index_state`) lo construyó otra versión. `SearchIndexWriter`
reescribe las filas de un documento leyéndolo de su tabla (título, nombre del foro, etiquetas
y sinónimos para el hilo; el texto para el mensaje) con un *upsert* por motor (`SearchSql`:
`MERGE` en H2, `ON CONFLICT` en PostgreSQL). `SearchIndexListener` es un oyente de Hibernate
(`PostInsert/Update/Delete`) que anota los ids que toca cada transacción —solo si cambió una
propiedad indexada— y los reescribe en la **misma conexión justo antes del commit**
(`BeforeTransactionCompletionProcess`, después del *flush*): un *rollback* se lleva también
el índice y ningún punto de escritura tiene que acordarse de él. `SearchIndexQuery` responde
página y total en una sola sentencia (`COUNT(*) OVER ()`), exige **todos** los términos
(`HAVING` sobre un `CASE` por término), toma el último como prefijo desde tres letras y
resuelve la visibilidad (borrado, cuarentena, revisión) y los filtros uniendo con las tablas
de origen, nunca copiándolas al índice. `SearchIndexRebuilder` reconstruye por lotes de 200
en transacciones cortas al arrancar si hace falta y bajo demanda (`POST /api/admin/search/reindex`).
Los miembros siguen buscándose por fragmento de nombre, como en el listado.

### Observabilidad por tracción y contrato generado (`observability`, `openapi`, ADR 0015)

La observabilidad técnica se **empuja** al servicio externo de auditoría
(`TechSignalEmitter`, `TechMetricCollector`; `docs/TECHNICAL-AUDIT.md`) y, desde 2.91.0,
también se deja **leer**: `GET /api/metrics` escribe el formato de texto de Prometheus a
mano (`PrometheusText`, cincuenta líneas, R27) con los contadores de vida del proceso que
`TechMetricCollector` ya llevaba —peticiones, errores por clase, duración acumulada y
máxima—, la JVM, el tiempo de proceso, el estado de la pasarela de IA por proveedor, los
rechazos de los límites de ritmo por ámbito (`RateLimiter.rejections()`, desde 2.93.0), la
versión y, desde 2.129.0 (B-59, `MetricSources`), el pool de conexiones HikariCP por su
MXBean, el índice de búsqueda (`SearchMetrics`: consultas y su duración desde
`SearchIndexQuery`, reconstrucciones desde `SearchIndexRebuilder`) y el correo saliente
(`MailMetrics`, alimentado por `MeteredOutboundMail`, que envuelve al adaptador SMTP). No
consulta la base de datos. Su puerta es un **token de operador**
(`serenity.metrics.token`, variable `SERENITY_METRICS_TOKEN`) comparado en tiempo
constante; sin token la ruta responde 404 y un JWT de ADMIN recibe 403, porque
administrar el foro no es operar el proceso (ADR 0007).

`GET /api/openapi.json` se construye en la primera petición a partir de
`RequestMappingHandlerMapping`: `OpenApiDocumentBuilder` recorre las rutas bajo `/api`,
lee anotaciones de parámetros, cuerpo, `@ResponseStatus` y `produces`, y `SchemaRegistry`
convierte los `record` en esquemas con nombre (genéricos incluidos:
`PageResponseThreadListItemDto`) copiando las restricciones de Bean Validation. Qué
operaciones son públicas lo decide `PublicRoutes`, la **misma lista** que
`SecurityConfig` aplica, así que el documento no puede afirmar que una ruta es anónima
sin que lo sea. `ApplicationVersion` es la única lectura de la versión (salud,
métricas y contrato). La intención, los límites y los ejemplos siguen en `docs/API.md`;
`api-surface-map` sigue cruzando ese manual con el código.

## Frontend (`apps/web-angular/src/app`)

Tres capas y ninguna librería de estado ni de componentes: **`core/`** (las fachadas
HTTP tipadas, `AuthStore` con signals y sesión en `sessionStorage`, modelos espejo de
los DTO), **`features/`** (una carpeta por pantalla, las 23 de carga perezosa) y
**`shared/`** (bloques reutilizables; `icon` dibuja SVG propios y `icon-audit.spec.ts`
exige que todo nombre referenciado exista en el catálogo). Estilos con tokens
SCSS/CSS, sin frameworks CSS ni de iconos (V10, V11). La identidad visual («Jardín»,
ADR 0032) se documenta en `docs/DESIGN.md`: tipografía autohospedada (`styles/_fonts.scss`,
`assets/fonts/`, OFL), radio hoja, tres ilustraciones SVG propias (`shared/illustration`) y
movimiento que `prefers-reduced-motion` y el modo calma apagan; el contraste de cada
tema lo sella `make a11y-check` y las medidas `make ui-audit`.

Todo llamado HTTP pasa por una de tres fachadas de `core/`, repartidas por quién las
usa y no por recurso: **`ForumApi`** (lo que ve cualquier miembro: foros, hilos,
mensajes, perfil, búsqueda, notificaciones, y también lo que un miembro hace hacia el
equipo —denunciar, apelar, consultar su propia sanción—), **`ModerationApi`** (la
consola del equipo: denuncias, avisos, expulsiones, silencios, aislamientos, notas,
permisos, cambio de rol y registro de moderación), **`SafetyApi`** (señales de
seguridad y su léxico, ADR 0012) y **`MoodApi`** (el diario de ánimo, que solo habla
del propio miembro). Las cuatro son `providedIn: 'root'` sin estado; cada
una tiene su `*.spec.ts` de contrato HTTP (`HttpClientTestingModule`), así que mover
un método entre fachadas no cambia la ruta que ve el servidor. Las pruebas que
simulan la API con un `useValue` para `ForumApi` sirven el mismo objeto a
`ModerationApi` con `{ provide: ModerationApi, useExisting: ForumApi }`.

La consola de administración (`features/admin`) reparte sus pestañas entre el
componente principal (miembros, tablones, configuración, seguridad, registros) y
componentes hijos autónomos que cargan lo suyo al mostrarse: `word-filters`
(reglas de automoderación), `safety-terms` (léxico de señales) y `managed-tags`
(sinónimos y fusiones de etiquetas). Cada uno tiene su `*.component.spec.ts`; los
estilos compartidos de tablas y bloques de fallo salen de `styles/console`, que cada
componente incluye con `@use` porque el encapsulado de vistas no los hereda.

La página del hilo (`features/thread`) y la de miembro (`features/profile`) se mantienen
por debajo del techo de `.guard` (1000 líneas) repartiendo lo que no es la página en
piezas con dueño: los diálogos de **denuncia** y de **aviso formal** son componentes de
`shared/` (`report-dialog`, `warn-dialog`) que validan y emiten, de modo que las dos
páginas enseñan los mismos motivos, el mismo tope de caracteres que la API y la misma
escalera de puntos que la consola; el editor de **prefijo y etiquetas**
(`thread-decorate-dialog`) carga el catálogo de prefijos solo al abrirse; las **notas del
equipo** del perfil (`staff-notes`) se cargan a sí mismas; la aritmética de la página
—añadir, quitar o sustituir un mensaje, la reacción optimista, la cita sin anidar, las
medallas— son funciones puras en `thread-page.ts` con su spec; y el teclado de un menú
contextual es la directiva `appMenuKeys`. La **franja del equipo** (fijar, cerrar,
renombrar, mover, eliminar, restaurar) es `thread-staff-tools`, que solo existe para el
staff y devuelve al hilo dos cosas: el hilo tal y como debe verse ahora (`threadChanged`:
el cambio optimista de un indicador o el hilo renombrado que devolvió la API) o la orden
de volver a cargar la página (`reloadRequested`: el hilo se movió, desapareció o volvió).
El padre no sabe nada más; la página del hilo baja así de las 1000 líneas que `make audit`
impone como techo. En el perfil, el **muro** (`profile-wall`) es el mismo tipo de pieza:
recibe el nombre del miembro, se carga y se recarga solo cuando ese nombre cambia, y es dueño
de la publicación, los «me gusta», la edición en línea, la denuncia y los comentarios; las
fechas en tono de foro y la línea «a X le gusta esto» son funciones puras en
`profile-format.ts` con su spec. En la consola de moderación, los dos diálogos de sanción
son piezas con dueño: `new-ban-dialog` (recibe el usuario inicial, valida, llama a la API y
emite `created`/`cancelled`) y `ban-detail-dialog` (recibe la sanción y el reloj de la consola,
emite `lift`/`closed`); la aritmética de la ventana de una sanción (`liveSeconds`,
`remainingLabel`, `originalDuration`, `banProgress`) vive en `sanction-duration.ts` como
funciones puras con reloj explícito, así la tabla y la ficha cuentan igual. En la consola de
administración, la pestaña «Registros» es `admin-records`: la consola solo la monta cuando el
administrador entra en ella y el componente se carga solo, con su propio estado de fallo y
reintento; es una hoja de lectura sobre la pista de Envers, nada se restaura desde ahí.

El **idioma de la interfaz** (ADR 0026) tiene un solo dueño: `core/i18n/i18n.service.ts`.
El texto fuente es español y hace de clave —`{{ 'Iniciar sesión' | t }}` en plantilla,
`this.i18n.t('…', params)` en TypeScript, `tk('…')` para marcar claves en tablas estáticas
que la plantilla traduce después—; el diccionario inglés (`src/assets/i18n/en.json`) viaja
dentro del *bundle*, lo que no tiene entrada se muestra en español y el pipe `t` es impuro
para que el cambio de idioma repinte sin recargar. Los *helpers* puros que componen frases
(`profile-format.ts`) reciben el traductor como parámetro (`Translate`, con `untranslated`
por defecto) y las fechas largas usan `i18n.locale()`. Una palabra con dos traducciones
lleva su contexto en la clave (`'Registro||bitácora'`): en español se muestra solo lo que
precede a `||`. Sin elección guardada manda el primer idioma de `navigator.languages` que
el foro hable; la elección (`serenity.lang`, selector en el pie y en Ajustes › Apariencia)
se recuerda en el navegador y se refleja en `<html lang>`. `tools/i18n-map`
(`make i18n-check`) exige que cada clave usada esté traducida, que ninguna entrada quede
huérfana y que una plantilla que empiece a usar `t` no deje texto sin pasar por el pipe;
`make i18n-report` mide la cobertura (62/62 plantillas desde v2.113.0).

El **idioma de lo que escribe el servidor** (ADR 0027) sigue el mismo contrato desde la
otra orilla: `common/i18n/ServerMessages` carga `i18n/en.json` del *classpath* —texto
español como clave— y `RestExceptionHandler.build(status, template, args)` traduce el
`detail` de cada problema según `Accept-Language` (`I18nConfig`: `es` y `en`, por defecto
`es`; la SPA envía la cabecera con `core/language.interceptor.ts`). Las excepciones de
dominio llevan **plantilla y argumentos separados** (`new ConflictException("Ya sigues a
{0}.", username)`; `getMessage()` sigue siendo el español relleno), un sustantivo traducible
viaja como `MessageKey` («Usuario» de «{0} no encontrado: {1}») y el relleno es propio
(`Interpolation`, nunca `MessageFormat`: los datos llegan intactos). Los filtros que
responden antes de MVC (`SecurityRejectionHandler`, `PrivateModeFilter`) leen la cabecera
con `ServerMessages.localeOf(request)` y no la `Locale` de la JVM. La puerta es
`tools/i18n-map server-check` (dentro de `make i18n-check`): lee las fuentes Java, pliega
constantes y falla ante una clave sin traducir, una entrada huérfana, marcadores que no
coinciden o **un literal concatenado con una variable**.

El **idioma de la cuenta** (ADR 0028) cierra el hueco de lo que se escribe sin petición
delante: `user_settings.lang` (V52; nulo = sin elección) se guarda solo cuando la persona
toca el selector con sesión (`core/i18n/language-preference.service.ts` → `PUT
/api/members/me/settings`), vuelve en `SelfDto.lang` con el *login* y `GET /api/auth/me`
—`AuthStore` lo aplica: la cuenta gana al navegador— y `SettingsService.localeOf(user)` da
el `Locale` con el que `EmailDigestComposer`/`EmailDigestService` traducen la confirmación y
el resumen semanal con el mismo diccionario.

Las **notificaciones guardadas** (ADR 0030) no se congelan en un idioma:
`NotificationService.notify(...)` recibe un `notification.Notice` —plantilla española con
`{n}` más argumentos, `MessageKey` para los sustantivos traducibles— y guarda en la fila el
español compuesto (`message`, compatibilidad y filas anteriores) junto con `template` y
`args` (V53, JSON). `GET /api/notifications` compone con el `Locale` de la petición; el
evento SSE y el *push*, sin petición delante, con el idioma de la cuenta. Los *feeds*
RSS/ICS traducen sus textos fijos y responden `Vary: Accept-Language`. Los registros de
moderación se quedan en español a propósito: son evidencia de auditoría y la SPA ya
traduce sus códigos.

Las **líneas de crisis** tienen un solo dueño: `core/help-country.service.ts` guarda el
país elegido en la página de ayuda (detección por zona horaria, selector recordado en
`localStorage`, nunca enviado al servidor) y `shared/crisis-line` (`app-crisis-line`)
redacta el aviso «¿Necesitas ayuda urgente? Llama al …» con la línea y el número de
emergencias de ese país. Lo usan el pie, la entrada, la portada, la tarjeta de apoyo
tras un mensaje difícil, la puerta de sanción y la pista al responder, así que un cambio
de país —o de número oficial en `core/help-countries.ts`— llega a todos a la vez. Cada
país puede declarar además una **vía escrita** (`write`: chat, SMS o mensajería de un
servicio oficial) que la tarjeta de apoyo y la página de ayuda ofrecen como «si prefieres
escribir»; donde no hay un canal oficial que citar, no se inventa: se muestran solo los
teléfonos. Los textos que siembra un foro vacío (`DataSeeder`) remiten a esa página en
lugar de fijar un número.

El inventario pieza por pieza está en el `README`. Se quitó de aquí porque enumeraba
un `toast-outlet` que no existe —el real es `feedback-outlet`— y omitía
`focus-on-show` y `reading-nudge`.

## Seguridad

- `SecurityConfig`: rutas públicas de lectura (`GET /api/categories/**`, `GET /api/threads/**`,
  `GET /api/members/**`, `GET /api/prefixes`, `GET /api/tags/**`, `GET /api/presence/**`,
  `GET /api/feed/**`, `GET /api/stats`…) y el resto autenticado. `/api/admin/**` y
  `/api/moderation/**` tienen además su perímetro en `StaffConsoleInterceptor`
  (`PublicRoutes.STAFF_PREFIXES`, S-27): antes de enlazar argumentos rechaza a quien no sea
  STAFF/ADMIN ni tenga ningún permiso delegado —no es una regla de rol porque el catálogo
  permite delegar un permiso a un miembro— y cada controlador pide dentro su permiso
  granular; `StaffPerimeterTest` recorre todas las rutas mapeadas bajo esos prefijos. Las
  listas viven en `PublicRoutes`, que también lee el generador de OpenAPI para marcar
  `security: []`.
- **Coste acotado por petición** (sexta pasada, S-23…S-26): `RequestBodyLimitFilter` corta
  todo cuerpo por encima de 2 MiB antes de que nadie lo lea (`413`); la búsqueda admite 200
  caracteres y 12 palabras; una cuenta mantiene como mucho ocho flujos SSE; las pruebas de
  credencial dentro de la sesión (contraseña actual, código TOTP) gastan el presupuesto de
  login de `LoginRateGuard`.
- `JwtAuthenticationFilter` valida el token en cada petición; el espectador (viewer) se propaga
  a los servicios para **privacidad efectiva** (ignorados, sanciones, muros privados).
- **Edad mínima** (ADR 0019): dieciséis años, declarados en el alta (`ageConfirmed`) y
  respetados por la fecha de nacimiento del perfil; `AgePolicy` es el único sitio donde vive
  el número y `GET /site` lo publica para que la SPA enseñe el mismo que la API exige.
- **Recuperación del segundo factor** (ADR 0037): sin códigos de respaldo; una administradora
  restablece el TOTP de quien perdió la app (`DELETE /api/admin/users/{u}/second-factor`,
  `SecondFactorRecoveryService`: nunca sobre una misma, sesiones fuera, notificación
  `SECURITY` + correo + `totp_reset`), tras comprobar la identidad por otro canal; la
  dirección de contacto del equipo (`contactEmail`) se publica en `GET /site` y en la ayuda.
- **Avisos de seguridad al buzón** (S-30): `AccountSecurityMailer` escribe a la dueña cuando
  desde una sesión abierta se cambia la contraseña, se activa o desactiva el segundo factor,
  se añade o retira una llave, se pide la baja o se descarga el archivo de datos propios
  (`ExportNotice`, B-86: también notificación `SECURITY` y `data_exported`), y cuando la cuenta entra desde una dirección
  que no figura en su historial de 90 días (`NewAddressAlert`, B-84: también notificación
  `SECURITY` sin actor y `login_new_address` en el rastro); mejor esfuerzo (sin remitente o
  buzón, nada), nunca deshace el cambio.
- **Reautenticación para las acciones delicadas** (ADR 0044): `@StepUp` (10 min sobre el
  `iat` del token; no hay refresco silencioso) en cambiar rol, delegar permisos, eliminar
  cuenta, retirar segundo factor, configurar el sitio y las dos descargas masivas (archivo
  personal y NDJSON del rastro, S-57) → `403 step-up-required`;
  `POST /auth/reauth` (contraseña o llave) renueva el token sin tocar las demás sesiones y
  audita `step_up`; la SPA repite la petición original tras el diálogo.
- **Derechos sobre los propios datos**: baja de la cuenta pedida por la propia persona
  (`members/me/deletion`, ADR 0018: contraseña —y segundo factor— para pedirla, 14 días
  de reflexión con la cuenta en uso y cancelación en un clic, tumba V15 más borrado del
  diario de ánimo, suscripciones push, marcadores, seguimientos, ignorados, notificaciones,
  trofeos, visitas, direcciones de acceso y avatar aplicados por
  `AccountErasureService`, el mismo camino que la baja administrativa) y exportación
  autoservicio de lo que el miembro aportó e hizo (`export`, ADR 0013; edición 2 con el bloque
  `activity`): tres descargas al día, solo contenido propio y rastro `data_exported` en `audit_log`. Lo que otros escribieron y
  el trabajo interno del equipo se atienden como petición de acceso, a mano.

## Datos: migraciones (Flyway)

| Versión | Contenido |
| ------- | --------- |
| V1–V3   | Usuarios, categorías, hilos, mensajes, base del foro. |
| V4–V6   | Trofeos, seguimiento de hilos, notificaciones. |
| V7–V9   | Mensajería, menciones, muro del perfil. |
| V10–V12 | Encuestas, moderación, marcadores y presencia. |
| V13     | Prefijos, etiquetas, historial de ediciones, ignorados. |
| V14     | `users.birth_date DATE` + backfill de las cuentas de demostración (idempotente: `IF NOT EXISTS` y guardas `WHERE birth_date IS NULL`). |
| V15     | `users.deleted_at TIMESTAMP`: baja lógica de cuentas (tumba). |
| V16     | Tabla `site_settings` clave/valor sembrada con la configuración inicial del foro. |
| V17     | Página de miembro XenForo: `users.gender`, `users.last_section`, `profile_post_comments` y `profile_post_comment_likes`. |
| V18–V21 | Control de acceso (invitaciones, modo privado, permisos finos), integridad de sesión, participación comunitaria e higiene de IPs. |
| V22–V24 | Registro diario de ánimo (`mood_entries`), notas privadas del equipo (`member_notes`) y registros del sistema (`system_logs`, eliminada en V34). |
| V25     | Reglas de automoderación (`word_filters`): expresión, acción, estado y contador de aciertos. |
| V26     | Reglas de borrado del contenido: las denuncias sobreviven a su contenido (`reports.post_id`/`profile_post_id ON DELETE SET NULL`) y la encuesta, sus votos y los marcadores de un hilo se van con él (`ON DELETE CASCADE`). |
| V27     | Pista de auditoría en las 43 tablas (ADR 0006): `created_at`/`created_by`, `updated_at`/`updated_by` y `deleted`/`deleted_at`/`deleted_by`, con relleno desde el autor natural de cada fila. `invite_codes.created_by` (nombre de usuario) pasa a `created_by_name` para que `created_by` signifique lo mismo en todo el esquema. |

| V28     | Historia de revisiones de Envers (ADR 0006): `revinfo` con el autor de cada revisión y 22 tablas `_aud`, una por entidad de contenido y gobierno. El DDL es el que genera Hibernate con Envers activado, congelado en la migración porque `ddl-auto: validate` exige que coincidan. |
| V29     | Diario de eventos unificado (ADR 0007): `event_journal` con canal, nivel CHECK, actor, IP y `correlation_id`; la primera migración que viaja acompañada de su propia retención. |
| V34     | Retirada de la observabilidad técnica: fuera `system_logs` y fuera el canal `system` del diario. La aplicación emite los incidentes a `technical-audit-rs` en lugar de almacenarlos. |
| —       | `src/ui/`: consola de terminal a pantalla completa para el módulo de auditoría. Sin dependencias, con el dibujo separado del volcado para poder probarlo celda a celda. |
| V35     | Fuera `event_journal`. Era un espejo de `audit_log` y `moderation_log` que nada leía; su correlación se conserva en el detalle de `audit_log` como `rid=…`. |
| V30     | Claves públicas (ADR 0007): `forum_threads.public_key` y `conversations.public_key` (UUID con backfill `RANDOM_UUID()`, `NOT NULL`, `UNIQUE`). |
| V31     | Idem: `posts.public_key`. |
| V32     | Idem: `profile_posts.public_key` y `profile_post_comments.public_key`. |
| V33     | Ensancha el actor de auditoría para conservar nombres de usuario largos. |
| V34–V35 | Retira tablas de observabilidad que ya no tienen lector (`system_logs` y `event_journal`). |
| V36     | Conserva la referencia pública del mensaje en notificaciones. |
| V37     | Añade la cuarentena de apertura de hilos (`awaiting_review`). |
| V38     | Vigilancia de etiquetas (`tag_watches`) e índices para sus notificaciones. |
| V39     | Ensancha el tipo de notificación para el catálogo de eventos actuales. |
| V40     | Suscripciones Web Push (`push_subscriptions`) y su sombra de auditoría. |
| V41     | Sinónimos y fusiones de etiquetas (`tag_aliases`): slug único, destino canónico, auditoría e índice por etiqueta. |
| V42     | Avatares de perfil (`users.avatar_key`), con almacenamiento opaco fuera de la base y sin entrada en Envers. |
| V43     | Agradecimientos independientes: `posts.thanks_count` más `post_thanks`, una fila por miembro y mensaje; conviven con las reacciones y conservan la pista de auditoría de la acción. |
| V44     | Calendario de la comunidad: `community_events` con fechas zonificadas, cancelación, fuentes externas, borrado lógico y auditoría Envers. |
| V45     | Wiki ligera por foro: `forum_resources` con páginas de texto plano, UUID público, posición de publicación, enlaces externos opcionales y retirada auditable. |
| V46     | Señales de apoyo (ADR 0012): `safety_terms` (léxico con gravedad, sembrado, borrado lógico) y `safety_signals` (puntero al contenido, términos, revisión humana, retención). Sin `_aud`: una señal no es un registro cuya historia haya que reconstruir. |
| V47     | `safety_signals.assessed_by` y `assessment_note` (ADR 0014): quién produjo el veredicto (`lexicon` o el id del clasificador) y la frase que deja a quien revisa. Nulas en señales anteriores y en avisos de miembros. |
| V48     | `user_settings.quiet_until` (ADR 0016): fin de la pausa de bienestar; nula o pasada, comportamiento normal. |
| V49     | `users.deletion_requested_at` (ADR 0018): cuándo pidió la baja la propia persona; nula sin petición. La cuenta sigue viva durante los 14 días de reflexión. |
| V50     | `email_digest_subscriptions` (+ `_aud`, ADR 0024): una fila por miembro que pide el resumen semanal por correo; `confirmed_at` nula hasta que el enlace del correo la completa, `last_sent_at` para el hueco de seis días, borrado lógico en la baja. |
| V51     | `search_thread_terms`, `search_post_terms`, `search_index_state` (ADR 0025): tabla invertida ligera del buscador propio; una fila por término normalizado y documento (`source` distingue título, etiqueta y foro en los hilos), `ON DELETE CASCADE` desde su documento, sin copiar visibilidad; una fila de estado con la versión del analizador que lo construyó. |
| V52     | `user_settings.lang` (ADR 0028): idioma elegido por la persona (`es`/`en`); nula sin elección. |
| V53     | `notifications.template` y `notifications.args` (+ `_aud`, ADR 0030): plantilla española y argumentos JSON con los que se compone el aviso en el idioma de quien lee; nulas en las filas anteriores, que se sirven con `message`. |
| V54     | `user_settings.show_birthday` (S-06, ADR 0033): si los demás ven el día y el mes de nacimiento, la edad y la entrada del widget de cumpleaños; la fecha completa solo la ve su dueño. Verdadero por defecto. |
| V55     | `users_aud` pierde `password_hash`, `totp_secret`, `email`, `last_ip`, `birth_date`, `bio`, `location`, `gender`, `signature` y `last_section` (S-17, ADR 0034): el historial responde quién y cuándo, no qué hash o qué correo había. Única migración destructiva de columnas; los campos son `@NotAudited` desde esta versión. |
| V56     | `users.email_verified_at` (S-18, ADR 0035): nulo mientras el alta espera el enlace de activación; las cuentas existentes se rellenan con `created_at`. Solo se deja vacío cuando hay remitente de correo; la purga de altas sin confirmar lo consulta. |

Reglas: una migración nunca se edita tras publicarse; el siguiente cambio de esquema es `V54`. Después de cada migración se regenera `docs/SCHEMA.md`. La acción de agradecer vive en `post.PostThanksService`, separada de `PostReactionService`, para que ningún cambio de reacción pueda sustituirla por accidente.

### Perfil PostgreSQL opcional

H2 sigue siendo el perfil por defecto y conserva la ruta de desarrollo sin
infraestructura. `spring.profiles.active=postgres` cambia el driver JDBC, el
Dialect de Hibernate y la ubicación de Flyway a `db/migration-postgres`. Esa
carpeta mantiene las versiones V1–V46 en paralelo, con las adaptaciones mínimas
que PostgreSQL necesita (`SMALLINT`, `VARCHAR`, intervalos, UUID y `DROP NOT
NULL`); las migraciones H2 ya publicadas no se modifican. Para un despliegue
seguro se combina `prod,postgres`, con credenciales aportadas por entorno y
`ddl-auto: validate` en ambos motores.

## Borrado lógico y pista de auditoría

Ningún registro sale de la base de datos (ADR 0006). Cada tabla lleva siete
columnas —quién y cuándo la creó, quién y cuándo la modificó por última vez, y si
está borrada, por quién y cuándo— declaradas una vez en `audit.AuditableEntity` y
rellenas por callbacks de JPA: `@PrePersist` completa lo que falta sin pisar las
fechas que un servicio fija a propósito (la semilla escalona las cuentas de
demostración días atrás) y `@PreUpdate` sella quién modificó, de modo que
`updated_at` queda en `NULL` hasta la primera escritura real: nacer no es
modificarse. El actor sale del contexto de seguridad, donde
`auth.AuthenticatedMember` ya lleva el identificador del miembro.

El contenido borrado se marca y deja de cargarse: cada entidad de contenido
declara `@SQLRestriction("deleted = false")`, que Hibernate aplica a toda consulta
y a toda asociación perezosa. La invisibilidad no depende de que cada
consulta del proyecto recuerde filtrar. Dos consecuencias que se resuelven a
propósito:

- Las rutas que **sí** deben ver lo borrado usan SQL nativo, la única puerta que el
  filtro no cierra: restaurar un hilo (`ForumThreadRepository.findIncludingHidden`,
  con los mensajes que se fueron con él y no los que su autor borró antes) y contar
  los hilos ocultos del resumen de moderación (`countHiddenThreads`).
- Una asociación a una fila oculta **falla** en lugar de devolver nada, así que
  quien necesita tolerar contenido borrado lee el identificador y pregunta al
  repositorio: las denuncias (`Report.postId`, `Report.profilePostId`) y las
  revisiones (`PostEditHistory.postId`) llevan una columna de solo lectura sobre la
  misma clave ajena para eso. Es lo que permite que una denuncia sobreviva a su
  contenido y se renderice como «contenido eliminado».

Los contadores desnormalizados (`post_count`, `likes_received`, `reply_count`)
siguen a la visibilidad y se **recalculan** desde los mensajes que quedan al ocultar
o restaurar un hilo, en vez de sumar y restar deltas: da igual por qué camino se
ocultó el contenido y se repara cualquier descuadre anterior. En el día a día
(reaccionar, responder, borrar un mensaje, liberar de la cuarentena) se suman deltas,
y la fila se bloquea (`FOR UPDATE`) **antes** de leer el contador, en orden fijo
mensaje → hilo → miembro (ADR 0045): peticiones simultáneas hacen cola en vez de
pisarse, que es lo que H2 nunca enseñó y PostgreSQL hacía.

Los vínculos y preferencias (reacciones, marcadores, vigilias, etiquetas de hilo)
no se borran al ocultar su contenido: se esconden con él y vuelven si él vuelve, y
sus listas juntan el hilo para no cargar una fila oculta. La excepción son los «me
gusta» del muro, que sí se retiran: su comentario se carga de forma ansiosa y una
fila viva no puede apuntar a contenido oculto.

Las siete columnas recuerdan **la última mano**. La historia completa vive en las
revisiones de Hibernate Envers (`V28`): cada transacción que toca contenido
auditado escribe una fila en `revinfo` —con el instante y el autor, que
`audit.AuditRevisionListener` lee del mismo contexto de seguridad— y una fila por
registro afectado en su tabla `_aud`. Dos detalles que no son obvios:

- `@Audited` va también en `AuditableEntity`. Sin él Envers no audita lo heredado
  de un `@MappedSuperclass` y las tablas `_aud` nacen sin las siete columnas; con
  él, cada versión guarda además el estado de borrado que tenía entonces. Anotar la
  superclase **no** arrastra a las demás entidades: siguen siendo 22 las auditadas.
- Borrar en lógico es una **modificación**, así que su revisión es `MODIFICADO` y
  no `BORRADO`. Saber que esa versión fue la que ocultó la fila se lee en las
  columnas auditadas de la revisión, que es justo lo que permite el punto anterior.

Se auditan contenido y gobierno. Fuera quedan los interruptores y vínculos por la
misma decisión que los dejó fuera del borrado lógico, las tablas que ya son una
pista en sí mismas (`audit_log`, `moderation_log`,
`post_edit_history`, `user_login_ips`), las preferencias (`tags`, `user_settings`)
y, dentro de las auditadas, los contadores y la presencia: `view_count`,
`like_count`, `hits`, `last_seen_at` y compañía cambiarían en cada visita o cada
me gusta y llenarían la historia de ruido. La consecuencia aceptada es que la base
de datos solo crece: no hay purga (ADR 0006, decisión 3).

## Despliegue

Un despliegue es **dos procesos y un volumen**: el jar de la API y un servidor
de estáticos que sirve la SPA y hace de proxy inverso de `/api`, de modo que
el navegador vea un solo origen (como el dev-server con `proxy.conf.json`) y
no haya CORS que declarar. `deploy/` lo materializa con Docker: `api.Dockerfile`
(Maven oficial → jar extraído por capas con `-Djarmode=tools` → JRE 21 de
Temurin, usuario sin privilegios), `web.Dockerfile` (Node 22 → `ng build` →
nginx 1.28, SSE sin búfer) y `compose.yml`. El perfil `prod` exige por entorno
la clave de firma y la URL pública, no siembra datos y confía en un salto de
proxy (`SERENITY_SECURITY_TRUSTEDPROXYHOPS=1`) para leer la dirección real del
cliente.

Lo persistente cabe en un volumen (`serenity-data`: H2 en fichero y avatares)
o en PostgreSQL más ese volumen para los avatares, y cada caso tiene su copia
verificada: `deploy/data-backup.sh` detiene la API unos segundos para empaquetar
el volumen de forma coherente (H2 no admite copia en caliente) y la rearranca en
un `trap`; `deploy/postgres-backup.sh` hace un `pg_dump` custom comprobado con
`pg_restore --list`. Ambos escriben SHA-256 y aplican retención por días; la
restauración está descrita paso a paso en `deploy/README.md`.

Un foro sin semilla nace vacío y todo lo administrativo exige un
administrador: **la primera cuenta que se registra lo es** (`AuthService`),
y desde la segunda todas nacen miembros. Es la regla de Discourse, Ghost o
Gitea en su primer arranque; la alternativa de una cuenta por variables de
entorno se descartó porque deja una contraseña en la configuración del
servidor. La pista de auditoría anota qué cuenta nació así.

## Estrategia anti-obsolescencia

1. **Versiones exactas en todo**: Maven sin rangos, `package-lock.json` + `npm ci`, `engines`
   Node 22. El build de hoy debe ser idéntico al de dentro de dos años.
2. **Bundle offline**: `scripts-agent-ai/bootstrap-deps.sh` restaura JARs y JDK desde la rama
   `ci/deps-cache`; el proyecto compila incluso sin acceso a Maven Central.
3. **Solo pilares estables**: Spring Boot LTS-aligned y Angular; nada de librerías de moda.
   Añadir una dependencia exige justificación en el commit.
4. **Actualizaciones espaciadas y probadas**: subidas deliberadas (seguridad/bug) con la batería
   completa de tests antes de aceptar el cambio.
5. **Scripts como contrato**: `scripts-agent-ai/api-build.sh`, `api-test.sh`,
   `api-checkstyle.sh` y `api-run.sh` compilan contra el bundle offline sin necesidad de
   Maven, y la CI ejecuta esos mismos ficheros. En Windows los equivalentes son
   `scripts/*.ps1` y usan Maven; ver `scripts/README.md`.

## CI/CD

> Desde 2026-09-22 los tres flujos solo se lanzan a mano (`workflow_dispatch`);
> la puerta de calidad es `make check` en local. Motivo y condiciones de vuelta:
> [ADR 0009](adr/0009-actions-desactivado-verificacion-local.md).

- `ci.yml`: trece estados — backend (Checkstyle y 362 tests), frontend (503
  tests Jest, build, ESLint), dependencias, versión, herramientas, módulo Rust,
  aplicación de escritorio, matriz de Python y E2E; ver `README.md` §«Calidad y CI».
- `deps-cache.yml`: mantiene el bundle de dependencias en la rama `ci/deps-cache`.
- `release.yml`: etiqueta anotada, release con las notas del CHANGELOG y, en un
  runner Windows, el instalador `.exe` de la aplicación de escritorio.
