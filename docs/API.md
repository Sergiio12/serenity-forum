# API REST — Serenity Forum

Contrato completo de la API. Base: `http://localhost:8080/api`. Autenticación por
**JWT Bearer** (cabecera `Authorization: Bearer <token>`), emitido por `POST /auth/login`.
Salvo que se indique lo contrario, los `GET` de lectura pública son anónimos; escribir exige sesión.
Errores en formato RFC 7807 (`application/problem+json`) con `title`, `detail` y, en validaciones,
`errors[]`. Dos respuestas transversales desde la 2.169.0 (S-72): la misma escritura llegando **dos
veces en el mismo instante** (doble clic, dos pestañas: seguir, agradecer, vigilar una etiqueta,
pedir el resumen, registrar el mismo nombre…) responde `409` igual que la secuencial —la restricción
única de la base la detiene al confirmar y no es un incidente—; y una transacción que el motor
aborta por un bloqueo (interbloqueo, espera agotada) responde `409` con `Retry-After: 1`: no se
escribió nada y basta con repetir la petición.

Notas transversales desde la 2.19.0:

- **Referencias externas**: toda `{id}` de una URL de contenido acepta en realidad una referencia
  dual —la **clave pública** del recurso (lo que el navegador ve) y, desde las consolas del staff,
  su PK numérico. Los DTO de hilos, posts, conversaciones y muro exponen su `publicKey`.
- **Paginación**: todo listado acepta `page` (≥0) y `size`, acotado en servidor al techo duro de
  **100** filas (`size=9999` → 100).
- **429 anti-abuso**: login/registro por IP; sondeo de nombres 60/h e IP; y por cuenta autenticada
  los canales de creación (hilos 5, respuestas 60, acciones de muro 30, privados 120 y conversaciones nuevas 10, reportes 10
  por hora; exportación de datos propios 3 al día). El `detail` del error indica siempre qué canal se agotó
  y la respuesta lleva `Retry-After` (segundos hasta que la ventana deslizante libera un hueco, nunca 0;
  RFC 6585). CORS expone `Retry-After` y `ETag` para clientes en otro origen. Las pruebas de
  credencial dentro de una sesión (`change-password`, `2fa/enable`, `2fa/disable`, baja de
  cuenta) consumen el mismo presupuesto que el login de esa dirección y cuenta (S-26).
- **413 cuerpo demasiado grande**: ningún cuerpo de `/api/**` puede superar **2 MiB**
  (`serenity.security.max-request-bytes`); con `Content-Length` declarado se rechaza sin leerlo,
  y un cuerpo troceado se corta al llegar al límite (S-23). Mismo techo que las subidas
  multipart y que `client_max_body_size` en nginx.
- **Perímetro del equipo**: todo `/api/admin/**` y `/api/moderation/**` responde `401` sin sesión
  y `403` a una cuenta sin rol de equipo ni permiso delegado antes de llegar a ningún controlador
  (ni a la validación de su cuerpo; S-27); dentro, cada ruta exige además su permiso granular.

Esquema de base: migraciones Flyway `V1`–`V50` (ver `ARCHITECTURE.md` y `docs/SCHEMA.md`,
que se genera desde las propias migraciones).

---

## Autenticación — `/auth`

| Método | Ruta               | Cuerpo                                  | Respuesta                              |
| ------ | ------------------ | --------------------------------------- | -------------------------------------- |
| GET    | `/auth/username-available?username=` | Comprobación en vivo de unicidad: `{available, reason}`; rechaza duplicados y nombres reservados |
| POST   | `/auth/register`   | `{username, email, password, ageConfirmed, inviteCode?}` — `ageConfirmed` es la declaración de tener la edad mínima (16, ADR 0019): ausente o `false` → `400` | `201 {token, user: SelfUser}` sin remitente de correo. Con remitente (ADR 0035): `202 {emailVerificationPending: true}` sin token ni usuario, **idéntico** exista o no ya la dirección (el buzón decide: enlace de activación o aviso de «ya tienes cuenta»); el usuario ocupado sigue siendo `409`; relé caído → `503` y ninguna cuenta creada |
| POST   | `/auth/verify-email` | `{token}` (del enlace `/correo/verificar?token=`, 48 h) | `200 {token, user}`: confirma la dirección y abre la primera sesión; `400` si el enlace no vale, la cuenta ya no existe o **ya estaba activada** (el enlace vale una sola vez, S-19). Pública; comparte el límite por IP del alta |
| POST   | `/auth/login`      | `{identifier, password}` (usuario o email) | `200 {token, user: SelfUser, passwordAdvice?}` — `passwordAdvice` es `common` (contraseña de la lista de comunes) o `identity` (lleva el usuario o el correo) cuando la contraseña usada se rechazaría hoy; solo informa, nunca bloquea (S-16). Contraseña correcta con correo sin confirmar → `403` con `type: urn:serenity:problem:email-unverified` y se reenvía el enlace (3/h por cuenta) Cuando todos los factores pasan desde una dirección que la cuenta no había usado en sus últimos 90 días de historial (y hay historial), el titular recibe una notificación `SECURITY` sin actor y un correo si hay remitente, y el rastro guarda `login_new_address` con la red (`/24` o `/48`), nunca la dirección completa (B-84, S-90) |
| GET    | `/auth/me`         | —                                       | `SelfUser` (bio, ubicación, firma, **birthDate**, `avatarUrl`, `quietUntil` si hay pausa de bienestar activa, `lang` si la cuenta tiene idioma guardado, `totpEnabled` y `passkeyCount` (cuántas llaves de acceso tiene; alimenta el aviso de la barra del equipo, B-83), `permissions`: claves efectivas del catálogo —ADMIN todas, STAFF las `moderation.*` salvo sobrescritura, MEMBER las delegadas— con las que la SPA decide qué consolas ofrecer; la API sigue exigiendo cada clave en su ruta, ADR 0039) |
| POST   | `/auth/change-password` | `{currentPassword, newPassword}`   | `204`; cada intento cuenta contra el muro de login de la IP y la cuenta (`429`) |
| POST   | `/auth/change-email` | `{currentPassword, newEmail}` | ADR 0046. `202 {pending:true, email}` (`email` = la actual, enmascarada): enlace de 24 h al buzón nuevo; la cuenta sigue con su dirección hasta abrirlo y el buzón actual recibe «Cambio de correo pedido». Una dirección ya usada responde igual (nota a su dueño, sin enlace). `200 {pending:false}` cuando el foro no tiene correo saliente: el cambio se aplica con la contraseña (`409` si la dirección existe). `400` contraseña incorrecta o misma dirección; `429` más de 3 por hora o muro de login |
| POST   | `/auth/change-email/confirm` | `{token}` | Público; `204`: la cuenta pasa a la nueva dirección, `emailVerifiedAt` se renueva, baja del resumen semanal (el consentimiento era de la dirección anterior), audita `email_changed` y envía «Correo de tu cuenta cambiado» al buzón antiguo. `400` si el enlace no vale, caducó, ya se usó, la contraseña cambió después de pedirlo o la dirección se registró entre medias |
| POST   | `/auth/password-reset` | `{identifier}` (usuario o correo) | «¿Olvidaste tu contraseña?» (ADR 0036): **siempre `202`**, exista o no la cuenta; si existe, verificada y no eliminada, el correo con el enlace `/correo/contrasena?token=` (1 h, un solo uso) sale en segundo plano. Pública; 10/h por IP (presupuesto del alta) y 3 correos/h por cuenta. `400` si el foro no tiene remitente (`GET /site` → `passwordResetAvailable`) |
| POST   | `/auth/password-reset/confirm` | `{token, password}` | `204`: aplica la política de contraseñas, guarda la nueva, sube `tokenVersion` (todas las sesiones fuera), audita `password_reset` y envía el recibo «Contraseña restablecida» al dueño (S-75); **no abre sesión**. `400` si el enlace no vale, caducó o ya se usó (el token va atado al hash que sustituye) |
| POST   | `/auth/login/verify` | `{challengeToken, code}`               | Segundo paso cuando `login` respondió `totpRequired: true` con un `challengeToken` de corta vida; `200 {token, user, passwordAdvice?}`. La respuesta del reto trae también `secondFactor: {totp, passkey}` (ADR 0043); con `totp: false` este paso responde `401` |
| POST   | `/auth/login/passkey/options` | `{challengeToken}`          | Pública. Opciones WebAuthn (`challenge`, `rpId`, `allowCredentials`, `userVerification`) para responder al reto con una llave de acceso; el reto es el mismo que acepta `/login/verify` (ADR 0043) |
| POST   | `/auth/login/passkey` | `{challengeToken, credential}`        | Segundo paso con la firma del autenticador (`PublicKeyCredential.toJSON()`); `200 {token, user}`. `400` reto reutilizado o cuerpo ilegible, `401` firma, origen, `rpId` o contador inválidos (se audita `passkey_rejected`) |
| GET    | `/auth/passkeys`   | —                                       | Llaves de acceso de la cuenta: `[{id, label, createdAt, lastUsedAt, userVerified, transports}]` (nunca la clave) |
| POST   | `/auth/passkeys/options` | —                                 | Opciones de registro WebAuthn (`rp`, `user`, `challenge`, `pubKeyCredParams` ES256/RS256, `excludeCredentials`, `attestation: none`); el desafío vale 5 min; **step-up** (S-74) |
| POST   | `/auth/passkeys`   | `{label, credential}`                   | Registra la llave que creó el navegador; `201 Passkey`. `400` desafío caducado, atestación no `none`, algoritmo no admitido, credencial repetida o ya 5 llaves; audita `passkey_added` y avisa por correo si hay remitente; **step-up** (S-74) |
| DELETE | `/auth/passkeys/{id}` | `{currentPassword}`                  | Retira la llave; **exige la contraseña actual** (una sesión robada no puede desarmar el factor): `204`, `400` contraseña incorrecta, `404` si no es tuya; audita `passkey_removed` |
| POST   | `/auth/2fa/setup`  | —                                       | `{secret, otpauthUri}` para la app de códigos; no activa nada hasta confirmar; **step-up** (S-74) |
| POST   | `/auth/2fa/enable` | `{code}`                                | Activa el segundo factor con un código válido; `200` vacío, audita `totp_enabled`; los intentos cuentan contra el muro de login (`429`); **step-up** (S-74) |
| POST   | `/auth/2fa/disable` | `{code}`                               | Lo desactiva; el código vigente prueba la posesión; `200` vacío, audita `totp_disabled`; mismo muro; **step-up** (S-74) |
| POST   | `/auth/logout-sessions` | —                                   | Cierra la sesión en todos los dispositivos, este incluido (sube `tokenVersion`); `204`, audita `sessions_revoked` |
| POST   | `/auth/logout-others`   | —                                   | Cierra la sesión en los **demás** dispositivos y devuelve `{token, user}` nuevo para este (conserva `remembered`); acción con reautenticación (S-59), audita `sessions_revoked_others` |
| POST   | `/auth/reauth`     | `{password}`                            | **Confirmar la identidad sin cerrar nada** (ADR 0044): `200 {token, user}` con un token nuevo de la misma `tokenVersion` (las demás sesiones siguen) y el mismo plazo largo si la sesión era «recordada»; audita `step_up`. `401` contraseña incorrecta (+ `login_failed`); cada intento cuenta contra el muro de login de la cuenta (`429`). Lo pide la SPA cuando una acción marcada responde `403 step-up-required` |
| POST   | `/auth/reauth/passkey/options` | —                          | Opciones WebAuthn (`challenge` de un solo uso, 5 min; `allowCredentials` de la propia cuenta) para confirmar la identidad con una llave; `400` si la cuenta no tiene llaves |
| POST   | `/auth/reauth/passkey` | `{credential}`                      | Confirma la identidad con la firma de la llave; misma respuesta que `/auth/reauth`. `400` reto caducado o reutilizado, `401` firma, origen o contador inválidos (`passkey_rejected`) |

Roles: `MEMBER`, `STAFF`, `ADMIN`. Las contraseñas se guardan con BCrypt.

**Acciones con reautenticación (ADR 0044).** `PUT /moderation/users/{u}/role`,
`PUT /admin/users/{u}/permissions`, `DELETE /admin/users/{u}`,
`DELETE /admin/users/{u}/second-factor`, `PUT /admin/users/{u}/email`, `PUT /admin/site`, `POST /admin/invites` (S-103), las dos descargas masivas
(`GET /members/me/export`, `GET /admin/audit/export`; S-57) y `POST /auth/logout-others`
(S-59; `logout-sessions` no lo necesita porque también mata al que llama) y, desde la 2.171.0, la
alta y la baja de un segundo factor (`POST /auth/2fa/setup`, `/2fa/enable`, `/2fa/disable`,
`POST /auth/passkeys/options`, `POST /auth/passkeys`; S-74 —`DELETE /auth/passkeys/{id}` ya lleva
la contraseña en el cuerpo y no pide una segunda prueba—) exigen que el token haya
demostrado una credencial (contraseña, código o llave) hace **menos de 10 minutos** (`iat`).
Si no, responden `403` con `type: urn:serenity:problem:step-up-required` y el cliente debe
pasar por `POST /auth/reauth` (o su pareja con llave) y repetir la petición con el token
nuevo; las lecturas corrientes nunca lo piden. La SPA lo hace sola con un diálogo.

## Foros y categorías — `/categories`

| Método | Ruta                          | Descripción                                    |
| ------ | ----------------------------- | ---------------------------------------------- |
| GET    | `/categories`                 | Árbol con contadores y último mensaje visible: `latestPost{threadId, threadKey, threadTitle, postId, postKey, authorUsername, at, authorAvatarUrl}` (autor del **mensaje**, no del hilo; `postId`/`postKey` nulos si lo único del hilo sigue en cuarentena) |
| GET    | `/categories/{slug}`          | Un foro con sus subforos                       |
| POST   | `/categories`                 | Crear un grupo de primer nivel (ADMIN) `{name, description, slug?}` |
| POST   | `/categories/{parentSlug}/forums` | Crear subforo (STAFF) `{name, description}` |
| PUT    | `/categories/{slug}`          | Editar/reordenar (STAFF)                       |
| POST   | `/categories/{slug}/visit`    | Marcar el nodo leído (marcador de visita)      |
| POST   | `/categories/{slug}/read`     | Marcar leído el foro y sus subforos            |
| POST   | `/categories/read-all`        | Marcar leídos todos los foros en una llamada; responde `{boards}` |

## Recursos del foro — `/categories/{slug}/resources`

| Método | Ruta | Descripción |
| ------ | ---- | ----------- |
| GET | `/categories/{slug}/resources?page=&size=` | Listado paginado y público de recursos visibles del foro, ordenado por posición de publicación |
| GET | `/categories/{slug}/resources/{ref}` | Ficha pública de un recurso por `publicKey`; el recurso debe pertenecer al foro de la URL |
| POST | `/categories/{slug}/resources` | Publicar `{title, summary, body, externalUrl?}`; solo STAFF/ADMIN, `201` |
| PUT | `/categories/{slug}/resources/{ref}` | Editar los campos del recurso; solo STAFF/ADMIN y sin moverlo de foro |
| DELETE | `/categories/{slug}/resources/{ref}` | Retirada lógica auditable; solo STAFF/ADMIN, `204` |

El `body` es texto plano (`12000` caracteres como máximo), no HTML. `externalUrl`, si se
incluye, solo acepta `http://` o `https://`. Publicar, editar y retirar dejan
`resource_published` / `resource_updated` / `resource_deleted` en el registro de seguridad con la
referencia, el foro y el título (S-108). La respuesta lleva `{publicKey, categorySlug,
categoryName, title, summary, body, externalUrl, author, createdAt, updatedAt}`.

## Calendario de la comunidad — `/events`

| Método | Ruta | Descripción |
| ------ | ---- | ----------- |
| GET | `/events?year=&month=&page=&size=` | Agenda del mes UTC (por defecto, el mes actual), ordenada por inicio; incluye eventos que atraviesan el mes y responde `PageResponse<CommunityEventDto>` |
| GET | `/events/calendar.ics` | Suscripción pública iCalendar (RFC 5545), con eventos en curso y de los próximos 12 meses; mantiene las cancelaciones para que los clientes las retiren. Nombre del calendario y «Enlace de reunión» según `Accept-Language` (es/en), con `Vary: Accept-Language` |
| GET | `/events/{ref}` | Ficha pública de un evento por `publicKey` (o PK numérico desde herramientas de staff) |
| POST | `/events` | Publicar `{title, description, startsAt, endsAt?, location?, meetingUrl?, cancelled?}`; solo STAFF/ADMIN, `201` |
| PUT | `/events/{ref}` | Editar los mismos campos; solo STAFF/ADMIN |
| DELETE | `/events/{ref}` | Retirada lógica auditable; solo STAFF/ADMIN, `204` |

`startsAt` y `endsAt` son instantes ISO-8601. `endsAt`, si existe, debe ser posterior
a `startsAt`; los enlaces opcionales solo aceptan `http://` o `https://`. Publicar, editar y
retirar dejan `event_published` / `event_updated` / `event_deleted` en el registro de seguridad
con la referencia, el título y el inicio, nunca la descripción ni el enlace (S-108). El DTO devuelve
`{publicKey, title, description, startsAt, endsAt, location, meetingUrl, cancelled, organizer}`.
El feed iCalendar usa UTC, limita el horizonte a 12 meses, conserva eventos cancelados y no requiere
sesión; puede añadirse a Apple Calendar, Google Calendar, Thunderbird o cualquier cliente RFC 5545.

## Hilos — `/threads` (rutas bajo `/api`)

| Método | Ruta                                | Descripción                                    |
| ------ | ----------------------------------- | ---------------------------------------------- |
| GET    | `/categories/{slug}/threads`        | Listado paginado; `?page&size&sort&prefix`. Cada fila lleva `lastPostAuthorUsername`, `lastPostKey` y `lastPostAvatarUrl` (último mensaje visible; nulos si no hay ninguno) y `excerpt` (primeras palabras del mensaje inicial en texto plano, ≤ 160 caracteres; nulo si el inicial está en cuarentena, borrado o marcado como contenido sensible). 404 si el foro no existe (igual que su ficha) |
| POST   | `/categories/{slug}/threads`        | Crear `{title, content, poll?, prefix?, tags?}`. Los filtros de palabras leen **título y apertura juntos**: `BLOCK` ⇒ 400 sin crear nada; `QUARANTINE` retiene la apertura y el hilo espera con ella (`awaitingReview`). Las etiquetas y la pregunta y opciones de la encuesta pasan por el mismo filtro: coincidencia ⇒ 400 sin crear nada |
| GET    | `/threads/{id}/similar?limit=`    | Hilos relacionados: primero por etiquetas compartidas (por actividad), si no los últimos del mismo foro; excluye el propio hilo |
| GET    | `/threads/{id}/summary`           | Mapa del hilo: `{replies, participants, views, reactions, createdAt, lastPostAt, topPosters[{member, posts}] (6 más activos), popularPosts[{postId, postKey, author, excerpt, reactions, createdAt}] (3 más reaccionados)}`; misma visibilidad y 404 que el hilo |
| GET    | `/threads/{id}`                     | Hilo con posts paginados, encuesta y metadatos; `awaitingReview` cuando su apertura sigue en cuarentena (404 para quien no sea su autor ni staff; ningún listado lo nombra). Un hilo borrado (`deleted: true`) solo lo abre el equipo —con los mensajes que se ocultaron con él, para decidir si restaurarlo—; para el resto es 404, también por clave pública. `viewCount` cuenta una vista por lector (cuenta o, si no hay sesión, dirección) cada 30 min, no por petición |
| GET    | `/threads/trending`                 | Tendencias por actividad reciente               |
| POST   | `/threads/{id}/posts`               | Responder `{content 2..20000, sensitiveContent}`; 400 si el hilo está cerrado o pendiente de revisión. Una respuesta retenida (`quarantined`) no mueve `replyCount`, `postCount`, `lastPostAt` ni avisa a nadie hasta que el staff la aprueba |
| PUT    | `/threads/{id}/tags`                | Etiquetas `{tags: []}` (autor o `moderation.posts`, máx. 5; ADR 0040). Una etiqueta nueva es una página pública: los nombres pasan por el filtro de palabras (coincidencia ⇒ 400; el equipo está exento) |
| PUT    | `/threads/{id}/prefix`              | Prefijo `{prefix}` (autor o `moderation.posts`)  |
| POST   | `/threads/{id}/best-answer/{postId}` | Marcar mejor respuesta (autor o `moderation.posts`) |
| DELETE | `/threads/{id}/best-answer`         | Quitar mejor respuesta                          |
| POST   | `/threads/{id}/moderate`            | Sticky/lock (`moderation.posts`: el equipo por defecto, un miembro por concesión; 403 auditado) |
| POST   | `/threads/{id}/rename`, `/move`     | Renombrar y mover de foro (`moderation.posts`; sin filtros de palabras: quien modera está exento) |
| DELETE | `/threads/{id}`                     | Borrado lógico (`moderation.posts`)             |
| POST   | `/threads/{id}/restore`             | Restaurar borrado (`moderation.posts`); por id numérico o clave pública |
| POST   | `/threads/{id}/poll/vote`, `/poll/close` | Votar/cerrar encuesta. La encuesta sigue la visibilidad del hilo (S-89): hilo borrado → `404` salvo equipo; hilo en cuarentena → `404` salvo autor y equipo |
| POST   | `/threads/{id}/watch`               | Vigilar/ dejar de vigilar                       |
| POST   | `/threads/{id}/bookmark`            | Marcador                                        |

## Mensajes — `/posts`

Cada `Post` incluye `thanksCount` y `thankedByMe` además del resumen de reacciones;
las gracias no cambian `reactionScore` ni `myReaction`. `supportOffered` solo
viene a `true` en la respuesta a quien acaba de publicar o editar (nunca en una
lectura ni para terceros): el cliente le muestra la tarjeta de apoyo. No dice
por qué.

| Método | Ruta                        | Descripción                                       |
| ------ | --------------------------- | ------------------------------------------------- |
| POST   | `/posts/{id}/react`         | Reacción: añadir, cambiar o quitar. Presupuesto social `posting.social-actions-per-hour` (120, compartido con «seguir»; `429`); quitarla y volver a ponerla no vuelve a avisar al autor (S-78) |
| POST   | `/posts/{id}/thank`         | Dar o retirar un agradecimiento; responde `{thanksCount, thankedByMe}`. Presupuesto social y aviso único por mensaje, como las reacciones (S-79) |
| GET    | `/posts/{id}/reactions`     | Quién reaccionó: `{total, groups[{type, label, count, members[{member, reactedAt}]}]}`, tipos en orden fijo y miembros del más reciente al más antiguo (hasta 200); público; 404 si no vería el mensaje |
| PUT    | `/posts/{id}`               | Editar `{content, reason?}` — crea revisión. El texto nuevo pasa por los filtros de palabras (`BLOCK` → 400 sin tocar el mensaje; `QUARANTINE` retiene una respuesta editada como si fuera nueva y, en el mensaje de apertura, pide reformular con 400) y por el léxico de apoyo. `reason` se imprime bajo el mensaje: si coincide con un filtro, 400 sin tocar nada |
| DELETE | `/posts/{id}`               | Borrar con motivo (autor o `moderation.posts`; igual que `PUT`) |
| POST   | `/posts/{id}/pin`, `/spam`  | Fijar mensaje / marcar spam (STAFF)               |
| GET    | `/posts/{id}/edit-history`  | Revisiones `{revisions[]}` (autor o STAFF)        |
| GET    | `/posts/{id}/location?size=15` | Página del mensaje en su hilo para quien pregunta: `{threadId, threadKey, postId, postKey, page, pageSize, position, quarantined}`; 404 si no lo vería (público) |
| POST   | `/posts/{id}/edit-history/{revisionId}/restore` | Restaurar revisión (autor o STAFF). Es una edición más (S-115): mismo filtro de palabras, misma retención en cuarentena, misma criba de apoyo y mismo bloqueo para cuentas en silencio o suspendidas (`400`/`403`) |

## Miembros — `/members`

| Método | Ruta                              | Descripción                                     |
| ------ | --------------------------------- | ----------------------------------------------- |
| GET    | `/members?q&sort&rank&page&size`  | Directorio público. `sort` ∈ `points` (por defecto) · `posts` · `likes` · `newest`; otro valor ⇒ **400** con los aceptados. `q` filtra por nombre de usuario (contiene, sin distinguir mayúsculas, **literal**: `%`, `_` y `\` no son comodines; se acota a 40 caracteres). `rank` acota a un rango: `team` (STAFF y ADMIN, por rol) o el *slug* de un peldaño de la escalera (`new` · `active` · `known` · `veteran` · `expert` · `legend`, por puntos de trofeo en `[peldaño, siguiente)`); se combina con `q` y `sort`; otro valor ⇒ **400**; en blanco no filtra. `size` tope 100. Nunca lista cuentas eliminadas ni altas pendientes de confirmar el correo (ADR 0035): hasta abrir su enlace no son miembros, y su perfil responde `404` |
| GET    | `/members/highlights?limit=3&category=` | Destacados del mes UTC: `{period, member, posts, reactions, score}`; `category` restringe al slug de un foro hijo, actividad visible, `score = posts * 3 + reactions`, límite público 12; grupo desconocido o de navegación ⇒ error |
| GET    | `/members/online`                 | Conectados ahora como fichas planas (equipo primero, hasta 60). Misma fuente que `/presence/online`; la SPA usa esta última |
| GET    | `/members/{username}`             | Perfil completo: **birthday** (día-mes ISO `--MM-DD`), birthdayToday y **age** solo mientras el miembro los muestre (`showBirthday`); **birthDate** (fecha completa) únicamente en el propio perfil (S-06, ADR 0033); **gender**, **status** (última publicación del propio muro), **followsYou**, **lastSection** («viendo …»; `null` si el miembro oculta su presencia) y **warningPoints** (`null` salvo para el propio miembro y el staff); desde la 2.170.0, **signature** (la misma regla que bajo los mensajes: `null` sin firma o con la firma apagada) y **threadCount** (hilos visibles abiertos por el miembro) |
| GET    | `/members/birthdays?windowDays=7` | **Widget de cumpleaños** (público): `[{card, birthday (--MM-DD), birthdayToday, daysUntilBirthday, turningAge}]` — solo miembros con `showBirthday`; la fecha completa no viaja; hoy primero, orden por días y nombre; 29-F se celebra el 28 en años no bisiestos |
| PUT    | `/members/me`                     | Actualizar perfil `{bio, location, signature, birthDate}` — `birthDate` `yyyy-MM-dd` o `""`/`null` para quitar; rechaza fechas futuras o anteriores a 1900; una `birthDate` que indique menos de 16 años se rechaza con `400` y un mensaje que remite a la ayuda (ADR 0019). `bio`, `location` y `signature` pasan por el filtro de palabras como un mensaje: coincidencia ⇒ `400` (el equipo está exento) |
| PUT    | `/members/me/avatar`               | Multipart autenticado con la parte `file`; PNG/JPEG/GIF, hasta 1 MiB y 4.194.304 píxeles; se normaliza a JPEG y responde `{avatarUrl}`. 12 subidas por cuenta y hora, contadas antes de decodificar (`429` + `Retry-After`) |
| DELETE | `/members/me/avatar`               | Elimina el avatar actual; idempotente, `204` |
| GET    | `/members/{username}/avatar`       | JPEG normalizado público, `404` si no existe; la clave de almacenamiento nunca aparece en el JSON |
| GET/PUT| `/members/me/settings`            | Preferencias del miembro. Además de los interruptores, `PUT` acepta `pauseDays` (1–30 empieza o reajusta la **pausa de bienestar** por esos días; 0 la termina) y la respuesta lleva `quietUntil` (instante ISO o ausente). `lang` (`es`/`en`, nulo si nunca se eligió) es el idioma de la interfaz y de los correos del foro: se guarda al tocar el selector con sesión, vuelve en `SelfUser.lang` y la SPA lo aplica al entrar (ADR 0028); otro valor → 400 «idioma no disponible». `showBirthday` (verdadero por defecto) decide si los demás ven el día-mes de nacimiento, la edad y la entrada del widget de cumpleaños (S-06). Mientras dura la pausa, las notificaciones sociales se guardan pero no se empujan (SSE ni Web Push) y la SPA esconde contadores; sanciones, avisos, cambios de rol y resoluciones llegan igual (ADR 0016) |
| GET    | `/members/me/export`              | **Mis datos** (ADR 0013): JSON descargable (`attachment`, `no-store`) con `format`, `profile` (correo incluido), `settings` y las secciones `threads`, `posts`, `wallPosts`, `wallComments`, `privateMessages` (solo los propios), `moodEntries`, `bookmarks`, `following` y, desde la edición `serenity-member-export/2` (2.104.0), el bloque `activity` con `watchedThreads`, `watchedTags`, `ignoredMembers`, `pollVotes`, `reactions`, `thanks`, `appeals` (solo el texto propio), `reportsFiled` (solo el motivo propio) y `trophies`; cada sección `{items, count, truncated}` con tope de 5000 filas. Direcciones de acceso y suscripciones push quedan fuera a propósito (datos de seguridad, ADR 0013). Nada escrito por otros. **3 por día y cuenta** (`429`); deja `data_exported` en `audit_log`. **Reautenticación** (ADR 0044, S-57): con un token de más de 10 min responde `403 step-up-required`; cada descarga avisa al titular con una notificación `SECURITY` sin actor y un correo si hay remitente |
| POST   | `/members/me/deletion`            | **Baja de cuenta** (ADR 0018): `{password, totp?}` prueba que es la propia persona (cuenta contra el muro de login de la IP y la cuenta: `429` con `Retry-After`); devuelve `SelfDto` con `deletionScheduledFor` = ahora + 14 días. La cuenta sigue funcionando hasta entonces. `403` para cuentas del equipo; `400` con contraseña o código incorrectos. Deja `account_deletion_requested` en `audit_log` |
| DELETE | `/members/me/deletion`            | Cancela la baja pendiente (`400` si no hay ninguna); nada se tocó. Deja `account_deletion_cancelled`. Pasado el plazo, la tarea nocturna (04:45) aplica la tumba V15 y borra diario de ánimo, suscripciones push, marcadores, seguimientos, avatar, bandeja, ignorados, trofeos, visitas, direcciones de acceso, preferencias y permisos delegados (`record_deleted`, `personal_data_erased`), cierra el canal en vivo y nada vuelve a notificar a la cuenta (S-38); los mensajes permanecen con el nombre de usuario |
| POST/DELETE | `/members/{username}/follow` | Seguir / dejar de seguir. Mismo presupuesto social que las reacciones; deshacer y rehacer no vuelve a avisar (S-78). Si el miembro te ignora, `403` «No puedes seguir a este miembro.» y al ignorarte retira el seguimiento que ya tuvieras (S-88) |
| GET    | `/members/{username}/threads?page&size`, `…/posts?page&size` | Historial completo del miembro, del más reciente al más antiguo (hilos abiertos; mensajes en hilos vivos, aperturas incluidas), mismo filtro de visibilidad que el resumen del perfil; público, `size` recortado a 100 (B-111) |
| GET    | `/members/{username}/followers`, `/following` | Grafos sociales, **paginados** desde 2.194.0 (`page`, `size` ≤ 100, por defecto 20; lo más reciente primero): `{items, page, size, totalElements, totalPages}` de tarjetas (S-104). Antes devolvían la lista entera sin tope |
| GET    | `/members/{username}/rank`        | Título y trofeos del miembro                    |
| GET    | `/members/me/ignored`             | Lista de ignorados                              |
| PUT/DELETE | `/members/{username}/ignore`  | Ignorar / dejar de ignorar. Quien es ignorado no ve señal alguna, pero (S-31, 2.133.0) no puede abrir conversaciones con quien le ignora (`403` «no acepta conversaciones privadas», igual que la política de privacidad), ni responder en las ya abiertas mientras esa persona siga en ellas (`403`), ni publicar en su muro (`403`), y ninguna acción suya (mención, me gusta, respuesta, seguimiento) hace sonar su campana; tampoco puede seguirle, y el seguimiento previo se retira al ignorar (S-88, 2.185.0). Techo de 500 miembros ignorados por cuenta (`400` con mensaje; S-112) |

## Muro del perfil

| Método | Ruta                                | Descripción                        |
| ------ | ----------------------------------- | ---------------------------------- |
| GET    | `/members/{username}/wall`          | Publicaciones con **comentarios anidados** y `likesUsernames` (para «A X le gusta esto.») |
| POST   | `/members/{username}/wall`          | Publicar en el muro; la respuesta puede traer `supportOffered` (solo para quien escribe). El muro no tiene cuarentena: cualquier filtro de palabras que coincida ⇒ 400 (`QUARANTINE` pide reformular); el equipo está exento |
| POST   | `/profile-posts/{ref}/comments`     | Comentar una publicación del muro; misma marca `supportOffered` y misma criba de filtros que el muro |
| POST   | `/profile-posts/comments/{ref}/like` | Me gusta en un comentario         |
| POST   | `/profile-posts/{ref}/like`         | Me gusta                           |
| PUT    | `/profile-posts/{ref}`              | Editar cuerpo: autor o permiso `moderation.posts` (no basta el rol STAFF); el texto nuevo pasa por los filtros y por el léxico de apoyo como uno nuevo (`supportOffered` para el autor; S-111). La edición de contenido ajeno se registra en moderación |
| DELETE | `/profile-posts/{ref}`              | Borrar: autor, dueño del muro o permiso `moderation.posts`; el dueño puede retirar contenido ajeno, pero no editarlo. El borrado por moderación se registra |

## Mensajería privada — `/conversations`

| Método | Ruta                       | Descripción                                 |
| ------ | -------------------------- | ------------------------------------------- |
| GET    | `/conversations?page&size` | Bandeja paginada (20 por defecto) con no leídos |
| GET    | `/conversations/unread-count` | Contador para la campana                 |
| GET    | `/conversations/{id}`      | Conversación con sus 200 mensajes más recientes (`messages`, de más antiguo a más nuevo) y el tamaño total (`messageCount`). Quien la abandonó ve la historia congelada en el momento de irse: ni `messages` ni `messageCount` incluyen lo escrito después (S-93) |
| GET    | `/conversations/{id}/messages?before&size` | Página anterior a `before` (id exclusivo del mensaje más antiguo visible); devuelve `{messages, hasMore}`, ordenada de más antigua a más reciente. `size` predeterminado 50, acotado a 1–100; acceso solo para participantes y, tras abandonar, limitado al instante de salida |
| POST   | `/conversations`           | Iniciar `{recipients[], title, message}` (1–5 destinatarios). 10 conversaciones nuevas por cuenta y hora además del presupuesto de mensajes (`429` + `Retry-After`; S-110) |
| POST   | `/conversations/{id}/messages` | Responder                               |
| POST   | `/conversations/{id}/read` | Marcar leída                                |
| POST   | `/conversations/{id}/leave`| Abandonar: no se recibe ni se lee nada posterior; la historia previa se conserva |

## Notificaciones, menciones, social

| Método | Ruta                                   | Descripción                       |
| ------ | -------------------------------------- | --------------------------------- |
| GET    | `/notifications?page&size&unread`, `…/unread-count` | Campana; `unread=true` lista solo las no leídas. Cada aviso lleva `threadKey` y, si ocurrió en un mensaje que aún existe, `postId`/`postKey` para abrir su página. `message` se compone en el idioma de `Accept-Language` (es/en; ADR 0030) a partir de la plantilla y los argumentos guardados; los avisos anteriores a v2.117.0 y los que no cupieron salen en español tal como se guardaron. `actorUsername` es `null` en los avisos del equipo (sanción, veredicto, apelación, hilo moderado, rol, advertencia, seguridad): los firma el equipo, no una persona (S-36). Retención: leídos 90 días, borrados 30, cualquiera 365 (S-80) |
| GET    | `/notifications/{id}`                  | Detalle de una notificación propia; `404` si no existe, fue borrada o pertenece a otra cuenta. Los avisos de muro nuevos incluyen `targetProfileUsername` con el perfil real; los antiguos pueden dejarlo en `null` y abrir su propio detalle |
| POST   | `/notifications/{id}/read`, `/read-all`| Marcar leídas                     |
| DELETE | `/notifications/{id}`                  | Borrar una notificación propia    |
| —      | Menciones `@nombre`                    | En mensajes, muro y comentarios; avisan a los 10 primeros miembros distintos citados por mensaje (S-114); el resto queda como texto |
| POST   | `/notifications/stream-ticket`         | Ticket efímero (60 s, un uso) para abrir el flujo SSE |
| GET    | `/notifications/stream?ticket=`        | Flujo en vivo (EventSource); el viejo `?token=` ya no autentica. Se cierra desde el servidor al revocar las sesiones (cambio de contraseña, `logout-sessions`, restablecimiento, reinicio de 2FA; S-37); como mucho 8 tickets pendientes por cuenta. El `message` del evento `notification` —y el del Web Push— va en el idioma de la cuenta (`lang`), español si no se eligió. El cuerpo del Web Push es **discreto** (S-106): respuestas, menciones, gracias, seguimientos, soluciones y etiquetas viajan tal cual (nombres y títulos públicos); un mensaje privado, una publicación o comentario en el perfil dicen solo quién y qué («{0} te ha enviado un mensaje privado.») y las sanciones, avisos, resoluciones, señales y avisos de seguridad solo «Tienes una notificación nueva.»; el texto completo espera en la campana |
| GET    | `/notifications/push/config`           | Capacidad Web Push y clave pública VAPID; devuelve solo el estado del miembro autenticado |
| PUT    | `/notifications/push/subscription`     | Registra o rota `{endpoint, keys: {p256dh, auth}}`; responde `201` con el estado del dispositivo. Techo de 8 por cuenta: el noveno retira el más antiguo (S-76); 20 registros por hora y cuenta, `429` después; las filas retiradas o revocadas se borran a los 30 días con sus revisiones (S-97). Solo nombres públicos; antes de cada envío la dirección resuelta se comprueba contra `PrivateNetwork` (S-05, S-77) |
| POST   | `/notifications/push/subscription/status` | Comprueba si el endpoint exacto pertenece al miembro, sin revelar el dueño de otro dispositivo |
| DELETE | `/notifications/push/subscription?endpoint=` | Revoca el endpoint del miembro; idempotente, `204` |
| GET    | `/search/quick?q=`                     | Resultados en vivo para el desplegable de la cabecera: cuatro hilos del índice y cuatro miembros, sin paginar |
| GET    | `/search?q=`                           | Hilos (por título, etiqueta, sinónimo o nombre del foro), mensajes (por su texto) y miembros (los mensajes, tal como los ve quien pregunta: `ignoredByViewer`, `myReaction`). Hilos y mensajes salen del índice propio (ADR 0025): **todas** las palabras deben aparecer, sin distinguir mayúsculas, acentos ni plural («emoción» encuentra «Emociones»); la última palabra vale como prefijo desde tres letras; una consulta solo de palabras vacías («para la») no devuelve nada; menos de dos caracteres, más de **200** o más de **12** palabras es 400 (S-24; `quick` responde vacío en esos casos) |
| GET    | `/search?q=&category=&since=&in=&order=` | La misma búsqueda con filtros: `category` (slug del foro; 404 si no existe), `since` (`day`, `week`, `month`, `year`), `in` (`all`, `titles`: solo títulos, sin mensajes ni miembros), `order` (`relevance` por defecto: mejor coincidencia y, a igualdad, actividad reciente; `newest`, `oldest`, `replies`). Un valor desconocido es 400; con foro elegido no hay sección de miembros |
| GET    | `/search?author=`                      | Todo el contenido de un miembro   |
| GET    | `/search?q=&author=`                   | La clave solo en el contenido de ese miembro |
| GET    | `/whats-new`                           | Últimos mensajes de todo el foro; cada ítem lleva `openingPost` (abrió el hilo / respondió) y el mensaje tal como lo ve quien pregunta |
| GET    | `/watched`                             | Hilos vigilados, actividad más reciente primero; `?page&size` (15 por defecto). Cada fila: `{thread (ThreadListItem, con lastPostAuthorUsername y lastPostKey), hasNewActivity, watchingSince}` |
| GET    | `/bookmarks`                           | Marcadores sobre hilos visibles, más reciente primero; `?page&size` (15 por defecto). Cada fila: `{savedAt, thread (ThreadListItem)}` |

### Resumen semanal por correo — `/digest` (ADR 0024)

Opt-in con doble confirmación: pedirlo en Ajustes envía un enlace al correo de la cuenta y solo ese
enlace activa el envío. Texto plano, solo contenido público (hilos vigilados con actividad, hilos
nuevos en etiquetas vigiladas, lo más comentado), nunca mensajes privados ni señales de apoyo; si no
hay novedades no se envía nada. Sin relé SMTP (`SERENITY_MAIL_HOST` vacío) `available` es `false` y la
interfaz no ofrece la opción.

| Método | Ruta                   | Descripción |
| ------ | ---------------------- | ----------- |
| GET    | `/digest`              | `{available, status: off\|pending\|active, email (enmascarado, `n***@dominio`), lastSentAt}` del miembro |
| POST   | `/digest`              | Pide el resumen: crea la suscripción pendiente y envía el enlace de confirmación (caduca a las 48 h); `202` con el estado. 3 peticiones por hora (`429`); `409` sin correo configurado; `503` si el relé rechaza el envío (no queda nada pendiente) |
| DELETE | `/digest`              | Baja desde Ajustes; idempotente, `204` |
| POST   | `/digest/confirm`      | `{token}` del enlace del correo; **sin sesión**. Activa la suscripción; `400` si el enlace no es válido, caducó o la petición ya no existe |
| POST   | `/digest/unsubscribe`  | `{token}` del enlace que lleva cada resumen (también en la cabecera `List-Unsubscribe`); **sin sesión**, idempotente, `204` |
| POST   | `/admin/digest/run`    | Ejecuta ahora el envío semanal (permiso `admin.site`): `{candidates, sent, skipped, failed}`. Respeta el mismo hueco de seis días que la tarea programada (`serenity.mail.digest.cron`, lunes 9:00 por defecto) |

Los tokens son HMAC-SHA256 (`propósito|usuario|caducidad`) con una clave derivada del secreto JWT: no se
guardan en base de datos, un token de confirmación no sirve para la baja ni al revés, y caducan solos
(confirmación 48 h, baja 180 días).

## Índice de búsqueda — `/admin/search` (ADMIN)

El índice propio (ADR 0025) sigue solo cada escritura; esta ruta es la red de seguridad del operador
(tras restaurar una copia, o si una búsqueda no encuentra lo que debería). También lo reconstruye el
arranque cuando el índice no existe o lo construyó otra versión del analizador.

| Método | Ruta                     | Descripción |
| ------ | ------------------------ | ----------- |
| POST   | `/admin/search/reindex`  | (permiso `admin.site`) Reconstruye el índice entero por lotes de 200 documentos, cada lote en su transacción (el foro sigue respondiendo): `{threads, posts, analyzerVersion, durationMillis, rebuiltAt}`. `409` si ya hay una reconstrucción en marcha. Deja `search_reindexed` en la pista de auditoría |

## Diario de ánimo — `/mood` (solo el propio miembro)

| Método | Ruta                  | Descripción                                        |
| ------ | --------------------- | -------------------------------------------------- |
| GET    | `/mood/me`            | Resumen del diario de quien pregunta: hoy, rachas y últimos días. Nadie más lo ve; sale en la exportación de datos propios |
| PUT    | `/mood/today`         | Crea o sustituye el registro de hoy `{mood 1..5, note? ≤500}`; devuelve el mismo resumen. Ni el ánimo ni la nota se guardan en `mood_entries_aud` (S-98): la revisión solo sabe quién y cuándo |
| DELETE | `/mood/today`         | Borra el registro de hoy, si lo hay; idempotente, devuelve el resumen (S-99) |
| DELETE | `/mood`               | Borra el diario entero con su historial de revisiones; `204`. No deja rastro en la auditoría: que alguien vació su diario es, en sí, un dato sensible (S-99) |

## Trofeos y estadísticas

| Método | Ruta                  | Descripción                                        |
| ------ | --------------------- | -------------------------------------------------- |
| GET    | `/trophies`           | Catálogo de trofeos (código, título, puntos, métrica y umbral) |
| GET    | `/trophies/titles`    | Escalera de títulos de miembro en orden ascendente `{title, requiredPoints, slug}`; `slug` es el valor que acepta `GET /members?rank=` |
| GET    | `/stats`              | Estadísticas del sitio (miembros, hilos, mensajes, último miembro); ni el total ni «último miembro» cuentan cuentas eliminadas ni altas pendientes de confirmar |

## Prefijos, etiquetas y presencia (lectura pública)

| Método | Ruta                                    | Descripción                         |
| ------ | --------------------------------------- | ----------------------------------- |
| GET    | `/prefixes`                             | Prefijos por foro (para filtros)    |
| GET    | `/tags`, `/tags/search?q=`, `/tags/{slug}`, `/tags/{slug}/threads` | Etiquetas; ficha y listado resuelven sinónimos y responden 404 a un slug desconocido |
| PUT    | `/tags/{slug}`                          | Renombrar/describir (STAFF; también acepta un sinónimo) |
| GET    | `/admin/tags?q=`                        | Catálogo canónico con sinónimos (STAFF) |
| POST   | `/admin/tags/{slug}/aliases`             | Añadir `{alias}` idempotentemente (STAFF) |
| DELETE | `/admin/tags/{slug}/aliases/{aliasSlug}` | Retirar un sinónimo (STAFF) |
| POST   | `/admin/tags/{slug}/merge`               | Fusionar con `{target}`; mueve enlaces/vigilancias, elimina duplicados y conserva el origen como sinónimo (STAFF) |
| GET    | `/tags/watched`                         | Etiquetas que vigila el miembro: `[{slug, title, useCount, since}]` (401 sin sesión) |
| GET    | `/tags/{slug}/watch`                    | `{watching, watchers}`: si el miembro actual la vigila (falso sin sesión) y cuántos la vigilan; 404 si la etiqueta no existe |
| POST   | `/tags/{slug}/watch`                    | Vigilar la etiqueta (idempotente): cada hilo nuevo que la lleve avisa con una notificación `TAG_THREAD`; los hilos retenidos en cuarentena avisan al aprobarse. **Máximo 100 etiquetas vigiladas por miembro** (400 con el motivo; S-107) |
| DELETE | `/tags/{slug}/watch`                    | Dejar de vigilarla (idempotente)    |
| GET    | `/presence/online?limit=`               | Conectados en los últimos 15 min: `{members:[{card,staff}], total, staff}`, equipo primero y luego por nombre; `limit` se acota a 1–100 (`total` cuenta a todos, listados o no). Respeta «mostrar mi presencia» |
| POST   | `/presence/ping` `{section}`            | Latido autenticado: marca la sección que está viendo el miembro (aparece en su perfil como «viendo …»). `section` es texto llano (letras, cifras, espacios y puntuación ligera, máx. 80) y pasa por el filtro de palabras; si no, `400` y la sección anterior se conserva |

## Moderación y administración

| Método | Ruta                                            | Descripción                        |
| ------ | ----------------------------------------------- | ---------------------------------- |
| POST   | `/reports`                                      | Denunciar un mensaje (`postId`) o una publicación de muro (`profilePostId`), exactamente uno; `category` ∈ `RULE_BREAK` (defecto), `SPAM`, `CONCERN` («me preocupa esta persona»: además de la denuncia abre una señal de apoyo `MEMBER_REPORT` de gravedad alta); 201 con la denuncia ya resuelta a su contenido (`contextType` HILO/MURO, título o dueño, `content` con autor y extracto); 409 si ya hay una abierta del mismo denunciante; solo contenido que quien denuncia puede ver: un mensaje retenido o de un hilo retirado responde el mismo `404` que la página (S-32) |
| GET    | `/reports`                                      | Cola del staff; `?status=OPEN|RESOLVED|DISMISSED&page&size`. `contextType: ELIMINADO` cuando el contenido ya no existe |
| POST   | `/reports/{id}/resolve`, `/dismiss`             | Resolver/descartar                 |
| POST   | `/reports/bulk` `{ids, action, note}`           | Cierre por lotes (`action` = `RESOLVE`/`DISMISS`, hasta 50 ids; las revisadas o inexistentes se omiten y el resultado devuelve `requested`/`processed`/`skipped`) |
| GET    | `/moderation/users/{u}/context`                 | Ficha del miembro para el staff: puntos y avisos, notas, denuncias sobre su contenido y presentadas, sanciones, silencios y aislamientos (permiso de auditoría) |
| GET    | `/admin/word-filters`                           | Reglas de automoderación con su contador de aciertos (solo administración) |
| POST   | `/admin/word-filters` `{pattern, action}`       | Crear regla (`action` = `QUARANTINE`/`BLOCK`); el patrón se guarda en minúsculas y sin acentos, y no se admite dos veces |
| PUT    | `/admin/word-filters/{id}/enabled` `{enabled}`  | Pausar o reactivar una regla conservando su historial |
| DELETE | `/admin/word-filters/{id}`                      | Eliminar una regla |
| GET    | `/moderation/safety`                            | Cola de señales de apoyo (permiso propio `moderation.safety`, S-34; igual que resumen, historial y revisión): `?status=open|reviewed&page&size`; abiertas primero, luego las urgentes, luego las más recientes. Cada señal trae `member`, `source` (`LEXICON`/`MEMBER_REPORT`), `severity` (`HIGH`/`MEDIUM`), `contentType` (`POST`/`PROFILE_POST`/`PROFILE_COMMENT`), claves para enlazar, `excerpt` leído en vivo (`contentDeleted` cuando ya no existe), `matchedTerms`, denunciante y nota, `assessedBy` (`lexicon`, `local-rules` o nulo) con `assessmentNote` cuando el clasificador local atenuó la señal, y la revisión |
| GET    | `/moderation/safety/overview`                   | `{open, openHigh, reviewed}` para el distintivo de la pestaña |
| GET    | `/moderation/safety/members/{u}`                | Las 20 señales más recientes sobre un miembro |
| POST   | `/moderation/safety/{key}/review` `{outcome, note?}` | Una persona cierra la señal: `outcome` ∈ `SUPPORT_OFFERED`, `ESCALATED`, `NO_ACTION`, `FALSE_POSITIVE`; 400 si ya estaba revisada. La fila se bloquea hasta completar la transacción: dos revisiones simultáneas no pueden cerrar la misma señal. Deja `SAFETY_REVIEWED` en el registro de moderación y `safety_signal_reviewed` en el de seguridad |
| GET    | `/admin/safety-terms`                           | Léxico de apoyo (permiso de automoderación): `{id, pattern, severity, enabled, createdAt, signals, falsePositives}` — las dos últimas cuentan las señales conservadas (ventana de retención) que nombraron la expresión y cuántas cerró una persona como `FALSE_POSITIVE` |
| POST   | `/admin/safety-terms` `{pattern, severity}`     | Añadir expresión; se guarda normalizada (minúsculas, sin acentos); 409 si existe; una retirada antes revive con la gravedad nueva |
| PUT    | `/admin/safety-terms/{id}/enabled` `{enabled}`  | Pausar o reactivar una expresión |
| DELETE | `/admin/safety-terms/{id}`                      | Retirar una expresión (borrado lógico) |
| POST   | `/moderation/users/{u}/warn`                    | Aviso formal                       |
| GET    | `/moderation/users/{u}/warnings`, `/history`    | Historial del miembro              |
| GET    | `/moderation/warnings`                          | Los 200 avisos más recientes, para la pestaña de la consola (permiso de avisos; S-109) |
| GET    | `/moderation/users/{u}/notes`                   | Notas privadas del equipo sobre un miembro (permiso de avisos); el miembro nunca las ve ni salen en su exportación |
| POST   | `/moderation/users/{u}/notes` `{body}`          | Añadir una nota; se audita |
| DELETE | `/moderation/notes/{id}`                        | Retirar una nota: solo quien la escribió o ADMIN |
| POST   | `/moderation/users/{u}/ban`, `/unban`           | Baneo temporal o permanente; las transiciones de la cuenta se coordinan mediante un bloqueo del miembro, también frente al barrido de expiración. |
| GET    | `/moderation/bans?filter&page&size`              | Sanciones paginadas (por defecto `filter=active`, `page=0`, `size=15`); `active` incluye solo las no levantadas cuya caducidad aún no ha llegado, también antes de la tarea de expiración. `history` conserva todas; la lectura no modifica sanciones. |
| POST   | `/moderation/bans/{id}/lift`                    | Levantar una sanción aún activa; 400 si ya fue levantada o expiró. Si otra sigue activa, la cuenta permanece suspendida y el aviso lo explica. |
| POST   | `/moderation/users/{u}/mute`, `/unmute`         | Silenciar                          |
| POST   | `/moderation/users/{u}/isolate`, `DELETE …/isolate/{target}` | Aislamiento de miembros |
| GET    | `/moderation/isolations`                        | Los 200 pares de aislamiento más recientes, para la pestaña de la consola (S-109) |
| GET    | `/moderation/users/{u}/isolation`               | Aislamientos de un miembro (permiso de aislamiento) |
| PUT    | `/moderation/users/{u}/role`                    | Cambiar rol (ADMIN); **reautenticación** si el token tiene más de 10 min (ADR 0044) |
| GET    | `/me/sanction`                                  | Sanción activa del espectador con `banId` (nulo si no hay sanción). Si la más reciente ha caducado, registra su expiración y devuelve otra activa si existe. `issuedByUsername` y `appeal.assignedToUsername` llegan **nulos**: la sanción y su revisión las firma el equipo, no una persona (S-36, S-91) |
| POST   | `/appeals` `{message, banId?}`                  | El miembro recurre la sanción que ha visto: si aporta `banId` y ya no es la activa, devuelve 409 sin crear la apelación. El identificador es opcional para clientes anteriores. Su copia sale sin `assignedToUsername` (S-91). |
| GET    | `/moderation/appeals`                           | El equipo lista las apelaciones con el nombre de quien las lleva. |
| POST   | `/moderation/appeals/{id}/assign`               | Asignar el recurso a un miembro del equipo (por defecto, quien actúa); asignación y resolución bloquean la apelación antes de comprobar su estado. |
| POST   | `/moderation/appeals/{id}/resolve`              | Resolverlo; aceptarlo levanta solo la sanción recurrida si sigue activa. Si ya terminó, se registra igualmente la resolución sin alterar otra sanción; la notificación distingue ambos casos. |
| GET    | `/moderation/related/{username}`                | Cuentas posiblemente relacionadas (**solo administración**: nace de las direcciones de acceso; nunca muestra IP cruda; `related_accounts_checked` en el rastro con la administradora como actor y la cuenta consultada en el detalle, S-92) |
| GET    | `/moderation/log`                               | Registro (`?action=`, `?moderator=`); `targetType` ∈ `USUARIO`, `HILO`, `MENSAJE`, `MURO`, `DENUNCIA`, `APELACION`, `FORO`, `CATEGORIA`, `ENCUESTA`, `AUTOMODERACIÓN`, `SEÑAL`, `LÉXICO DE APOYO` |
| GET    | `/moderation/overview`                          | Contadores del panel: denuncias, sanciones, apelaciones, aislamientos, avisos, `quarantined` y `pending` (todo lo que espera veredicto) |
| GET    | `/moderation/pending-count`                     | `{count, reports, appeals, quarantined}`: el `pending` del panel y su desglose por cola, para el distintivo del enlace «Moderación» y la barra del equipo (ADR 0038); la SPA lo sondea con los contadores de la campana |
| GET    | `/moderation/quarantine`                        | Cola de cuarentena, los 200 retenidos más antiguos (`postKey`, `threadKey`, `sensitiveContent`); el contador de `overview` sigue siendo el total (S-109) |
| POST   | `/moderation/quarantine/{postId}/approve`       | Veredicto: publicar (contadores, trofeos y avisos que el mensaje no recibió al llegar) |
| POST   | `/moderation/quarantine/{postId}/reject`        | Veredicto: retirar; si era la apertura, el hilo entero; el autor recibe aviso |
| GET/PUT| `/admin/permissions`, `/admin/users/{u}/permissions` | Permisos finos (permiso `admin.permissions`; el `PUT` exige **reautenticación**, ADR 0044; «Delegar permisos a otros miembros»: quien lo tiene puede concederse el resto, por eso no abre nada más, S-39); el catálogo (11 claves: 7 `moderation.*` del equipo por defecto, `admin.automod`, `admin.site`, `admin.audit`, `admin.permissions`, estas cuatro solo de ADMIN salvo concesión) llega con `label` en el idioma de `Accept-Language` |

En una sanción, `remainingSeconds` es `-1` para una duración permanente (también en el
historial), `0` para una temporal terminada y, mientras quede tiempo, se redondea hacia arriba
el último segundo parcial. El barrido registra una expiración automática con `liftedAt`,
`liftedByUsername: null` y `liftNote: "Sanción expirada"`; esto permite distinguirla de un
levantamiento manual sin perder la fecha original de `expiresAt`.

## Configuración del foro y administración de cuentas

| Método | Ruta                        | Descripción                                                     |
| ------ | --------------------------- | --------------------------------------------------------------- |
| GET    | `/site`                     | Configuración pública: `{siteName, tagline, registrationOpen, rulesText, accessMode, minimumAge, passwordResetAvailable, contactEmail}` (`minimumAge` = 16, ADR 0019: el formulario de alta muestra el mismo número que la API exige; `contactEmail` es la dirección del equipo para quien no puede entrar, `null` si no se configuró, ADR 0037) |
| PUT    | `/admin/site`               | Actualiza la configuración (permiso `admin.site`; **reautenticación**, ADR 0044); cambiar `accessMode` se audita. `siteName`, `registrationOpen` y `accessMode` (exactamente `PUBLIC` o `PRIVATE`; otro valor → 400, S-102) obligatorios; `tagline`, `rulesText` y `contactEmail` (correo válido, ≤120) con regla de parche: omitidos conservan su valor, «» los vacía (S-49) |
| DELETE | `/admin/users/{username}`   | Elimina una cuenta (ADMIN): sin login, perfil 404, nombre reservado; las cuentas del equipo devuelven 400. **Reautenticación** (ADR 0044) |
| DELETE | `/admin/users/{username}/second-factor` | Restablece la verificación en dos pasos de un miembro que perdió la app (ADMIN, nunca sobre una misma; ADR 0037; **reautenticación**, ADR 0044): `204`, secreto borrado, todas sus sesiones fuera, notificación `SECURITY` + correo si hay remitente, auditoría `totp_reset` y `RESET_SECOND_FACTOR` en su historial; `400` si no la tenía activa |
| PUT    | `/admin/users/{username}/email` | `{email, reason?}`. Envía a un miembro que perdió el buzón el enlace de cambio de correo (ADMIN, nunca sobre una misma; ADR 0046; **reautenticación**, ADR 0044): `202`, enlace de 24 h a la dirección nueva, aviso al buzón actual, notificación `SECURITY`, `CHANGE_EMAIL` en su historial con el motivo y auditoría `email_change_requested`; **la cuenta no cambia hasta que el enlace se abra** (`POST /auth/change-email/confirm`). `400` sin correo saliente o misma dirección; `409` dirección de otra cuenta; `429` más de 3 enlaces por cuenta y hora |
| GET    | `/admin/users/second-factor` | Cobertura del segundo paso del equipo (permiso `admin.audit`, B-83): toda cuenta ADMIN o STAFF viva más los miembros con algún permiso delegado, como `[{username, role, permissions[], totpEnabled, passkeyCount, lastSeenAt, phishingResistant}]`, las más expuestas primero (sin segundo paso → solo código → código y llave → solo llave) y después por nombre; `403` para el equipo sin ese permiso |
| POST   | `/admin/invites`            | Crea un código de invitación de un solo uso (permiso `admin.site`; **reautenticación**, S-103). El código se quema bajo bloqueo de fila al registrarse: dos altas simultáneas con el mismo código, una entra y la otra recibe 409 (S-101) |
| GET    | `/admin/invites`            | Lista todas las invitaciones, lo más nuevo primero (permiso `admin.site`) |
| DELETE | `/admin/invites/{code}`     | Retira un código sin usar (permiso `admin.site`)                |
| GET    | `/admin/audit`              | Registro de seguridad paginado, lo más nuevo primero (permiso `admin.audit`); `?actor=` y `?action=` filtran por coincidencia exacta (vacío = sin filtro) |
| GET    | `/admin/audit/actions`      | Códigos de evento presentes en el registro con su recuento, de más a menos frecuente (permiso `admin.audit`); alimenta el filtro de la consola |
| GET    | `/admin/audit/export?actor=&action=&since=&until=&limit=` | (permiso `admin.audit`; **reautenticación**, ADR 0044) Descarga el registro filtrado como NDJSON (`application/x-ndjson`, un objeto por línea con los campos de `/admin/audit`), `limit` (1000 por defecto) acotado a 20 000 (ADMIN) |

Modo de acceso: `accessMode: PUBLIC` (lectura abierta) o `PRIVATE` — en privado toda la API
exige sesión salvo el arranque (login, registro, `/site`, `/health`, `/health/ready`), el registro exige un
código de invitación vivo y un visitante solo ve la pantalla de entrada.

Reglas de autoridad: los miembros del equipo (STAFF/ADMIN) no pueden ser ignorados
(`PUT /members/{u}/ignore` → 400) ni denunciados (`POST /reports` sobre sus mensajes → 400), y el
equipo no puede ignorar a nadie. El perfil expone `viewerCanIgnore` y `viewerCanReport` para que
la interfaz refleje siempre la decisión del servidor.

## Observabilidad técnica y contrato

No hay rutas `/api/system/**`: desde 2.22.0 las incidencias y métricas técnicas se emiten al
servicio `technical-audit-rs` (ver `docs/TECHNICAL-AUDIT.md` y `ARCHITECTURE.md`). El diario de
seguridad y moderación de la propia aplicación vive en `/admin/audit` y `/moderation/log`.
Desde 2.91.0 el proceso también se deja **leer por tracción** (ADR 0015):

| Método | Ruta            | Descripción |
| ------ | --------------- | ----------- |
| GET    | `/metrics`      | Exposición **Prometheus** (texto 0.0.4, `Cache-Control: no-store`). Puerta de **operador**: `Authorization: Bearer <SERENITY_METRICS_TOKEN>` comparado en tiempo constante; sin token configurado la ruta responde **404**, con token ausente o incorrecto **403** (un JWT de ADMIN también recibe 403: administrar el foro no es operar el proceso). Familias: `serenity_http_requests_total`, `serenity_http_request_errors_total{class="4xx|5xx"}`, `serenity_http_request_duration_seconds_{sum,count}`, `serenity_http_request_duration_seconds_max`, `serenity_jvm_memory_heap_{used,max}_bytes`, `serenity_jvm_threads_live`, `serenity_process_{uptime,start_time}_seconds`, `serenity_ai_{calls,failures,fallbacks}_total{provider}`, `serenity_ai_circuit_open{provider}`, `serenity_rate_limited_total{scope}` (rechazos de los límites de ritmo por ámbito: `login`, `register`, `username-ajax`, `thread`, `post`, `wall`, `message`, `report`, `export`; cada ámbito aparece tras su primer rechazo), `serenity_audit_incidents_{pending,delivered_total,dropped_total}` (solo con el servicio de auditoría configurado), y desde 2.129.0 (B-59) `serenity_db_pool_connections{state="active|idle|pending"}` + `serenity_db_pool_connections_max` (el pool HikariCP por su MXBean; `pending` son hilos esperando conexión), `serenity_search_index_queries_total`, `serenity_search_index_query_duration_seconds_{sum,count}`, `serenity_search_index_query_duration_seconds_max` (consultas al índice propio: una búsqueda completa son dos, hilos y mensajes), `serenity_search_index_rebuilds_total`, `serenity_search_index_rebuild_running`, `serenity_search_index_rebuilt_documents{kind="threads|posts"}` y `serenity_search_index_last_rebuild_duration_seconds` (las dos últimas solo tras una reconstrucción en este proceso), `serenity_mail_{sent,failures}_total` (correos aceptados o rechazados por el relé SMTP), desde 2.152.0 `serenity_csp_reports_total{directive}` (informes de violación de la CSP recibidos en `/csp-report`; la etiqueta solo toma directivas declaradas en la política, cualquier otra cuenta como `other`, para que un cuerpo hostil no pueda crear series) y `serenity_build_info{version}`. Contadores de vida del proceso, sin consulta a base de datos (el pool se lee de su MXBean, no del motor) |
| GET    | `/openapi.json` | **OpenAPI 3.0.3** generado en el arranque de la primera petición a partir de los controladores mapeados (público, `Cache-Control: max-age=300`). Rutas, parámetros (`path`/`query`/`header`, obligatoriedad y valor por defecto), cuerpos (`application/json` con esquema del `record`, `multipart/form-data` para el avatar), código de éxito (`@ResponseStatus`), tipo de respuesta (`produces` o inferido: SSE, binario, texto) y esquemas con las restricciones de Bean Validation (`required`, `minLength`/`maxLength`, `minimum`/`maximum`, `pattern`). Las rutas públicas llevan `security: []`; el resto hereda `bearerAuth`. Los errores se declaran como `default` → `application/problem+json` (`ProblemDetail`). Este documento sigue siendo la fuente de intención y ejemplos; el JSON es la fuente de forma |
| POST   | `/csp-report`   | Informe de **violación de la Content-Security-Policy** de la SPA (B-81): nginx apunta aquí el `report-uri` de la política, así que un XSS detenido por la CSP o por Trusted Types (S-04, S-50) deja rastro en el servidor. Público (quien lo sufre puede no tener sesión), acepta `application/csp-report` (objeto `csp-report`), `application/reports+json` (lote de la Reporting API, máximo 5) y `application/json`. Responde **204** siempre que quepa (también si no es un informe: el navegador no reintenta), **413** por encima de 2 KiB y **429** a partir de 30 informes por dirección y hora. No guarda nada: cada violación es una línea WARN y una señal técnica (`source=csp`) con directiva, URL bloqueada, documento, fichero y línea, **sin cadena de consulta ni fragmento** (los enlaces de correo llevan ahí su token) y con el agente de usuario recortado |

Reglas de alerta de ejemplo (PromQL) sobre esas familias, para quien raspe cada 15 s:

```yaml
groups:
  - name: serenity
    rules:
      - alert: SerenityDown
        expr: up{job="serenity"} == 0
        for: 2m
      - alert: SerenityServerErrors
        # Más de un 2 % de 5xx durante diez minutos.
        expr: rate(serenity_http_request_errors_total{class="5xx"}[10m])
              / rate(serenity_http_requests_total[10m]) > 0.02
        for: 10m
      - alert: SerenityLoginBruteForce
        # Rechazos del límite de login: fuerza bruta o credenciales filtradas.
        expr: increase(serenity_rate_limited_total{scope="login"}[15m]) > 50
      - alert: SerenityCspViolations
        # Informes del navegador: un intento de inyección que la CSP o Trusted Types pararon,
        # o un despliegue que rompió la política. Cualquier incremento merece una mirada.
        expr: increase(serenity_csp_reports_total[15m]) > 5
      - alert: SerenityAiCircuitOpen
        expr: serenity_ai_circuit_open == 1
        for: 5m
      - alert: SerenityAuditQueueStuck
        expr: serenity_audit_incidents_pending > 500 or increase(serenity_audit_incidents_dropped_total[15m]) > 0
      - alert: SerenityDbPoolSaturated
        # Hilos esperando conexión durante cinco minutos: la base de datos no da abasto
        # (o una consulta la bloquea) antes de que aparezcan los 5xx.
        expr: serenity_db_pool_connections{state="pending"} > 0
        for: 5m
      - alert: SerenityMailFailing
        # Más de la mitad de los correos de la última hora rechazados por el relé.
        expr: increase(serenity_mail_failures_total[1h])
              / (increase(serenity_mail_sent_total[1h]) + increase(serenity_mail_failures_total[1h])) > 0.5
      - alert: SerenitySearchSlow
        # Media de las consultas al índice por encima de medio segundo.
        expr: rate(serenity_search_index_query_duration_seconds_sum[10m])
              / rate(serenity_search_index_query_duration_seconds_count[10m]) > 0.5
        for: 10m
```

## Auditoría de registros (ADMIN)

Las cuatro rutas son de lectura y exigen el rol ADMIN: el equipo conserva la cola de
moderación y la restauración de hilos, pero no ve la pista de quién borró qué (ADR 0006).
Leen con SQL nativo las filas que la aplicación ya no carga, y no hay escritura en ellas:
ni restaurar ni purgar.

| Método | Ruta | Descripción |
| ------ | ---- | ----------- |
| GET    | `/admin/records/entities` | Qué se puede inspeccionar: `{entity, title}` por tabla |
| GET    | `/admin/records/deleted?entity=&actor=&since=&page=&size=` | Filas borradas, la más reciente primero, filtrables por quién borró y desde cuándo |
| GET    | `/admin/records/changes?entity=&since=&limit=` | Filas modificadas en una ventana, vivas o borradas, y quién las tocó |
| GET    | `/admin/records/{entity}/{id}` | La ficha de una fila: creación, última modificación y borrado, exista o no |
| GET    | `/admin/records/{entity}/{id}/history?limit=` | Todas las versiones de esa fila con su autor y su instante, la más reciente primero |

`entity` es el nombre de la tabla y solo se aceptan los que devuelve `/entities`
(mensajes, hilos, publicaciones y comentarios de muro, mensajes privados,
notificaciones, filtros de palabras, notas del equipo y cuentas); cualquier otro da 404
antes de tocar la base de datos, que es lo que impide que un parámetro acabe dentro del
SQL. `actor` es un nombre de miembro, y uno que no existe devuelve una lista vacía en vez
de un error. `since` es ISO-8601 (`2026-09-01T00:00:00Z`). Las filas borradas antes de
que existiera la pista conservan `deletedAt` nulo —la migración no inventa fechas—, así
que aparecen sin filtrar y quedan fuera de cualquier ventana.

Cada fila lleva un `label`: un resumen corto que deja fuera las columnas sensibles por
construcción —ni direcciones, ni credenciales, ni segundo factor, ni el cuerpo de un
mensaje privado, ni el texto de una notificación—. Los tres actores (`createdBy`,
`updatedBy`, `deletedBy`) son nombres de miembro resueltos en una sola consulta por
página; `null` significa «el sistema»: la semilla de demostración, una tarea de
mantenimiento o un backfill.

Las siete columnas recuerdan la última mano; `/history` devuelve todas. Cada revisión
lleva `{rev, type, at, memberId, username}`, con `type` en `CREADO`, `MODIFICADO` o
`BORRADO` y `username` tal y como era entonces —una revisión es un dato histórico, no
una referencia viva a la tabla de miembros—. Borrar contenido es una modificación de
la fila, así que su revisión dice `MODIFICADO` y lo que la distingue es el estado de
borrado guardado en esa versión. Las revisiones solo existen desde `V28`: el
contenido anterior a esa migración no tiene historia, y no se inventa.

## Salud y sindicación

| Método | Ruta                   | Descripción                                                     |
| ------ | ---------------------- | --------------------------------------------------------------- |
| GET    | `/health`              | Liveness y versión ejecutada (`{"status":"UP","version":"…"}`); no consulta la base de datos |
| GET    | `/health/ready`        | Readiness (`200 {"status":"READY",…}` o `503 {"status":"DOWN",…}`); comprueba una conexión sin revelar detalles del driver |
| GET    | `/feed/rss.xml`        | **RSS 2.0** (público, `application/rss+xml`): 20 últimos hilos por actividad; `title/link/guid/pubDate (RFC 822 GMT)/description` con extracto de 280 caracteres del primer mensaje. El host público se configura con `serenity.public-base-url`. Título, descripción del canal, `<language>` y «Abierto por {0} en «{1}».» siguen `Accept-Language` (es/en), con `Vary: Accept-Language`; títulos y extractos se citan como se escribieron. Un primer mensaje en cuarentena no se cita, y uno marcado por su autor como contenido sensible conserva el aviso en lugar del extracto (S-113) |
