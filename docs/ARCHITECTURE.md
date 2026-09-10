# Arquitectura — Serenity Forum

Decisiones de diseño del proyecto: cómo está organizado, por qué, y cómo evoluciona.
Complemento de `README.md` (instalación y funcionalidades) y `API.md` (contrato REST).

## Visión general

```
Navegador (Angular 19, SPA)
   │  /api/** vía proxy de desarrollo (proxy.conf.json)
   ▼
Spring Boot 3.5 (Tomcat embebido, :8080)
   │  Controladores REST → Servicios (@Transactional) → Repositorios (Spring Data JPA)
   │                                                    │
   │  Spring Security: filtro JWT + reglas por ruta     ▼
   │  Flyway: migraciones V1–V14                H2 embebida (fichero)
   ▼
Estado del foro: usuarios, hilos, mensajes, trofeos, denuncias…
```

## Decisiones fundamentales

| #  | Decisión | Justificación |
| -- | -------- | ------------- |
| V1 | Monolito Spring Boot único | Un foro comunitario no necesita microservicios; un despliegue, una base, cero orquestación. |
| V2 | Java 21 LTS + Spring Boot 3.5 | Soporte largo plazo; el stack más maduro para APIs transaccionales. |
| V3 | Angular 19 standalone + signals | Componentes sin módulos Ng, estado reactivo sin librerías externas. |
| V4 | H2 embebida en fichero | Cero infraestructura: la base vive en `backend/data/`, se copia y se borra sin ceremonia. El dialecto `MODE=LEGACY` mantiene compatibilidad. |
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

## Estructura del repositorio y nombres de directorio

El repositorio es un monorepo de dos aplicaciones con nombres por **rol**:

```
frontend/   la SPA Angular (lo que ve la gente)
backend/    la API Spring Boot (lo que sirve los datos)
scripts/    automatización de build/test/run + suite E2E
docs/       decisiones y contratos (ARCHITECTURE, API, BUNDLE-AUDIT, ROADMAP)
.github/    CI, plantillas, políticas de contribución y seguridad
```

**Por qué no se llaman `angular-cli` o `java-cli`.** Los proyectos grandes
nombran sus módulos por función o dominio, nunca por la herramienta que
los compila: «angular-cli» es además el nombre del compilador oficial de
Angular (`@angular/cli`), y «java-cli» sugeriría un programa de consola
cuando aquí hay un servicio web. Ejemplos de la industria: Kubernetes
(`cmd/`, `pkg/`), el núcleo Linux (`arch/`, `drivers/`), VS Code
(`src/vs/`), y los monorepos con muchos despliegues usan la convención
`apps/web` + `apps/api` + `packages/*` (Nx, Turborepo).

**Política adoptada.** Con dos aplicaciones, `frontend/` + `backend/` es
exactamente lo que la industria usa para este tamaño y el coste de un
renombrado (scripts, CI, README, rutas de la base de datos en
`backend/data/`, historial de revisión) no compra nada. Si el proyecto
llegara a tener tres o más desplegables (móvil, BFF, trabajadores en
segundo plano), se migraría en un único commit a `apps/api` + `apps/web`,
actualizando scripts, CI y documentación de una vez. Nunca a nombres
basados en herramientas.

## Paquetes del backend (`com.serenity.forum`)

| Paquete        | Responsabilidad |
| -------------- | --------------- |
| `auth`         | Registro, login, JWT, cambio de contraseña, roles. |
| `forum`        | Categorías y subforos con contadores. |
| `thread`       | Hilos, prefijos, etiquetas de hilo, vigilados, novedades, tendencias, encuestas asociadas. |
| `post`         | Mensajes, reacciones, citas, borrado con motivo. |
| `edithistory`  | Revisiones de mensajes y restauración. |
| `poll`         | Encuestas: opciones, votos, cierre. |
| `user`         | Miembros, perfiles, ajustes, seguidores, **cumpleaños** (`BirthdayService`). |
| `ignore`       | Miembros ignorados (afecta consultas de visibilidad). |
| `profilepost`  | Muro del perfil y sus comentarios. |
| `conversation` | Mensajería privada multi-participante. |
| `mention`      | Menciones `@usuario`. |
| `notification` | Notificaciones unificadas. |
| `trophy`       | Trofeos automáticos, puntos, títulos por tier. |
| `moderation`   | Denuncias, avisos, sanciones, baneos, aislamientos, permisos, registro. |
| `automod`      | Filtros de palabras: reglas que retienen o rechazan mensajes antes de publicarse. |
| `bookmark`     | Marcadores privados. |
| `watch`        | Hilos vigilados con aviso de respuesta. |
| `presence`     | Conectados ahora. |
| `search`       | Búsqueda global. |
| `stats`        | Estadísticas del sitio. |
| `feed`         | RSS 2.0 (`RssFeedService`, `RssFeedController`). |
| `siteconfig`   | Configuración pública del foro (`GET /api/site`) editable por la administración (`PUT /api/admin/site`). |
| `prefix`, `tag`| Metadatos de clasificación de hilos. |
| `common`       | Utilidades compartidas (paginación, slug, extraacción). |
| `config`       | Seguridad, semilla de datos de demostración (`DataSeeder`). |
| `health`       | Sondeo de estado. |

## Frontend (`frontend/src/app`)

- **`core/`**: `ForumApi` (capa tipada sobre el REST), `AuthStore` (signals), modelos TS
  espejo de los DTO, y servicios de dominio (tags, citas múltiples, tema, toasts…).
- **`features/`**: una carpeta por pantalla: `home`, `category`, `thread`, `thread-editor`,
  `profile`, `members`, `settings`, `conversations`, `notifications`, `search`, `whats-new`,
  `watched`, `bookmarks`, `leaderboard`, `trophies`, `help`, `admin`, `moderation`, `sanction`,
  `auth`, `not-found`, `tags`, `online`.
- **`shared/`**: bloques reutilizables: `avatar`, `breadcrumbs`, `icon` (SVG), `confirm-outlet`
  (confirmaciones modales), `member-hover` (tarjeta de miembro), `pagination`,
  `post-editor` (editor con citas), `presence-dot`, `rank-badge`, `relative-time`,
  `thread-icons`, `toast-outlet`, `tag-chip`, `prefix-badge`, `edit-history-dialog`.
- Estilos: tokens SCSS/CSS compartidos; tema oscuro sereno; sin frameworks CSS ni de iconos.

## Seguridad

- `SecurityConfig`: rutas públicas de lectura (`GET /api/categories/**`, `GET /api/threads/**`,
  `GET /api/members/**`, `GET /api/prefixes`, `GET /api/tags/**`, `GET /api/presence/**`,
  `GET /api/feed/**`, `GET /api/stats`…) y el resto autenticado; roles STAFF/ADMIN para
  moderación y administración.
- `JwtAuthenticationFilter` valida el token en cada petición; el espectador (viewer) se propaga
  a los servicios para **privacidad efectiva** (ignorados, sanciones, muros privados).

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
| V22–V24 | Registro diario de ánimo (`mood_entries`), notas privadas del equipo (`member_notes`) y registros del sistema (`system_logs`). |
| V25     | Reglas de automoderación (`word_filters`): expresión, acción, estado y contador de aciertos. |

Reglas: una migración nunca se edita tras publicarse; el siguiente cambio de esquema es `V26`.

## Estrategia anti-obsolescencia

1. **Versiones exactas en todo**: Maven sin rangos, `package-lock.json` + `npm ci`, `engines`
   Node 22. El build de hoy debe ser idéntico al de dentro de dos años.
2. **Bundle offline**: `scripts/bootstrap-deps.sh` restaura JARs y JDK desde la rama
   `ci/deps-cache`; el proyecto compila incluso sin acceso a Maven Central.
3. **Solo pilares estables**: Spring Boot LTS-aligned y Angular; nada de librerías de moda.
   Añadir una dependencia exige justificación en el commit.
4. **Actualizaciones espaciadas y probadas**: subidas deliberadas (seguridad/bug) con la batería
   completa de tests antes de aceptar el cambio.
5. **Scripts como contrato**: `scripts/build-backend.sh`, `test-backend.sh`,
   `checkstyle-backend.sh` y `run-backend.sh` funcionan con o sin Maven; la CI usa los mismos.

## CI/CD

- `ci.yml`: en cada push — backend (compilación, 122 tests, checkstyle) y frontend
  (build sin warnings, 90 tests Jest, ESLint), con Node 22 y timeouts explícitos.
- `deps-cache.yml`: mantiene el bundle de dependencias en la rama `ci/deps-cache`.
- Cada versión publicada recibe etiqueta Git anotada (`v1.0.0`); ver `CHANGELOG.md`.
