# Auditoría técnica — Serenity Forum

> **Auditoría de estado, no de intenciones.** Todo lo que aquí se afirma se comprobó
> ejecutando el código, contando ficheros rastreados por Git o leyendo el remoto, el
> **2026-09-20**, sobre la rama `desarrollo` en el commit `0ff816b`.
>
> Este documento es la **fotografía previa a cualquier reestructuración**. No propone
> cambios de arquitectura ni los ejecuta: describe lo que hay, lo que funciona, lo que no
> cuadra y qué hay que tener en la cabeza antes de mover nada.
>
> Cuando algo no se pudo determinar, se dice explícitamente en el apartado 11.
>
> **Posterior a esta fotografía**: las rondas 2.21.x y 2.22.0 cambiaron parte de lo que
> aquí se describe. En particular, la observabilidad técnica (`system_logs`, el canal
> `system` del diario, `/api/system/**` y las pestañas técnicas de la consola) ya no
> existe en la aplicación: se emite al servicio `technical-audit-rs`. Las menciones a
> `SystemLogService`, `/api/system/logs` y `/api/system/events` que quedan más abajo
> describen el estado auditado, no el actual. El detalle está en `CHANGELOG.md`.
>
> **Estado a 2026-10-26 (v2.192.0)**, para quien llegue aquí buscando cifras: 57
> migraciones (H2 y dialecto PostgreSQL), 686 pruebas Java, 955 pruebas Jest en 144
> suites, 2216 claves i18n en 75/75 plantillas, `make check` como puerta única (Actions en
> pausa por facturación, ADR 0009). La auditoría de seguridad vigente es
> `docs/security/AUDITORIA-2026-10.md` (S-01…S-100); la de interfaz, `docs/UI-AUDIT-2026-10.md`;
> la guía visual, `docs/DESIGN.md`; el trabajo pendiente, `docs/BACKLOG.md` y `docs/ROADMAP.md`.

---

## Addendum — limpieza posterior a la auditoría

Esta auditoría es una **fotografía fechada**. Después de publicarla se hizo una ronda de
limpieza, así que algunos hallazgos de abajo ya no están vigentes. Se anotan aquí para que
nadie actúe sobre algo ya resuelto; el cuerpo del informe se deja intacto a propósito,
porque describe el estado que se midió.

| Hallazgo | Estado tras la limpieza |
| --- | --- |
| `docs/SCHEMA.md` declaraba 32/V32 (§9.6) | **Resuelto.** Regenerado con `tools/schema-map`; ahora declara 33/V33 y es idéntico al regenerado. |
| Cifras rancias en `README.md` (§9.6) | **Resuelto** en la ronda de documentación anterior. |
| `tools/README.md` listaba 8 de 9 herramientas (§9.6) | **Resuelto.** Añadida `api-surface-map`. |
| Tablas de inventario duplicadas y rancias en `docs/ARCHITECTURE.md` (§9.6) | **Resuelto.** Eliminadas las tres copias (herramientas, paquetes del backend y frontend); ahora enlazan al inventario canónico y conservan solo el razonamiento arquitectónico. |
| — | **Nuevo:** eliminado `poll/PollOptionRepository.java`, repositorio Spring Data que nadie inyectaba y cuyo único método (`findByPollIdOrderByPositionAsc`) no se llamaba; las opciones de encuesta ya se cargan por `@OneToMany(cascade = ALL, orphanRemoval = true)` con `@OrderBy("position asc")`. |
| — | **Nuevo:** eliminada `describeHttpError` de `core/api-error.interceptor.ts` —27 líneas exportadas sin ninguna llamada, ni siquiera de su propio spec. |
| — | **Nuevo:** eliminados los iconos `home` y `send` del catálogo de `IconComponent`; cero referencias en plantillas y componentes. |
| — | **Nuevo (2.84.0):** el estado «verde» de la rama no lo era. `AvatarStorageService` importaba `javax.imageio.ImageInputStream` (el tipo vive en `javax.imageio.stream`), así que la API no compilaba; tres pruebas (`TagAliasFlowTest`, `CommunityEventFlowTest`, `ConditionalReadsTest`) fallaban en aislamiento por un choque de sobrecarga con `BaseIntegrationTest.createThread` y por aserciones sobre un orden no garantizado; y `NotificationService` incumplía `ParameterNumber` en checkstyle. Todo corregido; `make check` vuelve a ser una puerta real. Lección: no fiarse de un informe de verde sin ejecutarlo. |
| — | **Nuevo (2.84.0):** `PUT /posts/{id}` no pasaba por los filtros de palabras: un mensaje limpio podía reescribirse en lo que `BLOCK` rechaza. Cerrado (ADR 0012, «Edición de mensajes»). Quedan fuera de los filtros, documentados en `docs/BACKLOG.md`: títulos de hilo editados, muro y comentarios del muro. |
| Grupo de Angular 19 en `.deps-audit.json` con `review-by: 2026-12-31` (§8.3) | **Resuelto en 2.100.0 y 2.101.0 (ADR 0017).** Angular 19.2 → 20.3 → 21.2 LTS con `ng update`, un salto mayor por ronda; los nueve avisos de runtime del framework desaparecen del informe y la política queda con dos avisos de herramientas de compilación. |
| Perfil PostgreSQL opcional (F5) | **Entregado en 2.82.0.** H2 sigue por defecto; el perfil `prod,postgres`, las 45 migraciones paralelas y el override Docker están documentados en `docs/ARCHITECTURE.md` y `deploy/README.md`. La mención pendiente de §4.4 y §9.12 pertenece a la fotografía original. |

**Sigue abierto:** §9.0 (la CI no se ejecuta por facturación), §9.1 (`audit-rs` sin
cobertura de CI), §9.2 (Dependabot contra `main`), §9.3 (`main` cinco versiones por
detrás), §9.4 (valores por defecto de desarrollo), §9.5 (CORS `*.e2b.app`), §9.7
(`tools/doctor` y el JDK portátil) y §9.8 (ficheros al límite de tamaño).

**Se analizó y NO se eliminó**, con el motivo en cada caso: ver §12.

---

## Índice

1. [Resumen ejecutivo](#1-resumen-ejecutivo)
2. [Arquitectura](#2-arquitectura)
3. [Estructura del repositorio](#3-estructura-del-repositorio)
4. [Tecnologías](#4-tecnologías)
5. [Módulos y funcionalidades](#5-módulos-y-funcionalidades)
6. [Git y ramas](#6-git-y-ramas)
7. [Configuración, ejecución y despliegue](#7-configuración-ejecución-y-despliegue)
8. [Dependencias e integraciones](#8-dependencias-e-integraciones)
9. [Problemas y deuda técnica detectada](#9-problemas-y-deuda-técnica-detectada)
10. [Conclusiones](#10-conclusiones)
11. [Qué no se pudo verificar](#11-qué-no-se-pudo-verificar)
12. [Qué se analizó y no se eliminó](#12-qué-se-analizó-y-no-se-eliminó)

---

## 1. Resumen ejecutivo

### Qué es

**Serenity Forum** es un foro comunitario de salud mental con la densidad funcional de un
foro clásico XenForo: categorías con subforos, hilos fijados y cerrados, prefijos y
etiquetas, respuestas con reacciones, trofeos y títulos por puntos, perfiles con muro,
mensajería privada, moderación completa, encuestas, cumpleaños y sindicación RSS. A eso
añade una capa propia de bienestar (diario de ánimo, contenido sensible, modo calma,
recordatorios de lectura).

Está licenciado en **AGPL-3.0** (decisión documentada en `docs/adr/0003`).

### Para qué sirve

Es una aplicación completa y desplegable, no una librería ni un prototipo. Dos
desplegables: una API REST (Spring Boot, puerto 8080) y una SPA (Angular, puerto 4200 en
desarrollo). Más un tercer proceso opcional y deliberadamente aislado, `technical-audit-rs`,
que recoge la telemetría técnica fuera de la aplicación.

### Estado general observado

**El proyecto está sano y su verificación es real.** Esto no es una opinión: `make check`
—la puerta que reproduce localmente todo lo que comprueba la CI sin navegador— termina en
verde con exit 0, y cada una de sus partes se ejecutó de verdad:

| Verificación | Resultado observado |
| --- | --- |
| Suite de integración de la API | **286 tests, 71 contenedores, 0 fallos** (80,6 s) |
| Checkstyle | `CHECKSTYLE OK` |
| Suite de la SPA (Jest) | **408 tests en 71 suites, 0 fallos** |
| Build de producción Angular | Correcto, sin warnings. Initial **472,77 kB** (128,15 kB transferidos) |
| ESLint | `All files pass linting.` |
| Política de dependencias | `✔ política de dependencias cumplida` (45 avisos aceptados) |
| Herramientas Python | **283 tests en 8 paquetes**, todos en verde |
| Ruff / ShellCheck | Limpios |
| Superficie API cruzada | **0 llamadas rotas**; 8 endpoints sin consumidor |
| Auditor estático (Zig) | 888 ficheros, **0 errores**, 1 aviso |
| Módulo Rust (Clippy + rustfmt + tests) | Los tres en verde |
| Contraste WCAG AA | 60 pares evaluados, 0 por debajo de AA (el más ajustado 4,05:1) |
| Coherencia de versión | `✔ La versión 2.21.0 cuadra en los cinco sitios.` |

La calidad del código es alta y consistente: Javadoc que explica el *porqué* y no solo el
*qué*, decisiones documentadas en 7 ADRs, política de auditoría escrita en datos
(`.guard`, `.deps-audit.json`, `.a11y-audit.json`) en lugar de en código, y **cero marcas de
deuda** (`TODO`/`FIXME`/`XXX`) en el código de aplicación —comprobado de forma
independiente del auditor, ver apartado 9.7.

**Donde sí hay deuda** es en la coherencia entre la documentación y el código, y en el
gobierno de ramas y releases. No es deuda de diseño: es documentación que se quedó atrás
mientras el código avanzaba cinco versiones. Se detalla en el apartado 9.

**Una salvedad importante, y no es de código.** Toda esa verificación es *local*. La CI de
GitHub **no se está ejecutando**: un bloqueo de facturación de cuenta impide que se asigne
runner, y los 14 trabajos fallan en 3 segundos sin ejecutar un solo paso — en todas las
ramas y desde antes de esta auditoría. La insignia de CI del `README` está en rojo por eso,
no por el código. Lo que se afirma arriba sigue siendo cierto, pero lo sabemos por
`make check`, no por la CI. Ver apartado 9.0.

### Cifras clave

| Métrica | Valor |
| --- | --- |
| Ficheros rastreados por Git | 869 |
| Versiones publicadas (etiquetas) | 24, de `v1.0.0` a `v2.16.0` |
| Versión del código | 2.21.0 |
| Clases Java de producción | 346 en 32 paquetes |
| Tests de integración Java | 286 en 69 ficheros |
| Endpoints REST | 159 en 30 controladores |
| Migraciones Flyway | 33 (`V1`–`V33`), 45 tablas de aplicación + 22 sombra `_aud` |
| Ficheros TypeScript de la SPA | 150 (147 en `src/app` + config) |
| Tests de la SPA | 408 en 71 suites |
| Herramientas propias | 9 (8 Python, 1 Zig) |
| Líneas de código por lenguaje | Java 30.245 · TS 22.011 · Python 9.347 · SCSS 8.579 · HTML 5.367 · SQL 1.748 · Zig 1.352 · Rust 1.301 · Shell 723 |

---

## 2. Arquitectura

### 2.1 Estilo

**Monolito modular por dominio**, con SPA separada. No hay microservicios, ni broker de
mensajes, ni caché distribuida, ni cola. Es una decisión explícita y documentada
(`docs/ARCHITECTURE.md`, V1): un foro comunitario no necesita orquestación.

```
Navegador (Angular 19, SPA standalone + signals)
   │  /api/** vía proxy de desarrollo (proxy.conf.json → localhost:8080)
   ▼
Spring Boot 3.5.4 (Tomcat embebido, :8080)
   │
   ├─ Filtros de seguridad (orden verificable en SecurityConfig)
   │    SecurityHeadersFilter → RequestContextFilter → JwtAuthenticationFilter
   │    → PrivateModeFilter
   │
   ├─ 30 @RestController (159 endpoints)
   │        │
   │        ▼
   ├─ Servicios @Transactional (un paquete por dominio)
   │        │
   │        ▼
   ├─ Repositorios Spring Data JPA
   │        │
   │        ▼
   └─ H2 embebida en fichero (apps/api-java/data/serenity.mv.db)
        ▲
        │ Flyway aplica V1–V33 al arrancar; ddl-auto: validate
        │ Hibernate Envers escribe las tablas sombra *_aud

technical-audit-rs (Rust, opcional, otro proceso / otra base / otras credenciales)
   ▲  solo recibe señales por HTTP con token propio, unidireccional
```

### 2.2 Componentes principales y su relación

**Capa HTTP.** `SecurityConfig` declara las reglas de ruta y encadena cuatro filtros. El
orden importa y está comentado en el propio código: `/api/members/me/**` se exige
autenticado *antes* del `permitAll` de `/api/members/**`, porque si no un anónimo llegaría
a un controlador que desreferencia un principal inexistente y convertiría un error del
llamante en un 500.

**Capa de dominio.** 32 paquetes, cada uno con sus controladores, servicios, repositorios y
DTOs. La regla es que un cambio de una funcionalidad toca un paquete. Se cumple en general;
la excepción notable es `moderation`, que con 61 clases y 3.739 líneas agrupa denuncias,
avisos, bans, apelaciones, aislamientos, notas de miembro y permisos —candidato natural a
subdividirse, aunque **no es un defecto funcional**.

**Persistencia.** JPA con `ddl-auto: validate`: el esquema lo define Flyway y Hibernate solo
comprueba que las entidades coinciden. Es la combinación correcta y elimina una clase entera
de sorpresas en arranque.

**DTOs como `records`.** La API nunca expone entidades JPA (V8). Esto evita
`lazy-loading` accidental y da contratos estables.

### 2.3 Flujo de ejecución de una petición

1. **`SecurityHeadersFilter`** añade cabeceras de endurecimiento.
2. **`RequestContextFilter`** genera el `correlation_id` que viaja en el MDC y en el diario
   (`logging.pattern.console` incluye `%X{rid}`).
3. **`JwtAuthenticationFilter`** valida el token HS256 y resuelve la sesión.
4. **`PrivateModeFilter`** aplica el modo privado del sitio.
5. Spring Security decide: `permitAll` para lecturas públicas, `hasRole("ADMIN")` para
   `/api/system/**`, autenticado para el resto.
6. El controlador delega en el servicio `@Transactional`.
7. Si algo falla, `RestExceptionHandler` traduce a **RFC 7807** y decide qué se persiste.

### 2.4 Gestión de errores: dos carriles deliberados

`RestExceptionHandler` implementa una política que merece destacarse porque es inusual y
está bien razonada:

- **Errores del cliente → 4xx propio, sin tocar el registro de sistema.** Parámetro
  ausente, cuerpo que no parsea, `Accept` insatisfacible (406), verbo no implementado (405,
  con la cabecera `Allow` que exige RFC 9110), tipo que no cuadra. Ninguno llega al canal
  técnico.
- **Fallos del servidor y eventos de seguridad → 4xx/5xx *y* persistencia.** `ApiException`
  solo se registra si el estado es ≥500 o 429; `BadCredentialsException`,
  `AccessDeniedException` y el fallback genérico siempre.

El objetivo declarado —y conseguido— es que el canal técnico solo lleve señal real. Hay
incluso un caso particular: un cliente que abandona el stream SSE
(`AsyncRequestNotUsableException`) se registra en `debug` y no cuenta como incidente.

Los rechazos que ocurren **fuera** de MVC (entry points y filtros de seguridad) salen de
`common/ProblemResponses`, que serializa con Jackson el mismo documento RFC 7807. Antes se
concatenaba JSON a mano y el proyecto documenta los tres problemas que eso causaba: dos
formas distintas de problema, rotura con comillas en el detalle, y cada filtro
reinventando el cuerpo.

### 2.5 Autenticación y autorización

| Aspecto | Implementación | Verificado en |
| --- | --- | --- |
| Sesión | JWT HS256, **codec escrito a mano** (subconjunto de RFC 7515) | `auth/JwtService.java` |
| Comparación de firma | `MessageDigest.isEqual` (tiempo constante) | `JwtService.java:115` |
| Caducidad | 24 h normal; 30 días «recuérdame» | `application.yml` |
| Contraseñas | BCrypt (`BCryptPasswordEncoder`) | `SecurityConfig.passwordEncoder()` |
| 2FA | TOTP propio, RFC 6238 | `security/TotpService.java` |
| Sesiones sin estado | `SessionCreationPolicy.STATELESS`, CSRF desactivado | `SecurityConfig` |
| Limitadores | Ventanas deslizantes en memoria: 8 intentos de login / 15 min, 10 altas/h, 60 sondeos de nombre/h/IP | `application.yml` + `security/RateLimiter.java` |
| Límites de publicación | Hilos 5/h · respuestas 60/h · muro 30/h · privados 120/h · denuncias 10/h | `security/PostingRateGuard.java` |
| IP del cliente | `trusted-proxy-hops: 0` por defecto → **se ignora `X-Forwarded-For`** y se usa el par TCP | `security/ClientIp.java` |
| Roles | `MEMBER`, `STAFF`, `ADMIN` | `user/` |
| Bajas | Tumbas: `deleted_at`, sin login, invisible en listados, perfil 404, nombre reservado | V15 + V19 |
| Frontend | Token en **`sessionStorage`** (no `localStorage`), con el motivo escrito en el comentario | `core/auth-store.ts:21-41` |

El detalle de `trusted-proxy-hops: 0` es importante y correcto: creer `X-Forwarded-For`
cuando el proceso se expone directamente permitía falsificar la IP de la pista de seguridad
y eludir los límites rotándola. El comentario del YAML lo explica.

### 2.6 Observabilidad: un diario, cuatro carriles

V29 unifica la telemetría en una sola tabla `event_journal` con canal
(`audit`/`security`/`moderation`/`system`), nivel con `CHECK`, actor, IP y `correlation_id`.
La ventaja declarada es que la correlación de un incidente cruza límites de servicio.
Retención: 180 días el diario, 60 el registro de sistema.

Encima vivían dos consolas (`/api/system/events`, `/api/system/logs`, ambas `ADMIN`) y una
herramienta de inspección externa (`tools/journal-inspector`). **Las tres dejaron de
existir en 2.22.0 y 2.23.0**: la observabilidad técnica salió de `apps/`, el diario se
borró en V35 y la herramienta se eliminó por quedarse sin tabla ni endpoints.

Por separado, `audit/` implementa la **pista de auditoría por entidad** con Hibernate
Envers: una revisión por cada cambio de cada entidad auditada, con su autor (ADR 0006).

### 2.7 Identidad externa indescifrable

V30–V32: las URL de contenido nombran por `public_key` (UUID con backfill) en lugar de por
clave primaria —hilos y conversaciones (V30), mensajes (V31), muro (V32). Los `*Refs`
aceptan referencia dual: clave desde el navegador, PK desde las consolas de staff. Así la
superficie pública no se puede enumerar ni adivinar. Está en ADR 0007.

### 2.8 El módulo externo de auditoría técnica

`technical-audit-rs` es el componente arquitectónicamente más interesante y el menos
integrado. Sus cuatro reglas, verificadas en `technical-audit-rs/README.md` y en el código:

1. La aplicación **no lee** su base de datos (SQLite propia; la API usa H2).
2. La aplicación **no ve** su código ni su estructura (sin rutas técnicas en SPA ni API).
3. La aplicación solo **envía** señales (HTTP con token propio, unidireccional, solo
   escritura).
4. Entrar exige credenciales técnicas (tabla de operadores, hashes y sesiones propios).

Decisiones técnicas verificables en `Cargo.toml`: **cero dependencias de crates.io** (solo
`std` + `libsqlite3` por FFI), `#![deny(unsafe_code)]` a nivel de crate con la única
excepción de `src/db` donde vive el FFI, Clippy `pedantic` con `-D warnings`, LTO +
`codegen-units=1` + `strip` en release, y `unwinding` conservado a propósito para que un
fallo en una petición no tire el servicio.

Tres interfaces leen del mismo servicio y ninguna toca la base directamente: la **consola
web** embebida en el binario (`src/console/`), el **cuadro de mando de terminal** (`src/ui/`)
y la **aplicación gráfica de escritorio** (`desktop/`, Java 21 + Swing, sin dependencias:
solo `java.desktop` y `java.net.http`). Las tres comparten el lenguaje de consulta de
`src/query.rs` —que se analiza en el servidor— y la paleta de niveles. La de escritorio se
verifica sin pantalla: Swing pinta en modo headless sobre una imagen, y sus pruebas y la CI
dejan capturas PNG de las cuatro pantallas.

Para el operador de Windows la aplicación de escritorio se distribuye como **instalador
`.exe` con el runtime Java dentro**, hecho solo con herramientas del JDK: `jlink` recorta
un runtime a los módulos que usa (`java.base`, `java.desktop`, `java.net.http`,
`jdk.crypto.ec`, `jdk.localedata`) y `jpackage --type exe` lo envuelve con el JAR en un
MSI de WiX 3 (menú Inicio, desinstalador, actualización en sitio por UUID fijo). Como
`jpackage` solo empaqueta para el sistema donde corre, el `.exe` lo produce el trabajo
`instalador-windows` de `release.yml` en un runner Windows y lo adjunta a la release; la
mitad portátil de la cadena (JAR, runtime, imagen `app-image`) se ejecuta en la CI Linux
en cada push (`make audit-desktop-package`). El instalador no va firmado: el punto de firma
es `signtool` sobre el fichero resultante cuando exista certificado.

---

## 3. Estructura del repositorio

869 ficheros rastreados por Git antes de esta auditoría (870 con este documento). El reparto:

Recuento con `git ls-files`:

| Ruta | Ficheros | Responsabilidad |
| --- | --- | --- |
| `apps/api-java/` | 452 | API REST: código, migraciones, Checkstyle, tests |
| `apps/web-angular/` | 221 | SPA: componentes, servicios, estilos, config |
| `tools/` | 133 | Nueve herramientas propias (no desplegables) |
| `scripts/` | 16 | Build/test/lint/run + tres bootstraps + suite E2E |
| `.github/` | 13 | CI, plantillas, políticas, Dependabot, CODEOWNERS |
| `docs/` | 14 | Contratos, decisiones (7 ADRs), esquema, hoja de ruta y esta auditoría |
| raíz | 11 | Makefile, README, CHANGELOG, LICENSE, políticas (`.guard`, `.deps-audit.json`, `.a11y-audit.json`), `.editorconfig`, `.gitattributes`, `.gitignore` |
| `technical-audit-rs/` | 10 | Módulo externo Rust |

### 3.1 `apps/api-java/`

```
checkstyle/checkstyle.xml                 reglas propias (Sun checks adaptadas), 120 columnas
pom.xml                                   Spring Boot 3.5.4 como parent, Java 21
src/main/java/com/serenity/forum/         346 clases en 32 paquetes
src/main/resources/application.yml        configuración y valores por defecto
src/main/resources/db/migration/          V1–V33, inmutables
src/test/java/                            69 ficheros, 286 tests
src/test/resources/application-test.yml   perfil de tests
```

Los 32 paquetes, con su responsabilidad y tamaño:

| Paquete | Clases | Líneas | Responsabilidad |
| --- | --- | --- | --- |
| `moderation` | 61 | 3.739 | Denuncias, avisos, bans, apelaciones, aislamientos, notas, permisos |
| `user` | 28 | 1.896 | Miembros, perfiles, seguidores, cumpleaños, ajustes, bajas |
| `thread` | 20 | 1.537 | Hilos y vigilados |
| `profilepost` | 17 | 925 | Muro del perfil con comentarios anidados |
| `post` | 16 | 1.328 | Mensajes, citas, reacciones |
| `auth` | 15 | 1.109 | Login, registro, JWT, TOTP |
| `conversation` | 14 | 798 | Mensajería privada |
| `observability` | 13 | 953 | Diario de eventos y registro de sistema |
| `common` | 12 | 642 | Excepciones, RFC 7807, paginación, referencias públicas |
| `config` | 7 | 694 | `SecurityConfig`, propiedades, semilla |
| `access` | 11 | 710 | Control de acceso del staff, invitaciones, auditoría |
| `audit` | 11 | 943 | Pista de auditoría por entidad (Envers), borrado lógico |
| `automod` | 11 | 533 | Filtros de palabras |
| `forum` | 11 | 662 | Categorías y subforos |
| `poll` | 11 | 521 | Encuestas |
| `security` | 10 | 1.005 | Filtros, limitadores, TOTP, IP de confianza |
| `trophy` | 10 | 421 | Trofeos y títulos |
| `notification` | 8 | 662 | Avisos y canal SSE |
| `tag` | 8 | 496 | Etiquetas |
| `siteconfig` | 6 | 259 | Configuración del sitio clave/valor |
| `bookmark` | 5 | 222 | Marcadores |
| `edithistory` | 5 | 283 | Revisiones de mensajes |
| `mood` | 5 | 314 | Diario de ánimo |
| `prefix` | 5 | 169 | Prefijos de hilo |
| `presence` | 5 | 166 | Conectados ahora |
| `watch` | 5 | 291 | Hilos vigilados |
| `ignore` | 4 | 249 | Miembros ignorados |
| `search` | 4 | 331 | Buscador |
| `stats` | 3 | 71 | Estadísticas del sitio |
| `feed` | 2 | 117 | RSS 2.0 |
| `mention` | 1 | 59 | Menciones |
| `health` | 1 | 22 | `GET /api/health` |

Los 69 ficheros de test se organizan por paquete de dominio, más tres paquetes de test sin
contrapartida en `main` —y está bien que sea así:

- `test/.../support/BaseIntegrationTest.java` — base común de las pruebas de integración.
- `test/.../settings/SettingsFlowTest.java` — flujo transversal de ajustes.
- `test/.../social/SocialFlowTest.java` — flujo transversal del grafo social.

### 3.2 `apps/web-angular/`

```
angular.json                presupuesto: initial 800 kB warning / 2 MB error
eslint.config.cjs           angular-eslint + typescript-eslint
jest.config.mjs             jest-preset-angular, entorno jsdom
proxy.conf.json             /api → http://localhost:8080
src/app/app.routes.ts       26 rutas, todas de carga perezosa
src/app/core/               22 servicios/utilidades + 20 specs + models/ (api.models.ts + moderation.models.ts + export.models.ts)
src/app/features/           23 pantallas
src/app/shared/             17 componentes reutilizables
src/styles/                 styles.scss (tokens) + _editor, _profile-social y _console
```

Las 23 pantallas, con su peso:

| Pantalla | Líneas | Pantalla | Líneas |
| --- | --- | --- | --- |
| `admin` | 4.592 | `notifications` | 532 |
| `thread` | 3.340 | `category` | 529 |
| `profile` | 3.097 | `search` | 513 |
| `moderation` | 2.999 | `help` | 468 |
| `home` | 1.468 | `leaderboard` | 404 |
| `settings` | 1.141 | `members` | 317 |
| `conversations` | 1.113 | `thread-editor` | 705 |
| `auth` | 968 | `tags` | 541 |
| `sanction` | 752 | `bookmarks` | 270 |
| `watched` | 281 | `online` | 266 |
| `whats-new` | 268 | `trophies` | 204 |
| `not-found` | 23 | | |

**Patrón de estado.** Signals de Angular, sin librerías externas (V3). `AuthStore` expone
`signal`/`computed` y guarda la sesión en `sessionStorage`, con el motivo documentado en el
propio fichero: «cualquier cosa en el navegador (incluido `localStorage`, ofuscada o no) es
legible por cualquier script». Es una decisión de seguridad consciente, no un descuido.

**HTTP.** Dos interceptores funcionales: `authInterceptor` (añade el bearer) y
`apiErrorInterceptor`. Toda la superficie de llamada vive en `core/forum-api.service.ts`
(837 líneas), y los contratos se fijan con specs dedicados por área
(`record-audit-api.spec.ts`, `similar-threads.spec.ts`, `search-by-author.spec.ts`…), que
anclan URL y parámetros para que un renombrado silencioso no se convierta en una tabla vacía.

### 3.3 `tools/`

Nueve herramientas, ninguna desplegable. Reglas de la casa (verificadas en
`tools/README.md` y en el código): sin dependencias de ejecución, pruebas obligatorias,
códigos de salida utilizables (0/1/2), política fuera del código, motivos al lado de la regla.

Casos de prueba medidos ejecutando `python3 -m unittest discover` herramienta por
herramienta:

| Herramienta | Lenguaje | Casos | Ficheros | Qué resuelve |
| --- | --- | --- | --- | --- |
| `audit-viewer` | Python + Tkinter | 74 | 6 | Consola del registro de auditoría |
| `versioning` | Python | 63 | 4 | Versión coherente en cinco sitios, CHANGELOG, etiqueta |
| `deps-audit` | Python | 35 | 3 | Política sobre `npm audit` |
| `doctor` | Python | 23 | 2 | Diagnóstico del entorno |
| `a11y-audit` | Python | 19 | 3 | Contraste WCAG AA de los tokens |
| `api-surface-map` | Python | 14 | 1 | Cruza llamadas del front con rutas del back |
| `schema-map` | Python | 13 | 1 | Mapa del esquema; genera `docs/SCHEMA.md` |
| `guard` | Zig | unitarias + de oro | — | Auditoría estática del repositorio |
| **Total Python** | | **283** | **25** | |

`guard` se prueba aparte: `zig build test` más `tools/guard/tests/golden.sh`, que compara la
salida del auditor contra los resultados esperados de `tools/guard/fixtures/`.

### 3.4 Ficheros de política en la raíz

Tres ficheros de datos que deciden qué se vigila. Es un diseño que vale la pena conservar:
cambiar una regla es un cambio de datos revisable en el diff.

- **`.guard`** — 8 reglas (secretos, credenciales, migraciones destructivas, salida de
  depuración, pruebas enfocadas, deuda, tamaño). Presupuestos: `todo-budget = 0`,
  `max-file-lines = 1000`, `max-file-bytes = 1048576`. Cada exclusión lleva su motivo
  escrito al lado.
- **`.deps-audit.json`** — `fail-at: high`, `review-by: 2027-06-30`, 45 pares
  aviso×paquete aceptados con motivo y fecha. Si la fecha vence, la CI falla aunque el
  informe venga limpio.
- **`.a11y-audit.json`** — política de contraste.

---

## 4. Tecnologías

### 4.1 Lenguajes y su función

| Lenguaje | Líneas | Función |
| --- | --- | --- |
| **Java 21** | 30.245 | La API REST. LTS por decisión (V2). |
| **TypeScript** | 22.011 | La SPA. Angular 19 standalone. |
| **Python ≥3.10** | 9.347 | Las ocho herramientas de `tools/`. Solo biblioteca estándar. |
| **SCSS** | 8.579 | Sistema de diseño propio con tokens CSS. Sin frameworks. |
| **HTML** | 5.367 | Plantillas de componentes Angular. |
| **SQL** | 1.748 | 33 migraciones Flyway. |
| **Zig 0.14.1** | 1.352 | `tools/guard`, el auditor estático. Binario único. |
| **Rust 1.88** | 1.301 | `technical-audit-rs`. Cero crates. |
| **Shell** | 723 | 13 scripts de build, test, run y bootstrap. |

El porqué de Python y Zig para las herramientas —y por qué no Rust, C o C++— está
argumentado en `docs/adr/0002`. Rust aparece después, para un caso distinto: un servicio
residente donde el FFI con `libsqlite3` justifica el lenguaje.

### 4.2 Frameworks y librerías

**Backend** (`apps/api-java/pom.xml`; `com.serenity:serenity-forum-api` 2.21.0, con Spring Boot 3.5.4 como `parent`):

| Dependencia | Para qué |
| --- | --- |
| `spring-boot-starter-web` | MVC, Jackson |
| `spring-boot-starter-validation` | Bean Validation |
| `spring-boot-starter-security` | cadena de filtros, BCrypt |
| `spring-boot-starter-data-jpa` | repositorios, transacciones |
| `hibernate-envers` | pista de auditoría por entidad (ADR 0006) |
| `flyway-core` | migraciones |
| `h2` (runtime) | base embebida |
| `spring-boot-starter-test` (test) | JUnit 5, MockMvc (la cadena de seguridad entra por los filtros reales; `spring-security-test` se retiró en 2.116.0 al no usarse) |
| `com.puppycrawl.tools:checkstyle` 10.12.4 (plugin) | estilo |

**Notablemente ausente, a propósito:** no hay librería de JWT, ni de rate limiting, ni de
cabeceras de seguridad, ni de TOTP. Todo eso es código propio en `auth/` y `security/`.
Está declarado como política en el README («el `pom.xml` solo declara los starters»).

**Frontend** (`package.json`, 7 dependencias de producción):

| Dependencia | Para qué |
| --- | --- |
| `@angular/{common,compiler,core,forms,platform-browser,platform-browser-dynamic,router}` ^19.2.0 | El framework |
| `rxjs` ~7.8.0 | Streams de HTTP y SSE |
| `tslib` ^2.3.0 | Helpers de TypeScript |
| `zone.js` ~0.15.0 | Detección de cambios |

**Cero dependencias de terceros fuera del stack Angular** —afirmación verificada contra el
`package.json`. No hay librería de iconos (componente `IconComponent` con paths propios), ni
de componentes, ni de CSS, ni de estado.

### 4.3 Herramientas de build y verificación

| Herramienta | Rol | Cómo se consigue aquí |
| --- | --- | --- |
| Maven 3.9+ | Build principal de la API | Opcional: la vía offline no lo necesita |
| `javac` + bundle de JARs | Vía offline de la API | `scripts-agent-ai/bootstrap-deps.sh` ← rama `ci/deps-cache` |
| Angular CLI 19 + esbuild | Build de la SPA | `npm ci` |
| Jest 30 + jest-preset-angular | Tests de la SPA | `npm ci` |
| ESLint 9 + angular-eslint | Lint de TS y plantillas | `npm ci` |
| Checkstyle 10.12.4 | Estilo Java | En el bundle de herramientas |
| Puppeteer 25 | E2E en navegador real | `npm ci` en `scripts/e2e` + Chrome |
| Zig 0.14.1, Ruff, ShellCheck | Auditoría y lints de herramientas | `make tools-setup` (ruedas de PyPI) |
| Rust 1.88.0 | Módulo externo | `scripts-agent-ai/bootstrap-rust.sh` (registro de npm) |

### 4.4 Infraestructura

**Cero infraestructura externa.** H2 embebida en fichero, Tomcat embebido, limitadores en
memoria, sin Redis, sin broker, sin CDN. Es la decisión V4 y es coherente con el tamaño del
proyecto. El coste, documentado en la hoja de ruta como pendiente: el perfil Postgres
opcional (F5, ⏳).

---

## 5. Módulos y funcionalidades

### 5.1 Mapa de dependencias entre módulos

El acoplamiento es bajo y sigue una dirección clara. Verificado sobre los `import`:

```
                    ┌──────────┐
                    │  common  │  ← excepciones, RFC 7807, paginación, PublicRef
                    └────┬─────┘
        ┌────────────────┼───────────────────────────┐
        ▼                ▼                           ▼
  ┌──────────┐    ┌────────────┐              ┌────────────┐
  │   auth   │    │    user    │              │ observability │
  └────┬─────┘    └─────┬──────┘              └──────┬───────┘
       │                │                            │
       ▼                ▼                            ▼
  ┌─────────┐   ┌───────────────────────────────┐  (el manejo de errores escribe
  │security │   │ thread · post · conversation  │   en el diario vía
  └─────────┘   │ profilepost · poll · tag …    │   RestExceptionHandler)
                └──────────────┬────────────────┘
                               ▼
                        ┌────────────┐
                        │ moderation │  ← atraviesa muchos dominios a propósito
                        └────────────┘
```

Puntos de acoplamiento que conviene conocer antes de reestructurar:

- **`common`** es el paquete más dependido: **23 de los 32** lo importan. Los 8 que no lo
  hacen son `config`, `feed`, `health`, `mention`, `presence`, `siteconfig`, `stats` y
  `trophy`. Cambiar `ApiException`, `Pagination` o `PublicRef` toca las tres cuartas
  partes del backend.
- **`observability`** es transversal: `RestExceptionHandler` depende de `SystemLogService`,
  así que el manejo de errores y el diario están ligados.
- **`moderation`** toca hilos, mensajes, muro, conversaciones y usuarios. Es el paquete más
  grande con diferencia (61 clases, 3.739 líneas) y alberga los dos ficheros Java mayores
  del proyecto (`ModerationController`, 454 líneas; `ModerationService`, 436).
- **El acoplamiento saliente más alto no está donde parece.** Medido en paquetes distintos
  importados: `thread` (16) y `config` (15) por delante de `post` (11), `user` (9) y
  `moderation` (8). `thread` es el paquete que más se resentiría de un cambio transversal.
- **`security`** se engancha en la cadena de filtros declarada en `config/SecurityConfig`;
  reordenar filtros cambia el comportamiento.
- **En el frontend**, `core/forum-api.service.ts` (837 líneas) es el punto único por el que
  pasa toda llamada HTTP. Es el fichero que más se toca en cualquier cambio funcional.

### 5.2 Funcionalidades por dominio

Todo lo siguiente está en el código y cubierto por tests; la lista completa con su
comportamiento detallado vive en el `README.md`, sección «Cómo funciona el foro».

**Contenido.** Categorías y subforos con contadores y último mensaje · hilos fijados y
cerrados · prefijos y etiquetas · respuestas con citas multi y reacciones · mejores
respuestas · encuestas (incluidas anónimas) · contenido sensible con aviso plegable ·
historial de ediciones inmutable.

**Comunidad.** Perfiles con muro y comentarios anidados · seguidores e ignorados ·
menciones · trofeos y títulos por puntos · clasificación · cumpleaños con cálculo en
memoria (clamp 29-F→28-F) · presencia por heartbeat.

**Comunicación.** Mensajería privada · notificaciones con canal SSE por tickets de un uso ·
RSS 2.0.

**Moderación.** Denuncias con resolución · avisos · suspensiones con apelación ·
aislamiento · cuarentena de los primeros mensajes · notas de miembro · filtros de palabras
con acciones · permisos granulares · consola de cuentas relacionadas.

**Administración.** Configuración del sitio en tabla clave/valor · invitaciones · registro
de auditoría con exportación · consola de registros borrados (Envers) · consolas de
observabilidad.

**Bienestar (lo diferencial).** Diario de ánimo con racha y gráfico · modo calma ·
recordatorios de lectura · recursos de ayuda por país · hilos guiados con plantilla.

**Plataforma.** SEO con meta tags por página · tema claro/oscuro recordado · búsqueda
rápida con desplegable navegable por teclado · nodos leídos/no leídos.

### 5.3 Superficie REST

**30 controladores, 159 endpoints** (72 `GET`, 62 `POST`, 14 `PUT`, 11 `DELETE`). Los diez
controladores con más rutas:

| Endpoints | Base | Controlador |
| --- | --- | --- |
| 40 | `/api` | `ModerationController` |
| 19 | `/api` | `ThreadController` |
| 12 | `/api/members` | `MembersController` |
| 10 | `/api/auth` | `AuthController` |
| 8 | `/api/categories` | `CategoryController` |
| 7 | `/api/conversations` | `ConversationController` |
| 7 | `/api` | `ProfilePostController` |
| 6 | `/api/admin` | `AccessAdminController` |
| 6 | `/api/notifications` | `NotificationController` |
| 5 | `/api/admin/records` | `RecordAuditController` |

`make api-surface` verifica en cada push que cada llamada del frontend tiene su ruta. Hoy:
**0 rotas**.

### 5.4 Base de datos

**33 migraciones** (`V1`–`V33`), **45 tablas de aplicación** más **22 sombra `_aud`** de
Envers, 571 columnas, 60 claves foráneas, 40 índices. El detalle navegable con diagrama
Mermaid está en `docs/SCHEMA.md` —generado automáticamente por `tools/schema-map`, con la
advertencia de no editarlo a mano.

Regla no negociable: las migraciones son **inmutables**. Nunca se edita una aplicada; se
añade una nueva. `tools/guard` vigila además que no aparezcan migraciones destructivas, con
dos excepciones históricas justificadas por escrito en `.guard` (V8 y V21).

---

## 6. Git y ramas

### 6.1 Estado del remoto

Doce ramas en `origin`, comprobadas por contenido e historial (no por nombre). El flujo es
**rama de trabajo → `desarrollo` → `main`**.

| Rama | Commits | Versión | Último commit | Papel real |
| --- | --- | --- | --- | --- |
| `desarrollo` | 212 | 2.21.0 | 2026-09-20 | **Integración activa.** Aquí se fusiona todo. |
| `main` | 38 | 2.16.0 | 2026-09-13 | Rama por defecto y disparador de release. **Cinco versiones por detrás.** |
| `arena/01a0b961-serenity-forum` | 211 | 2.21.0 | 2026-09-20 | Ronda de trabajo ya fusionada en `desarrollo` (PR #14, MERGED). |
| `ci/deps-cache` | 1 | — | 2026-09-13 | **Artefacto de máquina**, no código: bundle de 100 JARs + 38 de herramientas + JDK 21 portátil. La CI la excluye con `branches-ignore`. |
| `dependabot/*` (8) | 39 | — | 2026-09-13 | Propuestas abiertas, todas desde el mismo punto de `main`. |

### 6.2 Relación entre ramas

- `desarrollo` **no** contiene a `main` ni al revés: divergieron. `main` tiene 2 commits que
  no están en `desarrollo` —ambos merges (`Merge branch 'integracion'` y
  `Merge remote-tracking branch 'origin/desarrollo' into integracion`)— y `desarrollo` tiene
  176 que no están en `main`.
- `arena/01a0b961-serenity-forum` está **por detrás** de `desarrollo` en 1 commit (el propio
  merge) y por delante en 211: es la rama de la última ronda, ya integrada.
- Las 8 ramas `dependabot/*` salen exactamente del tip de `main` (`e77a98f`). Verificado con
  `git merge-base` en las ocho.

### 6.3 Los 8 pull requests abiertos de Dependabot

Todos con base `main` (2.16.0), no `desarrollo` (2.21.0):

| PR | Propuesta | Tipo |
| --- | --- | --- |
| #4 | Spring Boot `3.5.4 → 4.1.1` | **Mayor** |
| #5 | Checkstyle `10.12.4 → 14.1.0` | **Mayor** |
| #9 | `@angular/platform-browser-dynamic` `19.2.25 → 22.1.6` | **Mayor** |
| #10 | `@angular-devkit/build-angular` `19.2.27 → 22.1.8` | **Mayor** |
| #11 | `@angular/forms` `19.2.25 → 22.1.6` | **Mayor** |
| #6 | grupo `acciones` (2 actualizaciones de GitHub Actions) | Menor |
| #7 | grupo `resto` (2 actualizaciones npm) | Menor |
| #8 | `jsdom` `26.1.0 → 30.0.1` | **Mayor** |

**Causa raíz verificada:** `.github/dependabot.yml` declara cuatro ecosistemas
(`/apps/web-angular`, `/scripts/e2e`, `/apps/api-java`, `/`) y **ninguno lleva
`target-branch`**, así que Dependabot usa la rama por defecto. Las propuestas están
calculadas sobre un árbol cinco versiones viejo; cinco de las ocho son saltos mayores de
framework.

### 6.4 Etiquetas

24 etiquetas, de `v1.0.0` a `v2.16.0`. **Faltan `v2.17.0`, `v2.18.0`, `v2.19.0`, `v2.20.0`
y `v2.21.0`** —comprobado con `git rev-parse --verify refs/tags/vX` en las cinco.

La causa es estructural, no un descuido: `release.yml` solo etiqueta al recibir un push en
`main`, y esas cinco rondas viven en `desarrollo`. El propio comentario de cabecera del
workflow lo reconoce: «hasta ahora la etiqueta se creaba a mano (y de hecho las últimas
versiones se quedaron sin ella)».

### 6.5 Historial y evolución

280 commits alcanzables desde alguna referencia. La convención de mensajes se cumple:
asunto en castellano, en minúscula, describiendo el efecto («moderación: cualquier miembro
podía silenciar a cualquier otro»), con cuerpo que explica el qué, el por qué y la
verificación realizada.

Los últimos diez commits de `desarrollo` dibujan la fase actual: una **ronda de revisión
sistemática por módulos** (2.21.0), no de funcionalidad nueva.

```
0ff816b Merge branch 'arena/01a0b961-serenity-forum' into desarrollo
98f545c privacidad: las sanciones de cada miembro dejan de ser públicas
9fc6b9a auditor: el resumen concuerda en número
1dcc136 auditor: las salidas de build ya no se auditan
e7ab406 moderación: cualquier miembro podía silenciar a cualquier otro
ad73b6d versión: la ronda de revisión sistemática abre 2.21.0
756e7a8 desarrollo: la SPA se arranca en el host y el puerto que hagan falta
198258e seguridad y acceso: la revisión del módulo de autenticación, entera
2742eee api: sin compilar contra una API de Spring marcada para eliminación
54d75f3 auditoría técnica: el módulo sale de apps/, que no es una aplicación del producto
```

Los pull requests de funcionalidad (`arena/*`) siempre han ido contra `desarrollo` (#12,
#13, #14 MERGED; #3 MERGED). La única excepción histórica es #1, contra `main`, cuando
`desarrollo` aún no existía como flujo.

### 6.6 Ramas obsoletas o abandonadas

**Ninguna en el remoto.** El historial de `main` conserva fusiones desde una rama
`integracion` que ya no existe: era un paso intermedio del flujo antiguo, eliminado. No hay
ramas huérfanas. Las `dependabot/*` no están abandonadas —tienen PR abierto— pero sí
**desactualizadas**, que es distinto y se trata en el apartado 9.2.

---

## 7. Configuración, ejecución y despliegue

### 7.1 Requisitos

| Herramienta | Versión | Obligatoria |
| --- | --- | --- |
| Java (JDK) | 21 | Sí, para la API |
| Node.js | 22 | Sí, para la SPA |
| npm | ≥ 10 | Sí |
| Python | ≥ 3.10 | Sí, para `tools/` (8 `pyproject` lo declaran) |
| Maven | ≥ 3.9 | No: la vía offline la sustituye |
| Rust | 1.88.0 | No: solo `technical-audit-rs` |
| Zig / Ruff / ShellCheck | 0.14.1 / — / — | No: `make tools-setup` los trae |

`tools/doctor` comprueba todo esto de una vez.

### 7.2 Configuración

Un solo fichero: `apps/api-java/src/main/resources/application.yml`. Sin perfiles por
entorno más allá de `application-test.yml` para los tests.

| Clave | Valor por defecto | Comentario |
| --- | --- | --- |
| `spring.datasource.url` | `jdbc:h2:file:./data/serenity;MODE=LEGACY;AUTO_SERVER=FALSE` | `MODE=LEGACY` por compatibilidad |
| `spring.jpa.hibernate.ddl-auto` | `validate` | El esquema lo manda Flyway |
| `spring.jpa.open-in-view` | `false` | Correcto |
| `serenity.jwt.secret` | literal, **sobrescribible con `SERENITY_JWT_SECRET`** | Ver apartado 9.4 |
| `serenity.jwt.expiration-minutes` | 1440 (24 h) | «Recuérdame»: 30 días |
| `serenity.cors.allowed-origins` | `localhost:4200`, `127.0.0.1:4200`, `https://*.e2b.app` | Ver apartado 9.5 |
| `serenity.seed-demo-data` | `true` | Ver apartado 9.4 |
| `serenity.security.trusted-proxy-hops` | `0` | Ignora `X-Forwarded-For`. Correcto. |
| `serenity.security.login-attempts` / `login-window-minutes` | 8 / 15 | |
| `serenity.posting.*` | 5 / 60 / 30 / 120 / 10 por hora | Hilos / respuestas / muro / privados / denuncias |
| `server.error.include-message` | `always` | |

El YAML está comentado en castellano explicando el *por qué* de cada valor sensible —por
ejemplo, los tres problemas de creerse `X-Forwarded-For` sin proxy de confianza. Es
documentación de configuración bien hecha.

### 7.3 Build

**API — dos vías equivalentes:**

```bash
# Vía Maven (necesita Maven Central)
mvn -f apps/api-java/pom.xml verify -DskipTests     # Checkstyle corre en validate

# Vía offline (sin Maven Central)
scripts-agent-ai/bootstrap-deps.sh    # restaura JARs + JDK 21 desde ci/deps-cache
scripts-agent-ai/api-build.sh         # javac contra el bundle → target/classes
```

**SPA:**

```bash
cd apps/web-angular && npm ci && npm run build
```

Presupuestos en `angular.json`: initial 800 kB warning / 2 MB error; estilos por componente
20 kB / 40 kB. El build real está muy por debajo: **472,77 kB initial**.

**Módulo Rust:** `make audit-rs-build` (`AUDIT_RS_RELEASE=1` para release con LTO).

### 7.4 Ejecución

```bash
scripts-agent-ai/api-run.sh 8080                       # API
cd apps/web-angular && npm start              # SPA en :4200, proxifica /api
```

`make api-run` y `make web-start` hacen lo mismo con `PORT` / `WEB_PORT` / `WEB_HOST` /
`WEB_ALLOWED_HOSTS` parametrizables.

### 7.5 Tests

| Suite | Comando | Resultado |
| --- | --- | --- |
| API (286) | `make api-test` o `mvn test` | 0 fallos, 80,6 s |
| Checkstyle | `make api-checkstyle` | OK |
| SPA (408) | `make web-test` | 0 fallos |
| Lint SPA | `make web-lint` | Limpio |
| Herramientas (283) | `make tools-test` | 0 fallos |
| Ruff / ShellCheck | `make tools-lint` / `make lint-sh` | Limpios |
| Auditor estático | `make audit` | 0 errores, 1 aviso |
| Superficie API | `make api-surface` | 0 rotas |
| Módulo Rust | `make audit-rs-test` / `-lint` | OK |
| **Todo junto** | **`make check`** | **exit 0** |
| Con navegador | `make check-all` | Requiere API + SPA en marcha y Chrome |

Convención de los tests Java, declarada en `CONTRIBUTING.md` y respetada: cada prueba es
independiente del orden de ejecución; la CI la ejecuta sola y contra una base recién creada.

### 7.6 Despliegue

**Hay un despliegue de referencia en contenedores** (`deploy/`, desde 2.56.0): un
Dockerfile de la API (Maven oficial → jar extraído por capas con el modo `tools` de
Spring Boot → `eclipse-temurin:21-jre-noble`, usuario sin privilegios, volumen de
datos), otro de la SPA (Node 22 → `ng build` → `nginx:1.28-alpine` con proxy inverso
de `/api`, SSE sin búfer) y un `compose.yml` que los une con la base H2 en un volumen.
No hay manifiesto de Kubernetes ni infraestructura como código; con los dos
Dockerfile, cualquier orquestador los consume.

Lo que el despliegue apoya en configuración:

- Perfil `prod` (`application-prod.yml`): exige `SERENITY_JWT_SECRET` y
  `SERENITY_PUBLIC_BASE_URL`, no siembra datos de demostración, CORS vacío.
- `SERENITY_SECURITY_TRUSTEDPROXYHOPS` (=`serenity.security.trusted-proxy-hops`) para
  leer la dirección del cliente a través de nginx; el compose lo fija en 1.
- `SERENITY_DB_URL/USERNAME/PASSWORD` para otra base de datos.
- **El primer registro de un foro vacío es el administrador** (`AuthService.register`,
  2.56.0): sin ello un despliegue sin semilla no tenía forma de crear tableros ni de
  cerrar el registro. La ventana se cierra con la primera fila y la pista de auditoría
  anota qué cuenta nació así.

Verificado sin Docker: arranque real de la API con solo las variables del contenedor
(37 migraciones sobre esquema vacío, `/api/health` 200, primer registro `ADMIN`,
segundo `MEMBER`, cuentas relacionadas por `X-Forwarded-For` con un salto), build de
la SPA en `dist/web/browser`, sintaxis de nginx/Dockerfile/compose y existencia de las
etiquetas base. **Pendiente**: `docker build` y `compose up` reales (véase
`deploy/README.md`).

---

## 8. Dependencias e integraciones

### 8.1 Internas

Descritas en el apartado 5.1. Resumen: `common` es la base de todo el backend;
`observability` es transversal; `moderation` es el que más dominios atraviesa; en el
frontend, `core/forum-api.service.ts` es el embudo único de las llamadas HTTP.

### 8.2 Externas — producción

**Backend:** 7 dependencias declaradas, todas del ecosistema Spring/Java estándar, todas
gestionadas por el BOM de Spring Boot 3.5.4. Cero librerías de terceros para seguridad,
JWT, límites o TOTP.

**Frontend:** 7 dependencias, todas del stack Angular. Cero fuera de él.

**Módulo Rust:** cero crates. Solo `std` + `libsqlite3` del sistema por FFI.

**Herramientas:** cero dependencias de ejecución (solo biblioteca estándar de Python y de
Zig).

Esta austeridad es deliberada y está escrita como regla (R27 en la hoja de ruta: «cero
dependencias nuevas sin justificación de seguridad/escalabilidad»). Es una de las mayores
fortalezas del proyecto a largo plazo.

### 8.3 Externas — desarrollo y CI

Jest 30, jest-preset-angular 15, jsdom 26, ESLint 9, angular-eslint 19, typescript-eslint 8,
TypeScript 5.7, Puppeteer 25. Todo fijado por `package-lock.json` e instalado con `npm ci`.

La política sobre los avisos de `npm audit` está en `.deps-audit.json`: umbral `high`,
revisión global antes de `2027-06-30` y, desde la 2.182.0, **ninguna excepción npm**: los
avisos de la cadena de compilación se corrigen con `npm audit fix` y, cuando el CLI de Angular
fija una versión vulnerable (vite 8.3.0 en `@angular/build` 22.2.4), con un `overrides` en
`package.json`. Las excepciones que quedan son las dos de Spring MVC 6.2 (no aplican; ADR 0022).

Estado del informe en el momento de la auditoría: **45 avisos (1 crítico, 23 altos, 19
moderados, 2 bajos), los 45 aceptados**.

### 8.4 APIs o servicios externos en tiempo de ejecución

**Ninguno.** El foro no llama a ningún servicio externo: no hay pasarela de pago, ni
proveedor de correo, ni OAuth de terceros, ni CDN, ni analítica. La autenticación es
propia, el correo no se envía (los correos de las cuentas semilla son ficticios,
`@serenity.local`), y la detección de país para los recursos de ayuda se hace por zona
horaria del navegador, no por geolocalización externa.

Es una propiedad arquitectónica relevante: **la superficie de fallo externa es cero**.

### 8.5 Bases de datos

| Base | Dónde | Qué guarda |
| --- | --- | --- |
| H2 embebida en fichero | `apps/api-java/data/serenity.mv.db` | Todo el estado del foro. 45 tablas + 22 sombra. |
| H2 en memoria | tests | Cada suite arranca limpia. |
| SQLite | `technical-audit-rs` | Solo telemetría técnica. Proceso y credenciales propios. |

Las dos primeras son la misma tecnología; la tercera está deliberadamente separada y la
aplicación no puede leerla.

### 8.6 Cómo se consiguen las dependencias sin red general

Esto es inusual y está bien resuelto. El proyecto sobrevive sin Maven Central:

| Vía | Origen | Qué trae |
| --- | --- | --- |
| `scripts-agent-ai/bootstrap-deps.sh` | rama `ci/deps-cache` del propio repo | 100 JARs de libs + 38 de herramientas + JDK 21 portátil |
| `scripts-agent-ai/bootstrap-tools.sh` | PyPI | `ziglang`, `ruff`, `shellcheck-py` en un entorno aislado |
| `scripts-agent-ai/bootstrap-rust.sh` | registro de npm | rustc, cargo, rust-std, rustfmt, clippy 1.88.0 |

Ninguno contamina el repositorio: el bundle va a `~/.m2/serenity` y `~/tools/`, fuera del
árbol de Git.

---

## 9. Problemas y deuda técnica detectada

Ordenado por impacto sobre el trabajo futuro. Cada hallazgo lleva su evidencia.

### 9.0 La CI no se está ejecutando: bloqueo de facturación en la cuenta — **urgente**

> Añadido tras la publicación inicial de este informe: es el primer hallazgo que se
> obtuvo observando una ejecución real de la CI, y por eso estaba en el apartado 11 como
> «no observado». Ya está observado.

Todas las ejecuciones recientes de `ci.yml` fallan en **todas** las ramas, y no por el
código:

```
failure: The job was not started because recent account payments have failed or your
         spending limit needs to be increased. Please check the 'Billing & plans'
         section in your settings
```

Evidencia de que el trabajo no llega a empezar:

| Señal | Valor observado |
| --- | --- |
| `runner_name` | vacío — no se asignó ningún runner |
| `steps` ejecutados | **0** en los 14 trabajos |
| Duración | 3 segundos (13:20:12 → 13:20:15) |

Y de que no lo causa ningún cambio concreto: la misma anotación aparece en la ejecución de
`desarrollo` de las **11:25**, anterior al push que destapó esto (13:20), y en las siete
ejecuciones previas de `arena/01a0b961-serenity-forum`.

**Consecuencias:**

- La insignia de CI del `README` está en rojo por una causa ajena al código.
- Los 13 estados de verificación no están protegiendo nada ahora mismo.
- Toda la garantía de calidad descansa en que quien desarrolla ejecute `make check` a mano.
  **En este caso funcionó:** reproduce localmente todas las verificaciones de la CI salvo el
  E2E, y termina en verde — es la única razón por la que el estado real del código es
  conocido.

**Prioridad:** la más alta de este informe, y no requiere tocar una línea. Es un ajuste en
*Billing & plans* de la cuenta de GitHub. Mientras no se resuelva, cualquier
reestructuración se hará sin red.

> **Actualización 2026-09-22.** A petición del propietario, los tres flujos se han dejado
> solo con `workflow_dispatch` ([ADR 0009](adr/0009-actions-desactivado-verificacion-local.md)):
> los pushes ya no generan ejecuciones rojas al nacer, los trabajos siguen definidos y la
> puerta de calidad es `make check` en local, con el resultado anotado en cada entrada del
> CHANGELOG. Reactivar la CI es restaurar los disparadores comentados en cada cabecera.

### 9.1 El módulo Rust no tiene cobertura en la CI — **el más relevante de los que sí requieren código**

**Evidencia:** `grep -rn "audit-rs\|technical-audit-rs\|bootstrap-rust\|AUDIT_RS" .github/`
devuelve **cero resultados**.

El comentario del `Makefile` (línea 96) afirma: «con `AUDIT_RS_STRICT=1` fallan, que es lo
que hace la CI». No es cierto: `ci.yml` no invoca `audit-rs-build`, `audit-rs-test` ni
`audit-rs-lint`.

**Alcance:** **1.203 líneas de Rust** —incluido el único `unsafe` del proyecto, el FFI con
`libsqlite3` en `src/db`— que solo se verifican cuando alguien los ejecuta a mano. En esta
auditoría se ejecutaron y pasaron (Clippy `-D warnings`, `rustfmt --check`, tests), pero
nada impide que el próximo cambio los rompa en silencio.

**Antes de reestructurar:** decidir si el módulo entra en la CI o si se acepta que está
fuera de ella y se corrige el comentario del `Makefile`. Las dos opciones son defendibles;
lo que no lo es es la discrepancia actual.

### 9.2 Ocho PRs de Dependabot calculados sobre una rama cinco versiones vieja

**Evidencia:** los ocho salen del tip de `main` (`git merge-base` = `e77a98f` en los ocho),
que está en 2.16.0. `dependabot.yml` no declara `target-branch` en ninguno de sus cuatro
ecosistemas.

Cinco de las ocho propuestas son **saltos mayores**: Spring Boot 3.5.4→4.1.1, Checkstyle
10.12.4→14.1.0, y tres paquetes de Angular 19.2→22.1. Fusionarlas tal cual sobre `main` no
reflejaría el estado real del código.

**Antes de reestructurar:** fijar `target-branch: desarrollo` en `dependabot.yml` (o
decidir conscientemente que las dependencias solo se mueven en `main`), y cerrar o
regenerar las ocho propuestas. Un salto mayor de Spring Boot y otro de Angular son
proyectos en sí mismos, no un merge.

### 9.3 `main` cinco versiones por detrás y cinco etiquetas sin crear

**Evidencia:** `main` declara 2.16.0 en `package.json`/`pom.xml`; `desarrollo`, 2.21.0. Las
etiquetas se detienen en `v2.16.0`; `v2.17.0`–`v2.21.0` no existen (verificado con
`git rev-parse --verify` en las cinco).

`release.yml` automatizó el etiquetado, pero solo se dispara con push en `main`. Mientras
`desarrollo` no se fusione, el historial de releases no cuenta nada de las cinco últimas
rondas —que incluyen cambios de seguridad relevantes, según el `CHANGELOG`.

**Antes de reestructurar:** es el momento natural de fusionar `desarrollo` → `main` y dejar
que `release.yml` cree las cinco etiquetas. Hacerlo *después* de una reestructuración grande
mezclaría dos cambios en el mismo hito.

### 9.4 Dos valores por defecto pensados para desarrollo, activos por defecto

Ambos en `application.yml`, ambos sobrescribibles, ninguno sobrescrito por defecto:

1. **`serenity.jwt.secret`** tiene un literal de respaldo
   (`Y2hhbmdlLW1lLWluLXByb2R1Y3Rpb24t…`, que decodifica a «change-me-in-production-…»).
   Si se despliega sin definir `SERENITY_JWT_SECRET`, cualquiera puede firmar sesiones.
2. **`serenity.seed-demo-data: true`** crea seis cuentas con la contraseña literal
   `Serenidad2026` (incluidas `admin` y `EquipoSerenidad`).

Ninguno es un bug: son valores correctos para desarrollo local, que es lo que el proyecto
declara ser. Desde entonces: `application-prod.yml` elimina ambos; `SigningKeyGuard` (S-66,
v2.164.0) aborta el arranque con `prod` o `postgres` si la clave es la de desarrollo;
`application-postgres.yml` apaga la semilla salvo `SERENITY_SEED_DEMO_DATA=true` y
`DemoSeedPolicy` (S-68, v2.165.0) la ignora siempre con `prod` activo.

### 9.5 `https://*.e2b.app` en los orígenes CORS por defecto

**Evidencia:** `application.yml`, línea 43.

Es un comodín para el dominio de previsualización del entorno de desarrollo, y el
comentario lo explica. El riesgo es que viaje a producción sin que nadie lo revise:
cualquier subdominio de `e2b.app` podría hacer peticiones autenticadas contra la API.

**No hay ningún test que cubra la configuración de CORS** —verificado:
`grep -rln "e2b.app\|allowedOrigins\|allowed-origins" apps/api-java/src/test/` no devuelve
nada.

**Antes de reestructurar:** moverlo a una variable de entorno o cubrirlo con un test.

### 9.6 Documentación desactualizada respecto al código

Contrastada línea por línea contra el código real. Cuantificada:

| Documento | Afirma | Real | Estado |
| --- | --- | --- | --- |
| `docs/SCHEMA.md` | 32 migraciones, última V32 | 33, V33 | **Rancio.** Regenerarlo cambia exactamente 1 línea. |
| `docs/ARCHITECTURE.md:16` | «migraciones V1–V32» | V1–V33 | Rancio |
| `docs/ARCHITECTURE.md:270` | 122 tests Java | 286 | Rancio |
| `docs/ARCHITECTURE.md:271` | 90 tests Jest | 408 | Rancio |
| `docs/ROADMAP.md:14` | 373 tests Jest | 408 | Rancio |
| `docs/BUNDLE-AUDIT.md` | initial 447 kB / 121 kB | 472,77 kB / 128,15 kB | Autodeclarado «v2.4.6» |
| `docs/BUNDLE-AUDIT.md` | 51 ficheros JS, ~960 kB | 55 ficheros, 1.007 kB | Ídem |
| `docs/BUNDLE-AUDIT.md` | `moderation` 50,3 kB | 83,88 kB | Ídem |
| `tools/README.md` | tabla de 8 herramientas | hay 9 | Falta `api-surface-map` |
| `README.md` | 9 hallazgos distintos | — | **Corregidos en esta auditoría** |

Los nueve hallazgos del `README.md`, ya arreglados: `cd ARENA-AI` en vez de
`cd serenity-forum`; «122 tests» y «125 pruebas» en dos sitios distintos (ni siquiera
coincidían entre sí); «25 migraciones»; 4 de las 6 cuentas de demostración; 3–4 de las 9
herramientas; 24 de los 32 paquetes Java; ausencia total de `technical-audit-rs`;
`CONTRIBUTING.md` listado dentro de `.github/` cuando vive en la raíz; y la tabla de estados
de CI incompleta.

**Lo importante no es la lista, es la causa:** ninguna puerta de CI comprueba que los
documentos concuerden con el código. `schema-map check` valida *anomalías estructurales*
del esquema —devuelve «El esquema no muestra anomalías estructurales», exit 0— pero **no
compara contra `docs/SCHEMA.md`**. Una herramienta que ya genera el documento podría
comprobar que está al día; hoy no lo hace.

### 9.7 `tools/doctor` no conoce el JDK que instala el propio proyecto

**Evidencia:** con el bundle restaurado en `~/tools/jdk21` pero fuera del `PATH`:

```
✘ java: `java` no existe o no responde
Veredicto: Hay problemas que arreglar antes de seguir.
```

Con `PATH="$HOME/tools/jdk21/bin:$PATH"`:

```
✔ java: Java 21 presente
Veredicto: Todo en orden; las notas informativas son solo contexto.
```

`scripts-agent-ai/lib.sh` sí conoce esa ruta (`JDK_DIR="${SERENITY_JDK:-$HOME/tools/jdk21}"`) y los
`scripts-agent-ai/api-*.sh` la usan. `tools/doctor/src/serenity_doctor/checks.py:49` solo ejecuta `["java", "-version"]`.

Es un falso negativo en la herramienta cuyo trabajo es diagnosticar el entorno, justo en el
escenario que el propio proyecto define como vía de escape. Arreglo pequeño: consultar
`SERENITY_JDK` / `~/tools/jdk21` antes de dar el hallazgo.

### 9.8 Ficheros que superan el presupuesto de tamaño

El presupuesto es `max-file-lines = 1000`. Estado real:

| Fichero | Líneas | Situación |
| --- | --- | --- |
| `features/profile/profile.component.scss` | 1.223 | **Exento** en `.guard`, con motivo y plan de troceado (F6) |
| `features/admin/admin.component.html` | 1.039 | **Aviso activo** — el único hallazgo de `make audit` |
| `features/admin/admin.component.scss` | 998 | Al límite |
| `features/profile/profile.component.ts` | 988 | Al límite |
| `features/admin/admin.component.ts` | 974 | Al límite |
| `features/moderation/moderation.component.ts` | 930 | Al límite |
| `features/thread/thread.component.ts` | 915 | Al límite |

Cuatro ficheros están a menos de 90 líneas del techo. El presupuesto solo puede bajar
(según `.guard`), así que cualquier crecimiento de esas pantallas obliga a trocearlas o a
renegociar el techo en un diff visible.

En el backend no hay ningún fichero cerca del límite: el mayor de todo el Java es
`moderation/ModerationController.java` con **454 líneas**, y el mayor de los 346 ficheros de
producción no llega a la mitad del techo. El fichero más grande del repositorio entre los
auditados por esa regla es el `db/mod.rs` del módulo Rust, con 802 líneas —también por
debajo.

### 9.9 Ocho endpoints del backend sin consumidor en el frontend

`make api-surface` los lista como informativos (no fallan). Analizados uno a uno:

| Endpoint | Por qué no tiene consumidor |
| --- | --- |
| `GET /api/notifications/stream` | **Falso positivo.** El front lo consume con `EventSource`, que la herramienta no ve; sí consume `POST /api/notifications/stream-ticket`. |
| `GET /api/health` | Para monitorización externa. La hoja de ruta lo marca «✅ parcial». |
| `PUT /api/tags/{}` | Renombrar etiqueta. La hoja de ruta lo tiene como ⏳ («fusión de etiquetas desde moderación»). |
| `GET /api/moderation/warnings` | Lista de avisos sin pantalla propia. |
| `GET /api/admin/audit/actions`, `GET /api/admin/audit/export` | Facetas de la consola de auditoría. |
| `DELETE /api/admin/users/{}` | Baja de cuenta desde administración. |
| `DELETE /api/moderation/users/{}/isolate/{}` | Levantar aislamiento. |
| `GET /api/members/online` | Desde 2.57.0 la SPA lee `GET /api/presence/online` (misma fuente, con totales). Se conserva como ruta pública documentada, sin lógica propia: delega en `PresenceService`. |

**No son código muerto:** son capacidad del backend por delante de la interfaz, y tres
están reconocidos como pendientes en la hoja de ruta. Conviene saberlo para no
«limpiarlos» durante una reestructuración.

### 9.10 Deuda de código: esencialmente cero

Comprobado de forma independiente del auditor, sobre los 783 ficheros de código rastreados
por Git:

```
grep -nE "(^|[^A-Za-z])(TODO|FIXME|XXX)([^A-Za-z]|$)"
```

Tres coincidencias, ninguna es deuda real:

1. `settings.component.ts:282` — la palabra «TODO» en prosa castellana dentro de un
   comentario («el servidor gira la versión del token y TODO muere»).
2. y 3. `tools/guard/fixtures/sample/.../Deuda.java` — datos de prueba del propio auditor,
   excluidos por `ignore = tools/guard/fixtures/**` en `.guard`.

El presupuesto `budget.todo-budget = 0` se cumple de verdad. Tampoco hay salida de
depuración, pruebas enfocadas, secretos ni credenciales literales: `make audit` devuelve
**0 errores**.

### 9.11 Duplicidades

No se detectó duplicación estructural. Lo que sí hay es **concentración**:
`core/forum-api.service.ts` (837 líneas) acumula toda la superficie HTTP del frontend, y
`ModerationController` (40 endpoints) acumula buena parte de la del backend. No es
duplicación, pero son los dos puntos donde cualquier cambio se hace grande.

### 9.12 Riesgos técnicos a vigilar

| Riesgo | Por qué |
| --- | --- |
| **H2 como base de producción** | `MODE=LEGACY` es un modo de compatibilidad. El perfil Postgres está ⏳ en la hoja de ruta (F5). |
| **Limitadores en memoria** | No sobreviven a un reinicio y no se comparten entre instancias. Correcto para un despliegue único; bloquea el escalado horizontal. |
| **`AUTO_SERVER=FALSE`** | Un solo proceso puede abrir la base. Coherente con el monolito, pero impide tareas en segundo plano separadas. |
| **Spring Boot 4.1 y Angular 22 en el horizonte** | Dos saltos mayores simultáneos pendientes de Dependabot. Cuanto más se aplacen, más caros. |
| **Un solo revisor en CODEOWNERS** | `* @Sergiio12` en todo el repositorio. Es un proyecto de una persona y es coherente, pero es un punto único. |

---

## 10. Conclusiones

### Estado actual

**El proyecto está en buen estado técnico y es verificable de punta a punta.** No es una
afirmación de impresión: `make check` termina en verde con exit 0 ejecutando de verdad 286
tests de integración Java sobre H2, 408 tests de la SPA, 283 tests de herramientas, el
build de producción, cuatro linters distintos, el auditor estático, el cruce de superficie
API y la suite completa del módulo Rust.

La disciplina de ingeniería es superior a la media: decisiones documentadas en 7 ADRs,
política escrita en ficheros de datos revisables, herramientas propias con sus propias
pruebas, cero dependencias superfluas, cero marcas de deuda, y comentarios que explican el
por qué en lugar de narrar el qué.

### Principales observaciones

1. **La deuda real no está en el código, está en la coherencia.** Documentación que se quedó
   cinco versiones atrás, un comentario del `Makefile` que describe una CI que no existe, y
   una herramienta de diagnóstico que no conoce el JDK del propio proyecto. Todo barato de
   arreglar; nada urgente; todo molesto si se arrastra.

2. **Hay un hueco de verificación real:** 1.203 líneas de Rust —con el único `unsafe` del
   proyecto— fuera de la CI. Es el único hallazgo que puede degradarse en silencio.

3. **El gobierno de ramas está a medio cerrar.** `desarrollo` avanza, `main` no, las
   etiquetas no se crean, y Dependabot propone saltos mayores contra el árbol viejo. Es el
   efecto secundario de un flujo de trabajo que cambió (de `integracion` a `desarrollo`)
   sin actualizar todo lo que dependía de él.

4. **La austeridad de dependencias es el mayor activo a largo plazo** y a la vez lo que hará
   caros los dos saltos mayores pendientes: al no haber librerías intermedias, una rotura de
   Spring Boot 4 o Angular 22 se nota directamente en el código propio.

### Qué tener en cuenta antes de iniciar la reestructuración

**Recomendaciones de secuencia, no de arquitectura:**

0. **Arreglar la facturación de la cuenta de GitHub.** No es código y es lo primero: ahora
   mismo la CI no se ejecuta en ninguna rama (apartado 9.0) y cualquier reestructuración se
   haría sin la red de seguridad que el propio proyecto considera obligatoria.
1. **Cerrar primero el ciclo de release.** Fusionar `desarrollo` → `main` y dejar que
   `release.yml` cree `v2.17.0`–`v2.21.0`. Reestructurar sobre una base sin etiquetar
   complica mucho revertir.
2. **Resolver el hueco de CI de `audit-rs`** antes de tocar el módulo, o aceptar
   explícitamente que está fuera y corregir el comentario del `Makefile`.
3. **Decidir el destino de los 8 PRs de Dependabot** antes, no durante. Una
   reestructuración y un salto mayor de framework en paralelo es la combinación más cara
   posible de diagnosticar.
4. **Regenerar `docs/SCHEMA.md`** y actualizar las cifras de `ARCHITECTURE.md`,
   `ROADMAP.md`, `BUNDLE-AUDIT.md` y `tools/README.md`. Si la reestructuración va a mover
   paquetes, tener la documentación correcta *antes* ahorra tener que rehacerla dos veces.
5. **Considerar una puerta que compare documentación y código.** `tools/schema-map` ya
   genera `SCHEMA.md`; añadirle un modo `--check-up-to-date` convertiría la causa raíz del
   apartado 9.6 en un estado de CI. Es la única medida que evita que esto vuelva a pasar.

**Restricciones que la reestructuración debe respetar** (son reglas explícitas del
proyecto, no opiniones de esta auditoría):

- Dos apps en `apps/`, paquetes por dominio, DTOs explícitos, migraciones inmutables
  (`docs/ARCHITECTURE.md`).
- Cero dependencias nuevas sin justificación de seguridad o escalabilidad (R27).
- Cada funcionalidad llega con tests, CHANGELOG y versión SemVer nueva por push.
- Estética serena, sin emojis en la interfaz: iconos SVG propios.
- Un directorio nuevo en `apps/` o `tools/` entra con su README, sus pruebas y su entrada
  en la CI, en el mismo commit.
- Los presupuestos de `.guard` solo pueden bajar.

**Puntos sensibles al cambio** —donde una reestructuración tiene más probabilidades de
romper algo sin que se note:

- `common/` — de él depende todo el backend.
- El orden de filtros en `SecurityConfig` — cambiarlo cambia el comportamiento de seguridad.
- `core/forum-api.service.ts` — embudo único de las llamadas HTTP; sus specs de contrato son
  lo que detecta un renombrado silencioso.
- `RestExceptionHandler` ↔ `SystemLogService` — el manejo de errores escribe en el diario.
- Las 33 migraciones — son inmutables; cualquier cambio de esquema es una `V34`.

---

## 11. Qué no se pudo verificar

Por honestidad sobre los límites de esta auditoría:

| Área | Estado | Motivo |
| --- | --- | --- |
| **Suite E2E con navegador real** | **No ejecutada** | No hay Chrome en el entorno y la descarga está bloqueada (`Client network socket disconnected before secure TLS connection was established`). Los 11 flujos de `scripts/e2e/suite.js` se leyeron, no se ejecutaron. Los cubre la CI. |
| **La CI en GitHub Actions** | **Observada solo al final** | Se analizó `ci.yml` como texto y se reprodujeron localmente todas sus verificaciones excepto el E2E. Al publicar la rama se inspeccionó por primera vez una ejecución real: **no llega a empezar** por un bloqueo de facturación de la cuenta. Ver apartado 9.0. |
| **Comportamiento en producción** | **No evaluado** | No hay entorno de producción accesible ni pipeline de despliegue que auditar. |
| **Rendimiento y carga** | **No medido** | Fuera del alcance: no se hizo ninguna prueba de carga ni se midieron latencias. |
| **Los 8 PRs de Dependabot** | **No probados** | Se identificó su base y su contenido. No se fusionó ninguno ni se comprobó que compilen. |
| **Verificación visual de la interfaz** | **No realizada** | Derivado de la ausencia de navegador. `CONTRIBUTING.md` exige captura de evidencia para cambios de interfaz; esta auditoría no cambia la interfaz, pero cualquier cambio futuro la necesitará. |
| **Cobertura de código** | **No medida** | No hay JaCoCo ni informe de cobertura configurado (la hoja de ruta lo marca 💡, idea a estudiar). Los recuentos de esta auditoría son de *tests ejecutados*, no de cobertura. |

Todo lo demás —cifras, recuentos, resultados de pruebas, estado de ramas y etiquetas, y
cada discrepancia documentada— se obtuvo ejecutando el código o consultando el remoto, y es
reproducible con los comandos que se citan en cada apartado.

---

*Auditoría realizada el 2026-09-20 sobre `desarrollo` @ `0ff816b`. Versión del código
auditado: 2.21.0.*

---

## 12. Qué se analizó y no se eliminó

La ronda de limpieza buscó candidatos en siete frentes y solo tres dieron fruto. Se
documenta el resto porque un inventario de lo que **no** se tocó vale tanto como el de lo
que se borró: evita volver a plantearlo y, sobre todo, evita que alguien borre algo vivo
creyéndolo muerto.

### 12.1 Los `tools/` no se solapan entre sí

Se buscó solapamiento real, no parecido superficial. El candidato más plausible era
`journal-inspector` frente a `audit-viewer`, que a primera vista hacen lo mismo.

> **Actualizado tras la auditoría.** Esa comparación caducó. En 2.22.0 la observabilidad
> técnica salió de `apps/`, en 2.23.0 `event_journal` se borró con V35 y con él la copia
> de seguridad de los incidentes técnicos. `journal-inspector` leía esa tabla y llamaba a
> `/api/system/events` y `/api/system/logs`, que dejaron de existir: sus 42 casos seguían
> en verde porque se ejercitan contra volcados NDJSON fijos, no contra la API, así que la
> suite no podía notar que la herramienta ya no tenía a qué conectarse. Se eliminó.
> Su función la cubre ahora `technical-audit-rs`, que es donde viven esos datos.
>
> Este apartado es el registro de por qué **no** conviene fusionar lo que queda, y sigue
> valiendo para las ocho herramientas actuales.

`audit-viewer` lee `audit_log` (V18): acciones sensibles —altas, accesos fallidos,
invitaciones, configuración, 2FA— y su propósito es exportar **redactado**, sin datos
personales, para un informe. Consume `GET /api/admin/audit` y `/api/admin/audit/export`,
que por eso aparecen como «sin consumidor» en `make api-surface`: su consumidor es una
herramienta de escritorio, no el navegador.

Las otras seis tampoco se solapan: `guard` audita el repositorio, `api-surface-map` cruza
frontend con backend, `deps-audit` aplica política sobre `npm audit`, `schema-map` reproduce
las migraciones, `doctor` diagnostica el entorno, `a11y-audit` mide contraste y `versioning`
cuadra la versión en cinco sitios. Cada una tiene su README, sus pruebas y su código de
salida.

**Sí hay un hueco, pero es de cableado, no de redundancia:** `schema-map`, `doctor`
y `a11y-audit` no tienen objetivo propio en el
`Makefile` ni estado en la CI; solo se ejercitan sus pruebas unitarias vía `make
tools-test`. `schema-map check` y `a11y-audit check` serían puertas naturales y no lo son.
Es trabajo por hacer, no peso que quitar.

### 12.2 Los ocho endpoints sin consumidor no son código muerto

`make api-surface` los lista como informativos. Analizados uno a uno en §9.9: uno es un
falso positivo (el SSE se abre con `EventSource`, que la herramienta no ve), uno es para
monitorización externa, y el resto son capacidad del backend por delante de la interfaz —
tres de ellos reconocidos como pendientes en la hoja de ruta. Borrarlos eliminaría trabajo
ya hecho y probado.

### 12.3 `ClientAddressPolicy` parece muerto y es esencial

Es un `@Component` que **nadie inyecta**. Un análisis por referencias lo marca como
candidato perfecto. Pero su constructor tiene un efecto lateral:

```java
public ClientAddressPolicy(AppProperties properties) {
    ClientIp.trustProxyHops(properties.security().trustedProxyHops());
}
```

Sin él, `serenity.security.trusted-proxy-hops` nunca llegaría al resolutor de direcciones y
la configuración de proxy inverso dejaría de aplicarse **en silencio**. Es el caso que
justifica no borrar por recuento de referencias.

### 12.4 Lo demás se comprobó y está limpio

| Frente | Método | Resultado |
| --- | --- | --- |
| Clases Java sin referencias | recuento sobre 346 clases | 37 candidatas; 31 son controladores y `@Configuration` que descubre el escaneo de Spring, 5 se descartaron leyéndolas. **1 muerta de verdad** (`PollOptionRepository`). |
| Repositorios sin inyectar | recuento sobre 45 | **1** de 45. |
| DTOs sin referencias | recuento cruzado Java + TS | **0**. |
| Ficheros `.ts` sin importar | recuento sobre 76 | **0** (`main.ts` es el punto de entrada). |
| Exportaciones TS sin usar | recuento incluyendo usos internos | **1** (`describeHttpError`). |
| Iconos del catálogo sin usar | recuento sobre 62 | **2** (`home`, `send`). Los otros 10 candidatos eran falsos positivos: reacciones, barra del editor y el `selector` del propio componente. |
| SCSS sin importar | recuento sobre 31 | **0**. |
| Assets huérfanos | búsqueda de referencias | **0** (`og-default.png` lo usan `index.html` y `SeoService`). |
| Scripts sin referenciar | recuento sobre 13 | **0**. |
| Objetivos del `Makefile` sin usar | recuento sobre 30 | **0**. |
| Artefactos de build en Git | `git ls-files` | **0** (`dist/`, `target/`, `node_modules/`, `zig-out/`, `__pycache__` y `*.egg-info` están ignorados). |
| Documentos sin referencias | recuento sobre 6 + 7 ADRs | **0**; todos enlazados y con propósito distinto. |
| Claves de `application.yml` sin leer | recuento sobre 43 | 8 candidatas, y las 8 son claves de Spring Boot que consume el framework, no el código propio. **0 muertas.** |
| Acciones de `.github/actions/` | búsqueda en los workflows | `setup-web` se usa 5 veces. **0 huérfanas.** |

La conclusión es la que importa: **el proyecto no tiene apenas peso muerto.** Un
repositorio con cero marcas de deuda, cero artefactos en Git y una sola clase muerta entre
346 no se limpia borrando cosas; se limpia quitando lo que se repite. De ahí que el grueso
de esta ronda haya sido de documentación, no de código.

### 12.5 Lo que queda pendiente de una decisión que no es técnica

Las **8 ramas `dependabot/*`** del remoto son candidatas obvias a eliminación: las ocho
salen del tip de `main` (2.16.0), cinco proponen saltos mayores y ninguna compila contra el
árbol real. Pero cada una tiene un pull request abierto, y borrar la rama cierra el PR —
entre ellos los de Spring Boot 3.5.4→4.1.1 y Angular 19.2→22.1, que son decisiones de
producto, no basura. Se dejan intactas a propósito. Ver §9.2.
