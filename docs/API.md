# API REST — Serenity Forum

Base URL: `/api`. Autenticación: cabecera `Authorization: Bearer <jwt>`
(todos los endpoints salvo los marcados como públicos funcionan igual con o
sin token; el token desbloquea acciones de escritura y datos privados).

Errores: `application/problem+json` (ProblemDetail) con lista `errors` cuando
la validación falla.

## Autenticación (`/auth`)

| Método | Ruta       | Cuerpo                                  | Respuesta          |
| ------ | ---------- | --------------------------------------- | ------------------ |
| POST   | `/register`| `{username, email, password}`           | `200` `{token, user}` |
| POST   | `/login`   | `{identifier, password}` (nombre o email)| `200` `{token, user}` |
| GET    | `/me`      | —                                       | `200` `SelfUser`   |

## Categorías y foros (`/categories`)

| Método | Ruta                        | Respuesta                              |
| ------ | --------------------------- | -------------------------------------- |
| GET    | `/`                         | `CategoryGroup[]` (con foros y últimos mensajes) |
| GET    | `/{slug}`                   | `CategoryGroup` (slug de categoría o foro) |
| GET    | `/{slug}/threads?page&size` | `Page<ThreadListItem>`                 |
| POST   | `/{slug}/threads` 🔒        | `201` `ThreadDetail`                   |

## Hilos y mensajes (`/threads`, `/posts`)

| Método | Ruta                       | Notas                                        |
| ------ | -------------------------- | -------------------------------------------- |
| GET    | `/threads/{id}`            | `ThreadDetail` + primera página de mensajes. |
| POST   | `/threads/{id}/posts` 🔒   | `{content}` → respuesta.                     |
| POST   | `/threads/{id}/watch` 🔒   | alterna la vigilancia → `{watching}`.        |
| PATCH  | `/threads/{id}/moderate` 🔒🔒| `{pinned?, locked?}` (STAFF/ADMIN).        |
| PUT    | `/posts/{id}` 🔒✍️          | `{content}` (autor o staff).                 |
| DELETE | `/posts/{id}` 🔒✍️          | borra el mensaje.                            |
| POST   | `/posts/{id}/like` 🔒      | alterna «me gusta» → `{liked, likeCount}`.   |

## Feed y vigilados

| Método | Ruta           | Respuesta                                    |
| ------ | -------------- | -------------------------------------------- |
| GET    | `/whats-new`   | `FeedItem[]` (mensajes recientes).           |
| GET    | `/watched` 🔒  | `Page<WatchedThread>` con badge de novedades.|

## Miembros (`/members`)

| Método | Ruta                       | Respuesta                              |
| ------ | -------------------------- | -------------------------------------- |
| GET    | `/?sort=points\|posts\|likes\|newest&page&size` | `Page<MemberCard>` |
| GET    | `/{username}`              | `MemberProfile` (+ bio, location y actividad reciente). |
| PUT    | `/me` 🔒✍️                  | `{bio, location}` → `SelfUser`.         |

Las tarjetas `MemberCard` incluyen presencia: `online` (activo en los últimos
5 minutos), `lastSeenAt` (última conexión real, actualizada al navegar con la
sesión iniciada) y los chips `banned`/`mutedUntil`.

## Reacciones y mensajes (`/posts`)

Los mensajes admiten **6 reacciones estilo XenForo** (LIKE, LOVE, HAHA, WOW,
SAD, ANGRY) con puntuación ponderada (+1, +1, +1, +1, 0, −1). Una por miembro
y mensaje; reaccionar lo mismo de nuevo la retira. `PostDto` incluye
`authorSignature`, `reactionScore`, `myReaction` y el detalle por tipo.
Los miembros pueden mostrar una **firma** (≤300) bajo sus mensajes.

| Método | Ruta                    | Notas                                            |
| ------ | ----------------------- | ------------------------------------------------ |
| POST   | `/posts/{id}/react` 🔒   | `{type}` setea/cambia/quita → resumen actualizado. |
| PUT    | `/posts/{id}` 🔒✍️        | edición (autor o staff).                         |
| DELETE | `/posts/{id}` 🔒✍️        | borrado (autor o staff).                         |
| PUT    | `/members/me` 🔒✍️        | ahora acepta `signature`.                        |

## Marcadores (`/bookmarks`)

Cada miembro guarda hilos para volver a ellos. La lista es privada y el
detalle de hilo incluye `bookmarked` según el espectador.

| Método | Ruta                       | Notas                                       |
| ------ | -------------------------- | ------------------------------------------- |
| GET    | `/bookmarks` 🔒             | `Page<Bookmark {savedAt, thread}>` propio.  |
| POST   | `/threads/{id}/bookmark` 🔒 | alterna el guardado → `{bookmarked}`.       |

Ranking de trofeos: `GET /members/{u}/rank` → `{position, totalMembers,
points, title, nextTitle, pointsToNext}`.

## Muro de perfil (`/members/{u}/wall`)

Publicaciones cortas que los miembros dejan en el perfil de otros (estilo
XenForo): públicas para leer, con «me gusta» y borrado por autor o staff
(el borrado de staff queda auditado como `DELETE_PROFILE_POST`). Los
miembros silenciados no pueden escribir.

| Método | Ruta                        | Notas                                            |
| ------ | --------------------------- | ------------------------------------------------ |
| GET    | `/members/{u}/wall`         | `Page<ProfilePost>` público (`likedByMe` del espectador). |
| POST   | `/members/{u}/wall` 🔒       | `{body ≤ 1000}` publica en el muro (notifica al dueño). |
| POST   | `/profile-posts/{id}/like` 🔒 | alterna el «me gusta» → `{likeCount, likedByMe}`. |
| DELETE | `/profile-posts/{id}` 🔒     | solo autor o staff (staff audita).               |

## Conversaciones privadas (`/conversations`)

Mensajería directa entre miembros al estilo XenForo: solo los participantes
pueden leer una conversación (el staff no accede al contenido) y los miembros
silenciados no pueden escribir. Cada mensaje nuevo notifica al destinatario
(tipo `MESSAGE`; en la notificación `threadId` es el id de conversación).

| Método | Ruta                        | Notas                                                  |
| ------ | --------------------------- | ------------------------------------------------------ |
| GET    | `/conversations` 🔒          | bandeja de entrada paginada con `unread` y vista previa. |
| POST   | `/conversations` 🔒          | `{title, recipients[1..5], message}` inicia la conversación. |
| GET    | `/conversations/unread-count` 🔒 | `{count}` para el badge de la nav.                |
| GET    | `/conversations/{id}` 🔒      | historial completo (404 si no eres participante).     |
| POST   | `/conversations/{id}/messages` 🔒 | `{body}` responde (participante activo, no silenciado). |
| POST   | `/conversations/{id}/read` 🔒 | marca la conversación como leída.                     |
| POST   | `/conversations/{id}/leave` 🔒 | abandona: deja de recibir pero conserva la lectura.   |

## Encuestas (incluidas en `/threads/{id}`)

El `ThreadDetail` incluye `poll` (o `null`) con `{question, closed, options[{id,label,votes}],
myVotedOptionId, totalVotes, canVote}`.

| Método | Ruta                          | Notas                                            |
| ------ | ----------------------------- | ------------------------------------------------ |
| POST   | `/categories/{slug}/threads` 🔒 | cuerpo con `poll: {question, options[2..10]}` opcional. |
| POST   | `/threads/{id}/poll/vote` 🔒   | `{optionId}` emite o cambia el voto (mientras esté abierta). |
| POST   | `/threads/{id}/poll/close` 🔒  | cierra la encuesta (autor del hilo o staff).     |

## Notificaciones (`/notifications`)

| Método | Ruta                      | Respuesta                                        |
| ------ | ------------------------- | ------------------------------------------------ |
| GET    | `/notifications` 🔒        | `Page<AppNotification>` (recibidas, newest first).|
| GET    | `/notifications/unread-count` 🔒 | `{count}` para el badge de la campana.     |
| POST   | `/notifications/{id}/read` 🔒 | marca una notificación como leída.            |
| POST   | `/notifications/read-all` 🔒 | marca todas como leídas.                      |

Se generan automáticamente al: responder en un hilo vigilado (o propio),
recibir un «me gusta», aplicar/levantar una sanción, moderar un hilo propio
(renombrar, mover, eliminar), cerrar una denuncia propia y cambiar de rol.

## Trofeos, búsqueda y estadísticas

| Método | Ruta            | Respuesta                                    |
| ------ | --------------- | -------------------------------------------- |
| GET    | `/trophies`     | `Trophy[]` catálogo (público).               |
| GET    | `/search?q=...` | `SearchResults {threads, posts, members}`.   |
| GET    | `/stats`        | `{members, threads, posts, online?}`.        |

## Denuncias y moderación (`/reports`, `/moderation`)

| Método | Ruta                              | Notas                                             |
| ------ | --------------------------------- | ------------------------------------------------- |
| POST   | `/reports` 🔒                     | `{postId, reason}` denuncia un mensaje.           |
| GET    | `/reports?status=OPEN\|RESOLVED\|DISMISSED` 🔒🔒 | cola de revisión paginada.           |
| POST   | `/reports/{id}/resolve` 🔒🔒       | `{note?}` marca la denuncia como resuelta.        |
| POST   | `/reports/{id}/dismiss` 🔒🔒       | `{note?}` descarta la denuncia.                   |
| GET    | `/moderation/log` 🔒🔒             | registro de auditoría paginado.                   |
| GET    | `/moderation/users/{u}/history` 🔒🔒 | últimas actuaciones sobre un miembro (perfil).   |
| GET    | `/moderation/overview` 🔒🔒        | contadores del panel (denuncias, sanciones…).     |
| POST   | `/moderation/users/{u}/ban` 🔒🔒   | `{reason}` suspende la cuenta (bloquea login).    |
| POST   | `/moderation/users/{u}/unban` 🔒🔒 | levanta la suspensión.                            |
| POST   | `/moderation/users/{u}/mute` 🔒🔒  | `{hours, reason}` silencia la escritura.          |
| POST   | `/moderation/users/{u}/unmute` 🔒🔒| levanta el silencio.                              |
| PUT    | `/moderation/users/{u}/role` 🔒👑  | `{role}` cambia MEMBER/STAFF/ADMIN.               |

## Gestión de hilos y foros (staff/admin)

| Método | Ruta                        | Notas                                          |
| ------ | --------------------------- | ---------------------------------------------- |
| POST   | `/threads/{id}/rename` 🔒🔒  | `{title}` renombra el hilo.                    |
| POST   | `/threads/{id}/move` 🔒🔒    | `{categorySlug}` mueve el hilo de foro.        |
| DELETE | `/threads/{id}` 🔒🔒         | borrado suave (oculto, recuperable) `{reason}`.|
| POST   | `/threads/{id}/restore` 🔒🔒 | restaura un hilo eliminado.                     |
| POST   | `/api/categories` 🔒👑       | crea una categoría (slug automático).          |
| POST   | `/categories/{parent}/forums` 🔒👑 | crea un subforo.                         |
| PUT    | `/categories/{slug}` 🔒👑    | renombra/edita la descripción de un foro.      |
| GET    | `/members/online`           | miembros activos en los últimos 15 minutos.    |

Leyenda: 🔒 requiere token · 🔒🔒 requiere STAFF/ADMIN · 🔒👑 requiere ADMIN ·
✍️ autor o staff. Cada acción de staff queda registrada en el log de auditoría.

