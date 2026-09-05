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

## Trofeos, búsqueda y estadísticas

| Método | Ruta            | Respuesta                                    |
| ------ | --------------- | -------------------------------------------- |
| GET    | `/trophies`     | `Trophy[]` catálogo (público).               |
| GET    | `/search?q=...` | `SearchResults {threads, posts, members}`.   |
| GET    | `/stats`        | `{members, threads, posts, online?}`.        |

Leyenda: 🔒 requiere token · 🔒🔒 requiere STAFF/ADMIN · ✍️ autor o staff.
