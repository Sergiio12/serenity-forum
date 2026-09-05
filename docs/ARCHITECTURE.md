# Arquitectura de Serenity Forum

Foro de salud mental con la estructura y estética de un foro XenForo (estilo Hypixel).
Monorepo con dos aplicaciones independientes que se comunican por HTTP/JSON.

```
┌────────────┐   /api/** (JSON + JWT)   ┌─────────────────────┐
│  Angular 19 │ ───────────────────────► │  Spring Boot 3.5    │
│  (puerto    │   proxy dev → :8080      │  (puerto 8080)      │
│   4200)     │ ◄─────────────────────── │  Tomcat embebido    │
└────────────┘                           └────────┬────────────┘
                                                  │ JPA / Flyway
                                           ┌──────▼──────┐
                                           │  H2 (file)  │
                                           └─────────────┘
```

## Backend (`backend/`)

Java 21 · Spring Boot 3.5 · Spring Security (JWT, HS512) · Spring Data JPA ·
Flyway · H2. Paquetes por dominio:

| Paquete      | Responsabilidad                                                              |
| ------------ | ---------------------------------------------------------------------------- |
| `auth`       | Registro, login, emisión/validación de JWT, `UserDetailsService`.            |
| `user`       | Entidad `AppUser`, roles, títulos, perfiles públicos, lista de miembros.      |
| `forum`      | Categorías y foros (lectura), contadores estilo XenForo, último mensaje.      |
| `thread`     | Hilos (crear, fijar, cerrar, paginar), feed de «Novedades», vigilados.        |
| `post`       | Mensajes: responder, editar, borrar, «me gusta».                              |
| `watch`      | Suscripciones de usuario a hilos.                                             |
| `trophy`     | Catálogo de trofeos, concesión automática por hitos, escalera de títulos.     |
| `conversation` | Mensajes privados entre miembros: bandeja, historial, unread y abandono.    |
| `profilepost` | Muro de perfil: publicaciones cortas con «me gusta» y borrado moderado.     |
| `bookmark`   | Hilos guardados por cada miembro (lista privada) y ranking de trofeos.       |
| `poll`       | Encuestas de hilo: creación, voto único cambiable, cierre y resultados.       |
| `search`     | Búsqueda unificada de hilos, mensajes y miembros.                             |
| `stats`      | Métricas globales del sitio (miembros, hilos, mensajes).                      |
| `moderation` | Denuncias (cola de revisión), registro de auditoría y sanciones de miembros.  |
| `notification`| Campana de avisos: respuestas vigiladas, likes, sanciones y moderación.      |
| `common`     | DTO de error ProblemDetail, excepciones, utilidades compartidas, guard de escritura. |
| `config`     | Seguridad (filtros JWT, reglas de acceso), propiedades tipadas, semilla demo. |

### Decisiones clave

- **Esquema gestionado por Flyway** (`V1__init.sql`, `V2__moderation.sql`,
  `V3__notifications.sql`, `V4__polls.sql`, `V5__profiles_conversations.sql`, `V6__profile_posts.sql`, `V7__bookmarks.sql`, `V8__reactions_signatures.sql`): tablas `users`, `categories`,
  `forums`, `threads`, `posts`, `post_likes`, `thread_watches`, `trophies`,
  `user_trophies`, `reports`, `moderation_log`, `notifications`, `conversations`, `conversation_participants`, `conversation_messages`, `profile_posts`, `profile_post_likes`, `bookmarks`, `post_reactions`, `polls`,
  `poll_options`, `poll_votes` (un voto por miembro y encuesta, cambiable).
  Índices en claves de ordenación (último mensaje, fijados, estado de denuncia,
  destinatario).
- **JWT sin estado**: el token lleva `sub` (username) y `role`; el filtro
  `JwtAuthenticationFilter` reconstruye la autenticación en cada petición.
- **Contadores desnormalizados** (`reply_count`, `like_count`, `view_count`…) para
  reproducir el renderizado instantáneo de XenForo sin `COUNT(*)` por fila.
- **Trofeos evaluados al vuelo**: al publicar/valorar se comprueban los umbrales
  del catálogo y se otorgan los que falten (`points` acumulables → título).
- **Sanciones con jerarquía**: STAFF sanciona a MEMBER; solo ADMIN sanciona a
  STAFF/ADMIN o cambia roles. Baneo bloquea login y escritura; el silencio solo
  la escritura y expira solo (`muted_until`). Todo queda en `moderation_log`.
- **Borrado suave de hilos**: `deleted=true` los oculta de listados, feed,
  búsqueda y perfiles; el staff puede verlos y restaurarlos.
- **Semilla de datos demo** (`config/DemoDataSeeder`, activable con
  `serenity.seed-demo-data=true`): 5 categorías, 16 foros, hilos de ejemplo y
  miembros de prueba (contraseña `Serenidad2026`).

## Frontend (`frontend/`)

Angular 19 standalone · signals · `input()`/`output()` · bloques `@if`/`@for` ·
SCSS. Rutas perezosas (`loadComponent`) definidas en `app.routes.ts`.

| Ruta                  | Componente                | Función                                       |
| --------------------- | ------------------------- | --------------------------------------------- |
| `/`                   | `HomeComponent`           | Bloques de categorías estilo XenForo.         |
| `/c/:slug`            | `CategoryComponent`       | Lista de hilos del foro/categoría.            |
| `/c/:slug/nuevo`      | `NewThreadComponent`      | Editor de hilo nuevo (guard autenticación).   |
| `/t/:id`              | `ThreadComponent`         | Hilo con postbit, likes, moderación, reply.   |
| `/novedades`          | `WhatsNewComponent`       | Feed de mensajes recientes.                   |
| `/miembros`           | `MembersComponent`        | Directorio con ordenaciones.                  |
| `/miembros/:username` | `ProfileComponent`        | Perfil, bio editable, trofeos, actividad.     |
| `/trofeos`            | `TrophiesComponent`       | Escalera de títulos y catálogo de trofeos.    |
| `/busqueda`           | `SearchComponent`         | Búsqueda unificada con pestañas.              |
| `/vigilados`          | `WatchedComponent`        | Hilos vigilados con badge de nuevos.          |
| `/ayuda`              | `HelpComponent`           | Normas + líneas de crisis (024, 112, 717…).   |
| `/notificaciones`     | `NotificationsComponent`  | Lista completa con marcadores de lectura.     |
| `/moderacion`         | `ModerationComponent`     | Cola de denuncias, auditoría, resumen (staff).|
| `/admin`              | `AdminComponent`          | Miembros (sanciones/roles) y foros (admin).   |
| `/login`, `/register` | `AuthComponents`          | Autenticación JWT.                            |

- `core/forum-api.service.ts`: única puerta tipada hacia la API REST.
- `core/auth-store.ts`: señal `user()` + persistencia en `localStorage`
  (`serenity.session`); `auth.interceptor` añade el token; `auth.guard`
  protege rutas de escritura.
- `shared/`: `avatar` (iniciales + gradiente determinista), `rank-badge`,
  `relative-time` (tiempo relativo en español), `pagination`, `thread-icons`,
  `toast-outlet`.
- Tema oscuro/claro con variables CSS en `styles.scss` (atributo `data-theme`);
  acento `#4ba3e3`, marca `#2ea886`. La campana del shell consulta
  `unread-count` cada 30 s y muestra las últimas novedades.

## Verificación local

```bash
# Backend: build + 21 tests + checkstyle
cd backend && ./mvnw verify && ./mvnw checkstyle:check

# Frontend: build + tests + lint
cd frontend && npm ci && npm run build && npm test && npm run lint

# E2E manual: levanta ambos y ejercita el ciclo registro→hilo→respuesta→like
../scripts/run-backend.sh 8080 &   # desde backend/
cd frontend && npm start           # http://localhost:4200
```
