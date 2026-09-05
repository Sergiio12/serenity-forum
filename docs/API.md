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
| GET    | `/{username}`              | `MemberProfile` (+ actividad reciente). |
| PUT    | `/me` 🔒✍️                  | `{bio}` → `SelfUser`.                   |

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

