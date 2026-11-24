# ADR 0006 — Auditoría de registros y borrado lógico

- **Estado**: aceptada, con las cuatro decisiones tomadas (ver
  [Decisiones](#decisiones)) y la fase 1 en el código
- **Fecha**: 2026-09-13
- **Decide**: que cada tabla del foro lleve su propia pista de auditoría (quién y
  cuándo creó, modificó y borró cada fila), que **ningún registro se borre
  físicamente** de la base de datos, que el contenido borrado sea invisible para
  todo el mundo salvo para la administración —que gana secciones propias para
  verlo, filtrarlo y restaurarlo— y cómo se ejecuta eso por fases sin romper los
  contratos actuales

## Contexto

El foro tiene hoy **44 tablas** y **43 entidades JPA**, con **43 repositorios**
(167 métodos, 34 de ellos con `@Query`), 47 servicios y 29 controladores. De esas
44 tablas:

- 30 tienen `created_at`; **ninguna** tiene `updated_at`, `created_by`,
  `updated_by` ni `deleted_by`.
- Dos tienen borrado lógico propio, cada una a su manera: `users.deleted_at`
  (V15, la tumba de la cuenta) y `forum_threads.deleted` (V1).
- Una guarda el contenido anterior de los mensajes: `post_edit_history`, con
  `edited_at`, y solo para ediciones, no para borrados.

Es decir: se puede saber **qué** hay, pero no **quién lo cambió ni cuándo**, y un
borrado deja un rastro que depende de que alguien haya pensado en escribirlo.
Donde sí se pensó hay dos registros *append-only* que funcionan bien y que esta
decisión **no sustituye**: `audit_log` (eventos de seguridad: accesos fallidos,
invitaciones, cambios de configuración) con su consola Python
(`tools/audit-viewer`) y su exportación NDJSON redactada, y `moderation_log`
(acciones de moderación con `before_value`/`after_value`).

En el código hay **27 borrados físicos** repartidos en seis familias:

| Familia | Sitios | Ejemplo |
| ------- | ------ | ------- |
| Contenido publicado | 6 | `PostService.remove` / `deleteWholeThread`, `ProfilePostService` (mensaje, comentarios y sus *me gusta*) |
| Vínculos tipo interruptor | 12 | marcador, seguimiento de hilo, reacción, *me gusta*, seguir, ignorar, aislar, participante |
| Gobierno y moderación | 4 | nota de miembro, filtro de palabras, etiqueta, permiso |
| Bajas de la propia persona | 2 | notificación descartada, `POST /api/auth/delete-account` |
| Retención técnica | 1 | `LoginIpMaintenance` (90 días de IPs; desde v2.187.0 también caduca la dirección de los avisos `login_new_address` antiguos del rastro, S-90) |
| Limpieza de cuarentena | 2 | rechazar un mensaje retenido |

La ronda anterior (2.17.0) arregló los borrados que **fallaban** con 500 y añadió
en V26 las reglas de integridad que faltaban. Este ADR va un paso más allá: que
borrar no destruya información.

### Por qué ahora

Tres motivos concretos, no teóricos:

1. **Un error de moderación es irreversible.** Hoy, si el equipo borra el mensaje
   equivocado (o lo marca como spam por error), el contenido se pierde: V26 hizo
   que la denuncia sobreviva, pero el mensaje ya no está. Con borrado lógico,
   restaurar es una operación de administración.
2. **No se puede responder a «¿quién tocó esto?».** Una etiqueta renombrada, un
   filtro de automoderación desactivado, una nota de miembro que desaparece: no
   queda constancia de quién ni cuándo.
3. **La tumba de V15 demostró que el patrón funciona.** `users.deleted_at` lleva
   diez migraciones en producción sin un solo problema, y la cuenta borrada sigue
   siendo investigable por el equipo (búsquedas relacionadas, denuncias
   históricas). Se trata de generalizar lo que ya está probado.

## Decisión

### 1. Columnas de auditoría en cada tabla

Siete columnas, con los nombres que el proyecto ya usa (`created_at`, no
`fecha_alta`):

```sql
created_at  TIMESTAMP WITH TIME ZONE NOT NULL,   -- ya existe en 30 de 44
created_by  BIGINT,                              -- FK lógica a users(id)
updated_at  TIMESTAMP WITH TIME ZONE,            -- NULL si nunca se modificó
updated_by  BIGINT,
deleted     BOOLEAN NOT NULL DEFAULT FALSE,
deleted_at  TIMESTAMP WITH TIME ZONE,
deleted_by  BIGINT
```

Reglas de la columna:

- `created_by`/`updated_by`/`deleted_by` son **identificadores sin asociación
  JPA** (`Long`, no `@ManyToOne`): tres asociaciones perezosas por entidad
  multiplicarían las consultas y `ForumUser` es a su vez auditable. Los nombres
  de usuario se resuelven por lotes al montar el DTO de administración.
- `created_at` se backfill desde la columna natural que ya exista
  (`posts.created_at`, `reports.created_at`, …) o, donde no la hay, con el
  instante de la migración.
- `created_by` se backfill desde el autor natural cuando es inequívoco
  (`posts.author_id`, `forum_threads.author_id`, `reports.reporter_id`,
  `bans.issued_by_id`, `member_notes.author_id`, …) y queda `NULL` donde no lo es
  —`NULL` significa «anterior al registro de auditoría», que es información útil
  y no un fallo.
- Las migraciones **solo añaden** columnas e índices: ni un `DROP`, ni un
  `TRUNCATE`, ni un `DELETE FROM`, de modo que `guard` no las marca como
  destructivas y son reversibles.
- `users` conserva su `deleted_at` de V15 y gana `deleted`, que se rellena con
  `deleted = (deleted_at IS NOT NULL)`; `forum_threads` conserva su `deleted` de
  V1 y gana las fechas. Ningún código existente cambia de significado.

### 2. Infraestructura Java: una superclase y un filtro por defecto

```java
@MappedSuperclass
@EntityListeners(AuditingEntityListener.class)
@SQLRestriction("deleted = false")          // Hibernate 6.6, en cada entidad
public abstract class AuditableEntity { … }
```

- **`AuditableEntity`** (paquete nuevo `com.serenity.forum.audit`) con los siete
  campos, `@CreatedDate`/`@LastModifiedDate`/`@CreatedBy`/`@LastModifiedBy` de
  Spring Data JPA Auditing y dos métodos de dominio: `markDeleted(Long actor)` y
  `restore(Long actor)`, que fijan las tres columnas de borrado juntas.
- **`AuditorAware<Long>`** que lee el identificador del miembro autenticado del
  `SecurityContext` (el mismo del que ya se sirve el filtro JWT) y devuelve vacío
  para las escrituras del sistema (semilla de demostración, tareas de
  mantenimiento). `@EnableJpaAuditing` en una configuración del paquete `audit`.
- **`@SQLRestriction("deleted = false")` en cada entidad concreta** —no en la
  superclase, porque Hibernate no la hereda desde un `@MappedSuperclass`.

Esta es la pieza que hace que el sistema sea **estructural y no disciplinario**:
el filtro se aplica a toda carga JPA (`findById`, consultas derivadas, JPQL,
`@Query` y, lo importante, **la carga perezosa de asociaciones**). Con él, una
fila borrada deja de existir para la aplicación sin reescribir las 167 consultas
de los repositorios, y `report.getPost()` devuelve `null` de forma natural —que
es justo el «contenido eliminado» que 2.17.0 implementó a mano en la cola de
moderación.

Límites conocidos del filtro, y cómo se resuelven:

- **No afecta a las consultas nativas.** Es la puerta de la administración: los
  repositorios de auditoría usan SQL nativo a propósito y son el único sitio del
  código que ve filas borradas.
- **No impide escribir.** Una entidad ya cargada sigue pudiendo actualizarse; por
  eso `markDeleted`/`restore` viven en la superclase y los servicios los llaman en
  lugar de `repository.delete`.
- `ddl-auto: validate` sigue en pie: añadir columnas no lo rompe.

### 3. Borrado lógico y restauración

- Los 27 sitios de borrado físico dejan de llamar a `delete`. Cada uno pasa a
  `markDeleted(actor)` + la limpieza de contadores que ya hace
  (`PostService.remove` es el modelo: reacciones, historial, solución marcada,
  `post_count`, `reply_count`, `likes_received`).
- **Un borrado lógico no borra en cascada lo que la V26 dejó en cascada**: al no
  haber `DELETE` de SQL, las reglas `ON DELETE CASCADE` de V26 dejan de
  dispararse. Se mantienen como red de seguridad (por si alguien borra a mano) y
  los servicios asumen explícitamente el borrado de lo que cuelga: borrar un hilo
  marca borrados el hilo, sus mensajes, su encuesta, sus opciones, sus votos y los
  marcadores y seguimientos asociados.
- **Restaurar** es la operación inversa (`deleted = false`, `deleted_at = NULL`,
  `deleted_by = NULL`) y **solo existe para la administración**. Al restaurar
  contenido se restauran sus contadores, y se comprueba que el padre siga vivo
  (no se restaura un mensaje cuyo hilo sigue borrado: se restaura el hilo, que
  arrastra lo suyo).
- Se añade `SoftDeleteGuard`: ninguna ruta pública puede recibir una fila
  borrada, y los servicios que hoy devuelven 404 siguen devolviendo 404 —el
  contrato no cambia, cambia lo que hay debajo.

### 4. El DTO de auditoría en Java

El nombre `AuditDto` ya está usado por el registro de eventos de seguridad
(`access.AuditDto`), así que el nuevo vive en `audit` y se llama distinto:

```java
public record RecordAuditDto(
        String entity,            // "posts", "forum_threads", …
        Long id,
        String label,             // resumen legible: autor + extracto
        Instant createdAt, String createdBy,
        Instant updatedAt, String updatedBy,
        Instant deletedAt, String deletedBy,
        boolean deleted,
        List<AuditEventDto> events) { }   // entradas de audit_log relacionadas
```

Más un `AuditTrailPage<T>` para las listas paginadas y un `RecordAuditMapper` que
resuelve los nombres de usuario por lotes (una sola consulta por página) y recorta
el contenido sensible —la misma política de redacción que ya aplica
`AuditExportService` en el volcado NDJSON.

### 5. Secciones de administración (el uso real)

Sin esto, las columnas serían peso muerto. Se añade al panel de administración una
pestaña **Auditoría de registros**, con cuatro capacidades:

| Endpoint | Qué hace |
| -------- | -------- |
| `GET /api/admin/records/entities` | Qué se puede inspeccionar: tabla y nombre legible. |
| `GET /api/admin/records/deleted?entity=&actor=&since=&page=&size=` | Lista paginada del contenido borrado, filtrable por entidad, quién borró y desde cuándo. |
| `GET /api/admin/records/{entity}/{id}` | La ficha de auditoría completa de una fila (`RecordAuditDto`), exista o esté borrada. |
| `GET /api/admin/records/changes?entity=&since=&limit=` | Qué se ha modificado en una ventana de tiempo y por quién (`updated_at`/`updated_by`). |

La cuarta ruta que se propuso —`POST /{entity}/{id}/restore`— **no existe**: la
decisión 3 dejó las secciones en solo lectura, y la restauración que ya existía
(`ThreadAdminService`, con su ruta y sus permisos del equipo) se queda donde
estaba. El botón **Restaurar** de la web se cayó con ella.

Y en la web, la pestaña **Auditoría de registros** del panel: selector de entidad,
conmutador entre borrados y cambios, filtros por quién borró y desde cuándo, tabla
con autor y fechas, ficha lateral con las siete columnas y paginador —el mismo
patrón de `admin.component.html` que la pestaña de registros del sistema—.

**Todo borrado emite un evento en `audit_log`** (`record_deleted`, y
`record_restored` en la restauración de hilos, con entidad, identificador y
resumen). Las acciones van en minúsculas porque así está escrita toda la pista
existente (`login_failed`, `invite_revoked`), y la consola Python
(`tools/audit-viewer`) las ve sin cambiar una línea: sus filtros `action=` y
`severity=` ya sirven.

Dos ajustes sobre el DTO propuesto, los dos por no poder cumplirlo bien:

- `events` no está. Las entradas de `audit_log` no guardan a qué fila se refieren
  —solo actor, acción y un detalle libre—, así que relacionarlas con un registro
  habría sido casar textos. Los eventos de borrado siguen emitiéndose y la historia
  completa de una fila la dará Envers en la fase 5, que sí guarda la entidad y su
  identificador.
- Los nombres de entidad son los de la tabla (`posts`, `forum_threads`), y el
  conjunto es una lista cerrada en `audit.RecordEntity`, que fija también la
  expresión del resumen de cada una: es lo que impide que un parámetro de la
  petición acabe dentro del SQL nativo.

### 6. Vínculos, interruptores y restricciones únicas

Catorce de las 44 tablas tienen restricciones únicas, y es donde el borrado
lógico tiene consecuencias funcionales que hay que decidir, no improvisar:

| Tabla | Única | Qué pasa al borrar en lógico |
| ----- | ----- | ---------------------------- |
| `mood_entries` | `(user_id, entry_date)` | Un miembro que borre su ánimo de hoy **no podrá volver a registrarlo hoy** salvo que se reviva la fila. |
| `bookmarks`, `thread_watches`, `user_follows`, `user_ignores`, `post_reactions`, `post_likes`, `profile_post_likes`, `profile_post_comment_likes`, `poll_votes`, `conversation_participants`, `thread_tags`, `user_trophies`, `user_isolations`, `user_permissions` | pares de identificadores | Son interruptores: se activan y desactivan muchas veces. |
| `tags`, `categories`, `thread_prefixes`, `word_filters`, `trophy_definitions`, `invite_codes` | clave o *slug* | La clave queda ocupada por la fila borrada: crear otra igual fallaría. |
| `polls` | `(thread_id)` | Un hilo que pierde su encuesta no puede tener otra. |
| `users` | `username`, `email` | Ya es así desde V15 y la aplicación ya lo gestiona. |

Para los interruptores, la regla propuesta es **revivir**: al activar, si existe
una fila borrada con la misma clave, se restaura y se actualiza en vez de
insertar. Como `@SQLRestriction` oculta las filas borradas, la reactivación se
hace con un `UPDATE` nativo por tabla (`revive(user_id, thread_id)`), encapsulado
en un `ToggleRepository` genérico para no escribirlo doce veces.

Para las claves únicas de gobierno (prefijo, filtro), la regla es la misma:
**crear sobre una clave borrada la restaura**, con un `UPDATE` nativo sobre la fila
oculta. Aplicada en `word_filters` (fase 3): retirar un filtro lo saca del cribado
al instante y volver a crear ese patrón devuelve la misma fila —con su contador de
aciertos— en vez de fallar por la restricción única o apilar duplicados.

Las **etiquetas** quedan fuera, y es un ajuste sobre la tabla de arriba: su único
borrado no es una decisión de gobierno sino la poda automática de `TagService`
cuando se quedan sin usos, en el camino caliente de etiquetar un hilo. Es higiene
de alto volumen, así que sigue la regla de los interruptores: borrado físico, las
siete columnas igual que las demás y su revisión en Envers.

Coste de auditar interruptores: cada *me gusta* retirado deja una fila con
`deleted_by`/`deleted_at` que se sobrescribe al volver a pulsar. Es decir, se
conserva **el último estado**, no la historia de pulsaciones —para eso serviría
una tabla de eventos, que es otra decisión.

### 7. Exenciones propuestas

Borrar lógicamente también tiene límites que conviene escribir:

- **`user_login_ips`**: se purga a los 90 días por privacidad (`RETENTION`). Es
  un requisito de protección de datos, no un descuido: conservarlo para siempre
  sería un paso atrás. Propuesta: mantiene el borrado físico y su retención.
- **`audit_log`, `moderation_log`, `system_logs`, `post_edit_history`**: son
  *ellos* la pista. Reciben columnas de auditoría pero **nunca** borrado lógico:
  un registro de auditoría borrable deja de serlo.
- **`notifications`**: la descarta su destinataria. Propuesta: borrado lógico
  (es contenido de la persona) con `deleted_by` = destinataria.
- **`site_settings`, `user_settings`**: filas clave/valor que se actualizan, no se
  borran. Solo auditoría de modificación —que es justo lo que hoy no se puede
  saber: quién cambió la configuración del sitio y cuándo.

### 8. Fases de ejecución

Cada fase termina con `make api-build`, `make api-test` (132 tests), `make
checkstyle`, `make lint-web`, `make test-web`, `make audit` (guard), `make
tools-test` y `make version-check` en verde, y se publica como commit
independiente y reversible.

| Fase | Contenido | Tamaño |
| ---- | --------- | ------ |
| **0** | Este ADR + las cuatro decisiones. | — |
| **1** | Infraestructura: paquete `audit` (`AuditableEntity`, `AuditorAware`, `@EnableJpaAuditing`, `RecordAuditDto`, mapper), V27 con las columnas de las tablas de contenido y sus backfills, y las entidades de contenido extendiendo la superclase. Sin cambio de comportamiento: todavía se borra en físico. | Grande |
| **2** | Borrado lógico del contenido publicado (mensajes, hilos, mensajes de perfil y sus comentarios, mensajes de conversaciones) + restauración interna + tests de que nada asoma por las rutas públicas. | Grande |
| **3** | Borrado lógico de gobierno y moderación con la regla de revivir claves únicas. | Media |
| **4** | Secciones de administración de solo lectura: endpoints bajo `/api/admin/records/**`, repositorios nativos, eventos en `audit_log`, pestaña **Auditoría** en el panel y sus tests; documentación (`docs/API.md`, `docs/ARCHITECTURE.md`). | Grande |
| **5** | Envers: `V28` con `revinfo` y las tablas `_aud`, `@Audited` con una `RevisionEntity` que lleva el actor, y la ventana de cambios de un registro. CHANGELOG y versión del conjunto. | Grande |

La fase que faltaba —interruptores y vínculos con un `ToggleRepository` genérico—
**se cayó de la tabla** al decidir el alcance (decisión 1): esos borrados siguen
siendo físicos y su rastro lo lleva Envers.

## Alternativas consideradas

- **Hibernate Envers** (historia completa de cada campo, con tablas `_aud`): da
  más información —cada revisión, no solo la última— a cambio de 44 tablas
  espejo, un coste de escritura en cada transacción y una API de lectura propia.
  Se descarta por ahora porque el foro ya tiene `post_edit_history` para el
  contenido que de verdad se revisa y `moderation_log.before_value/after_value`
  para las acciones; si más adelante se quiere, Envers puede añadirse **sobre**
  estas columnas sin tirar nada. Es la decisión pendiente nº 4.
- **`@Where(clause = …)`**: sustituido por `@SQLRestriction` en Hibernate 6.3;
  `@Where` está deprecado y aquí se usa 6.6.22.
- **Una tabla única de auditoría *append-only*** (fila por cambio, sin tocar las
  44 tablas): más barata de migrar, pero no resuelve lo que se pide —el borrado
  lógico necesita la marca **en la fila**, y consultar «quién modificó esto»
  exigiría recorrer la tabla de eventos. Se usa como complemento
  (`audit_log`), no como sustituto.
- **Seguir con borrado físico + copias de seguridad**: no permite restaurar un
  mensaje concreto sin restaurar la base de datos entera, que es justo el caso de
  uso.
- **Filtrar `deleted = false` consulta a consulta** en los 43 repositorios: 167
  métodos que modificar y, sobre todo, 167 oportunidades de olvidarse de uno y
  filtrar mal. El filtro por defecto invierte la carga de la prueba: hay que
  *querer* ver lo borrado.

## Consecuencias

**A favor**

- Cada fila responde a «quién y cuándo», incluida la semilla y las tareas del
  sistema (`created_by` vacío).
- Un error de moderación se deshace: restaurar es una operación del panel.
- La invisibilidad del contenido borrado deja de depender de que cada consulta
  recuerde filtrar: la garantiza Hibernate.
- La pista de filas y la de eventos se cruzan, y la consola Python existente gana
  dos acciones nuevas sin cambios.
- V26 deja de ser necesaria en el día a día (las reglas siguen ahí como red).

**En contra / riesgos**

- **Nada se borra nunca**: la base de datos solo crece. Hace falta una respuesta
  a «¿y el derecho de supresión?» —ver decisión pendiente nº 3.
- **Las claves únicas quedan ocupadas** por filas borradas: sin la regla de
  revivir, un miembro no podría volver a registrar su ánimo del día ni crear una
  etiqueta con un *slug* ya usado y borrado. Es el punto donde más fácil es romper
  funcionalidad existente.
- **Rendimiento**: cada consulta gana un `deleted = false` (barato: casi todas las
  filas son falsas y los índices existentes siguen valiendo), y las listas de
  administración necesitan índices nuevos `(deleted, deleted_at)` en las tablas
  grandes.
- **Superficie de cambio**: 43 entidades, 43 repositorios, 27 sitios de borrado y
  sus tests. De ahí el plan por fases con verificación completa en cada una.
- **`@SQLRestriction` es global**: cualquier consulta nueva ve solo lo vivo. Si un
  día hace falta una ruta que liste borrados fuera de la administración, habrá que
  hacerla nativa a propósito.

## Decisiones

Las cuatro preguntas con las que se cerró el diseño y lo que se decidió:

1. **Alcance del borrado lógico: contenido y gobierno; los interruptores, no.**
   Las 14 tablas de preferencias (*me gusta*, reacciones, marcadores, vigilias,
   seguimientos, ignorados, votos de encuesta, participantes, etiquetas de hilo,
   visitas, trofeos…) siguen borrándose en físico: son de alto volumen, de baja
   relevancia para una investigación y su restricción única por par de
   identificadores obligaría a revivir la fila en cada reactivación para conservar
   solo el último estado. Reciben las siete columnas igual que las demás, y con
   Envers su borrado queda registrado como revisión, así que tampoco se pierde.
2. **Quién ve el contenido borrado: solo el rol ADMIN.** Las secciones de
   auditoría viven bajo `/api/admin/records/**` y no se añade un permiso nuevo.
   STAFF conserva lo que ya tiene hoy —la cola de moderación, el registro de
   acciones y la restauración de hilos—, que no es poco, pero no ve la pista.
3. **Ni restaurar ni purgar desde la auditoría: solo leer.** Las secciones
   muestran y filtran quién borró qué y cuándo; no hay botón de restauración ni
   purga física. La restauración de hilos que ya existe (`ThreadAdminService`) se
   mantiene tal cual. **Consecuencia aceptada y pendiente**: el proyecto no tiene
   vía para atender una solicitud real de supresión de datos personales, y la base
   de datos solo crece. Si algún día hace falta, se añade como operación
   independiente, no como parte de la consola.
4. **Profundidad: las siete columnas **y** Hibernate Envers.** Cada cambio de cada
   entidad auditada deja una revisión con su autor. Es la pieza que hace que la
   decisión 3 sea aceptable: sin restauración en la fila, la historia completa
   vive en las revisiones.

## Anexo de la fase 2: tres trampas localizadas antes de escribir el código

Preparar el borrado lógico sobre el código real —no sobre el diseño— destapó tres
sitios donde `@SQLRestriction` cambiaría algo más que la visibilidad. Quedan
anotados para que la fase los resuelva en vez de redescubrirlos:

1. **Los marcadores de un hilo borrado revientan la lista.**
   `BookmarkRepository.findByUserIdOrderByCreatedAtDescIdDesc` no junta el hilo y
   `BookmarkService.toDto` llama a `bookmark.getThread()`: con el filtro, esa
   asociación (`optional = false`) lanza `EntityNotFoundException` en lugar de no
   devolver nada —un 500 en `GET /api/bookmarks`—. Hoy no ocurre porque al borrar
   un hilo se borran también sus marcadores, pero el borrado de un hilo por el
   equipo (`ThreadAdminService.softDelete`) sí los deja colgando. Se resuelve
   juntando el hilo en la consulta: el filtro del hilo excluye sus marcadores sin
   tocar el mapeador. Los vigilados ya juntan (`join fetch w.thread`) y no
   necesitan cambio.
2. **Una denuncia sobre un mensaje de un hilo borrado por el equipo.**
   `ModerationService.toDto` hace `post.getThread().getId()` y `.getTitle()`, y el
   mensaje sigue vivo cuando el equipo borra el hilo (hoy solo se marca el hilo),
   así que la cola cargaría un hilo filtrado y lanzaría la misma excepción. La
   fase marca también los mensajes del hilo al borrarlo: `report.getPost()`
   devuelve `null` y la denuncia se renderiza como «contenido eliminado», el
   camino que 2.17.0 ya dejó probado.
3. **Restaurar un hilo no puede resucitar mensajes borrados por otra razón.** Si
   al borrar el hilo se marcan sus mensajes, al restaurarlo hay que marcar solo los
   que se fueron **con él**: un mensaje que su autor borró antes no debe volver. Se
   resuelve compartiendo el instante del borrado —el mismo `moment` para el hilo y
   sus mensajes— y restaurando los mensajes cuyo `deleted_at` sea exactamente ese.
   Comparar instantes es frágil si cada llamada usa su propio `Instant.now()`; por
   eso el instante se pasa como parámetro.

Y tres consecuencias que la fase debe conservar a propósito:

- **Dejar de borrar lo que cuelga.** Con borrado lógico ya no hace falta limpiar
  reacciones, marcadores ni vigilias al borrar un hilo: se esconden con él y
  vuelven si él vuelve. Son dos `@Modifying` menos por borrado y una restauración
  que no pierde datos. Los contadores (`post_count`, `reply_count`,
  `likes_received`) sí se ajustan, porque el contenido deja de verse.
- **`countByThreadId` cuenta solo lo vivo**, así que borrar el último mensaje
  visible de un hilo que ya tenía mensajes borrados se lleva el hilo: el filtro
  arregla de paso un caso que antes dejaba un hilo vacío en el índice.
- **Dos rutas del equipo necesitan ver lo borrado** y pasan a consulta nativa, la
  puerta que el filtro no cierra: `ThreadAdminService.restore` (cargar el hilo
  oculto para restaurarlo) y `ModerationService.overview` (contar los hilos
  borrados del resumen). Sin eso, la primera daría 404 y la segunda contaría
  siempre cero.

## Estado de la ejecución

- **Fase 1 — hecha** (`V27` + `audit.AuditableEntity` + `AuditActors` +
  `auth.AuthenticatedMember` + las 43 entidades + `RecordAuditTrailTest`): las
  siete columnas están en las 43 tablas y se rellenan solas. Todavía no hay
  borrado lógico: `deleted` nace a `false` en todas las filas y los 27 borrados
  físicos siguen donde estaban.
- **Fase 2 — hecha** (`@SQLRestriction` en las seis entidades de contenido,
  `PostService`, `ThreadAdminService`, `ProfilePostService`, `NotificationService`,
  `BookmarkRepository.findVisibleByUserId`, las consultas nativas de restauración y
  recuento, y `LogicalDeletionFlowTest` con 5 casos): el contenido publicado se
  marca y deja de cargarse, y las tres trampas del anexo siguiente están resueltas.
- **Fase 3 — hecha** (`@SQLRestriction` en `WordFilter` y `MemberNote`,
  `WordFilterService.delete`, la regla de revivir en `WordFilterRepository.revive`,
  `ModerationService.removeMemberNote` y `GovernmentDeletionFlowTest` con 3 casos).
  Las denuncias ya no se borraban en físico desde antes, así que no hacía falta
  tocarlas; los avisos, sanciones, aislamientos, apelaciones, categorías, prefijos,
  trofeos e invitaciones no tienen ruta de borrado hoy y solo reciben las columnas.
- **Fase 4 — hecha** (`audit.RecordEntity`, `RecordAuditDto`, `RecordEntityDto`,
  `RecordAuditRepository` sobre `JdbcTemplate`, `RecordAuditService`,
  `RecordAuditController`, los eventos `record_deleted`/`record_restored` en la
  pista de seguridad, la pestaña **Auditoría de registros** del panel con sus
  contratos en la SPA, `RecordAuditSectionTest` con 5 casos y `DeletionTrailTest`
  con 3). Las secciones son de lectura y solo para ADMIN —por el rol, no por un
  permiso delegable—; los borrados de notificaciones propias no emiten evento, por
  volumen y por ser una preferencia del miembro sobre su buzón.
- **Fase 5 — hecha** (`V28` con `revinfo` y 22 tablas `_aud`, `audit.AuditRevision`
  con su `AuditRevisionListener`, `@Audited` en `AuditableEntity` y en las 22
  entidades de contenido y gobierno, `@NotAudited` en contadores, presencia y la
  colección de opciones de encuesta, `GET /api/admin/records/{entity}/{id}/history`
  con su ficha en el panel, y `RevisionHistoryTest` con 4 casos). La historia
  completa de cada registro vive en las revisiones, que es lo que hace aceptable
  que el panel no restaure ni purgue.

Las cinco fases están hechas y verificadas: 155 tests de la API, 97 de la SPA,
Checkstyle, ESLint, el build de producción con plantillas estrictas y el guard en
verde.

> **Nota (2026-10-17, ADR 0034).** Envers copia todas las columnas auditadas en cada
> revisión. Los campos personales y secretos de `ForumUser` quedan fuera del historial y
> V55 eliminó sus columnas de `users_aud`. Regla desde entonces: lo que la consola de
> auditoría no muestra, no se audita.

## Anexo de la fase 5: lo que Envers no cuenta en su documentación

Tres cosas se aprendieron ejecutando, no leyendo, y las tres cambiaron el código:

1. **Envers no audita lo heredado de un `@MappedSuperclass` sin anotar.** Con
   `@Audited` solo en las entidades, las tablas `_aud` nacieron sin las siete
   columnas de auditoría: la historia guardaba el contenido pero no el estado de
   borrado de cada versión. Anotar `AuditableEntity` lo arregla, y —comprobado
   volcando el esquema— **no** convierte en auditadas a las demás entidades que la
   extienden: siguieron siendo 22 las tablas `_aud`. La superclase anotada dice
   «estas columnas forman parte de la historia», no «auditad a todas mis hijas».
2. **Borrar en lógico no produce una revisión de borrado.** `REVTYPE` sale de lo que
   Hibernate ve, y lo que ve es una actualización: la revisión de un borrado lógico
   es `MODIFICADO`. Que esa versión se distinga de una edición ordinaria depende de
   que las columnas de auditoría estén auditadas, es decir, del punto anterior. Sin
   él, la historia diría «cambió» sin decir que el cambio fue desaparecer.
3. **El DDL de las tablas `_aud` se congeló desde el propio Hibernate.** Con
   `ddl-auto: validate`, escribir 23 tablas a mano era un fallo seguro por tipo o
   por nombre. Se arrancó el contexto una vez con `ddl-auto: update`, se volcó el
   esquema con `SCRIPT NODATA` de H2 y se normalizó a una migración de Flyway —sin
   el contador de identidad, que depende de los datos—. Es la razón de que `V28`
   tenga exactamente las columnas que el modelo espera: no se escribieron, se
   copiaron de quien las iba a validar.

Queda fuera, a propósito: ninguna sección muestra el **contenido** de una versión
anterior, solo quién la escribió y cuándo. Devolver el estado de una fila a una
revisión concreta es una restauración, y la decisión 3 las dejó fuera del panel.
