# Hoja de ruta — Serenity Forum

El plan de trabajo hacia «el mejor foro de su categoría»: un foro de salud
mental con la densidad funcional de XenForo, la calma estética de una
aplicación de bienestar y la ingeniería de un proyecto grande. Cada fase es
independiente; los items se marcan con su estado real.

Leyenda: ✅ hecho · 🔜 siguiente · ⏳ planificado · 💡 idea a estudiar

## F0 — Cimientos continuos (siempre activos)

| Item | Estado |
|---|---|
| CI en cada push: build backend+frontend, suite Java (525) + Jest (727), Checkstyle, ESLint, `make check` como puerta única | ✅ (Actions en pausa por facturación desde 2026-10; la puerta se ejecuta en local, ADR 0009) |
| Suite E2E navegable (`scripts/e2e`, 11 pasos) ejecutada en la CI | ✅ |
| E2E integrado en CI (arrancar API + SPA en el runner y ejecutar la suite) | ✅ v2.8.0 |
| Auditoría de bundle documentada y presupuestos de Angular vigilados | ✅ |
| Métricas del build (tiempo, tamaño initial, trozos perezosos) en el resumen del flujo y como artefacto JSON | ✅ v2.104.12 (`metricas_web.py`; el comentario en el PR no hace falta: el resumen del flujo se ve en la misma página) |
| Cobertura de tests visible | ✅ frontend (Jest, resumen del flujo + artefacto `cobertura-web`) · ✅ v2.107.0 backend (JaCoCo en `mvn test` y en la vía offline, artefacto `cobertura-api`, suelo líneas ≥ 85 % / ramas ≥ 65 %; ADR 0023) |

## F1 — Descubrimiento y contenido

| Item | Estado |
|---|---|
| Búsqueda por título, contenido, etiqueta y foro | ✅ v2.5.1 |
| Vacío de búsqueda con etiquetas populares | ✅ v2.5.1 |
| Búsqueda combinada: palabra clave dentro del contenido de un miembro (`?q=&author=`) | ✅ |
| «Marcar foro como leído» (desde la fila de la portada) y «marcar todo» en una llamada única (clásico XenForo) | ✅ |
| Contador «Nuevos» por foro en la portada (no solo punto leído/no leído) | ✅ v2.8.0 |
| Sinónimos de etiquetas y fusión de etiquetas desde moderación | ✅ v2.75.0: alias resolubles, migración de enlaces/vigilancias, deduplicación y consola de Administración |
| Filtro por foro dentro de resultados de búsqueda | ✅ ya existente: `category` en `/api/search`, selector agrupado por categorías y combinación con fecha/ámbito/orden |
| Índice de buscador propio (H2 + tabla invertida ligera, sin dependencias) | ✅ v2.109.0 (ADR 0025): `search_thread_terms`/`search_post_terms` mantenidas por un oyente de Hibernate antes del commit, analizador propio (acentos, plural, palabras vacías), todas las palabras + prefijo, relevancia por defecto, reconstrucción al arrancar y desde Administración |

## F2 — Comunidad y participación

| Item | Estado |
|---|---|
| Reacciones, menciones, citas multi, mejores respuestas, trofeos, seguimientos | ✅ |
| Miembros del mes / destacados por foro | ✅ v2.77.0: `/members/highlights` calcula el mes UTC global o por slug de foro hijo, con puntuación y desglose visibles |
| Agradecimientos («gracias» distintos del like, con contador propio) | ✅ v2.79.0: endpoint independiente, contador por mensaje, estado personal y notificación opcional |
| Calendario de eventos de la comunidad (quedadas, charlas abiertas) | ✅ v2.80.0: agenda mensual pública, gestión STAFF/ADMIN, cancelación y borrado lógico |
| Wiki ligera de recursos fijados por foro | ✅ v2.81.0: páginas de texto plano por foro, CRUD STAFF/ADMIN, fuentes externas y borrado lógico |

## F3 — Bienestar (la diferencia del foro)

| Item | Estado |
|---|---|
| Registro diario de ánimo con racha voluntaria y gráfico personal | ✅ v2.7.0 |
| Hilos guiados plantilla («mi semana», «lo que aprendí») al crear hilo | ✅ v2.8.0 |
| Modo calma: reduce animaciones y color para momentos de crisis | ✅ v2.7.0 |
| Identidad visual propia, concepto «Jardín»: tipografía autohospedada (Instrument Sans + Fraunces, OFL), radio hoja, superficies de papel, ilustraciones propias, fundido entre rutas; todo apagado por reduced-motion y modo calma | ✅ v2.120.0 (ADR 0032, `docs/DESIGN.md`, B-49) |
| Interfaz medida: alturas y radios de botones hermanos, objetivos ≥ 24 px, sin desbordes en móvil (`tools/ui-audit`) | ✅ v2.119.0 (U-01…U-12, `docs/UI-AUDIT-2026-10.md`, B-48) |
| Baja de cuenta autoservicio con plazo de reflexión de 14 días y borrado de datos personales (ADR 0018) | ✅ v2.102.0 |
| Encuestas anónimas (sin autor visible ni resultados por usuario) | ✅ construida de origen (V4__polls + PollService + poll-box); el estado ⏳ estaba desactualizado — verificada por `make api-surface` en rama arena/01a…: vote/close cruzan limpio front↔back |
| Recursos de ayuda filtrados por país del miembro | ✅ en dispositivo (rama arena/01a…): detección por zona horaria, selector manual recordado en localStorage; cuenta como extensión. v2.95.0: el país elegido manda en **todos** los avisos de crisis (pie, entrada, portada, tarjeta de apoyo, puerta de sanción, pista al responder) vía `HelpCountryService` + `app-crisis-line`; antes solo la página de ayuda cambiaba y el resto decía 024. v2.98.0: vía escrita (chat/SMS/mensajería oficial) por país en la tarjeta de apoyo y en la página de ayuda; el seed de un foro vacío remite a la página por países |
| Recordatorios amables («llevas 40 min leyendo: pausa») | ✅ en dispositivo (rama arena/01a…): la preferencia vive en localStorage; la sincronía con la cuenta queda como posible extensión |
| Pausa de bienestar: unos días sin campana ni contadores, reversible y sin perder nada | ✅ v2.96.0 (ADR 0016): `pauseDays` en Ajustes › Notificaciones (3/7/14/30), lo social se guarda sin empujar, los avisos del equipo llegan siempre |
| Señales de apoyo: detectar lenguaje de riesgo, acompañar al autor y avisar al equipo sin bloquear | ✅ v2.84.0 (ADR 0012): léxico curado por la administración, tarjeta de recursos, cola `Moderación › Señales` con revisión humana y retención de 180 días; denuncia «me preocupa esta persona» |
| Mis datos: el miembro descarga todo lo que escribió sin pedírselo a nadie | ✅ v2.85.0 (ADR 0013): `GET /members/me/export`, JSON con solo lo propio (privados: solo sus mensajes), 3 al día, secciones acotadas, rastro `data_exported`; botón en Ajustes › Privacidad |
| Fecha de nacimiento minimizada: la completa solo la ve su dueño; día-mes, edad e interruptor «Mostrar mi cumpleaños y mi edad» para el resto | ✅ v2.122.0 (S-06, ADR 0033, B-51) |
| Historial de miembro sin datos personales: `users_aud` ya no copia hash, secreto TOTP, correo, IP ni datos del perfil; V55 elimina las columnas | ✅ v2.123.0 (S-17, ADR 0034, B-52) |

## F4 — Plataforma y alcance

| Item | Estado |
|---|---|
| Meta tags SEO por página (description + Open Graph + twitter card, `og:type` article/profile y `og:url`) | ✅ |
| PWA instalable con lectura sin conexión de lo ya visitado | ✅ v2.73.0: manifiesto, iconos, service worker con caché pública network-first, fallback del shell y franja de estado/actualización; v2.74.0 conserva la última configuración pública y falla cerrado si nunca estuvo disponible |
| Notificaciones push web (además de SSE) | ✅ v2.74.0: endpoints autenticados, VAPID configurable, cifrado aes128gcm RFC 8291, cola posterior al commit, UI de activación y eventos push del service worker |
| Accesibilidad AA auditada: contraste **e indicador de foco** sellados por `tools/a11y-audit`; skip-link y Escape en modales ya vivían en la app ✅ (rama arena/01a…) | ✅ |
| Navegación por teclado verificada en las plantillas externas: `ng lint` cubre por fin `src/**/*.html` con `templateAccessibility`; 13 hallazgos corregidos (Escape en siete diálogos, `aria-controls` del buscador, `autofocus` fuera, menú «…» sin `stopPropagation`) | ✅ v2.104.1 |
| Internacionalización (español primero, inglés después) | ✅ fase 1 en v2.110.0: `I18nService` + pipe `t` con el español como clave, inglés en cascarón, entrada, portada, búsqueda, ajustes, ayuda, 404 y tiempos relativos (542 claves, 12/69 plantillas); selector en el pie y en Ajustes; `tools/i18n-map` como puerta (ADR 0026, B-42). Fase 2a (v2.111.0: foro, hilo, notificaciones…), 2b (v2.112.0: perfil, miembros, mensajes privados, eventos, recursos, clasificación, trofeos) y 2c (v2.113.0: consolas de administración y moderación, puerta de sanción): **62/62 plantillas, 1917 claves**, idioma del navegador por defecto (B-44). Textos del servidor (B-43, ADR 0027) en v2.114.0: `ProblemDetail`, validación y filtros responden según `Accept-Language` (300 claves, puerta `server-check`). Idioma de la cuenta (ADR 0028) en v2.115.0: `user_settings.lang` viaja con la sesión y los correos salen en el idioma del miembro. Notificaciones guardadas y *feeds* (B-45, ADR 0030) en v2.117.0: plantilla + argumentos en la fila, campana según `Accept-Language`, SSE/*push* según la cuenta; los registros de moderación se quedan en español como evidencia |
| Email resumen semanal opcional | ✅ v2.108.0: doble consentimiento por enlace firmado, texto plano solo con titulares públicos, baja de un clic sin sesión, SMTP apagado por defecto y envío programado acotado (ADR 0024, B-40) |

## F5 — Escala y operación

| Item | Estado |
|---|---|
| Presupuestos de bundle holgados y sin warnings | ✅ |
| Presupuesto de consultas por página: `QueryBudgetTest` (hilo, índice, perfil, búsqueda, consolas) y `ListingQueryBudgetTest` (bandeja, campana, calendario, recursos, cola de apoyo, avisos, etiqueta, seguidores, RSS) fijan el número de sentencias de cada listado | ✅ v2.97.0: diez listados que crecían por fila pasan a coste fijo (bandeja 88 → 8, campana 45 → 7, RSS 48 → 3) |
| Auditoría de bundle documentada (`docs/BUNDLE-AUDIT.md`) | ✅ |
| Despliegue en contenedores: Dockerfile de API y SPA, nginx con proxy a `/api` y `compose.yml` con H2 en volumen (`deploy/`) | ✅ 2.56.0 (pendiente de `docker build` real) |
| Primer administrador de un foro vacío: la primera cuenta registrada nace `ADMIN` | ✅ 2.56.0 |
| Perfil Postgres opcional (H2 por defecto, cero infraestructura) | ✅ v2.82.0: perfil `postgres`, migraciones V1–V45 adaptadas y override Docker con PostgreSQL 16 |
| Cache HTTP con ETag en listados públicos | ✅ 2.34.0: `ETag` débil + `304` en las lecturas anónimas (`PublicReadEtagFilter`), sobre la compresión de 2.33.0 |
| Avatares de perfil (almacenamiento local normalizado, límites de tamaño/píxeles y gestión en Ajustes; S3 compatible queda como evolución) | ✅ v2.78.0 |
| Especificación OpenAPI generada del controlador REST | ✅ v2.91.0: `GET /api/openapi.json` generado de los controladores (ADR 0015) |
| Copia y restauración de datos verificadas: volumen H2 + avatares (`deploy/data-backup.sh`) y PostgreSQL (`deploy/postgres-backup.sh`) | ✅ v2.99.0 |
| Framework al día, un salto mayor por ronda (ADR 0017): Angular 20.3 LTS | ✅ v2.100.0 |
| Angular 21.2 LTS (`jest-preset-angular` 16, `angular-eslint` 21; zona explícita en `app.config.ts`) | ✅ v2.101.0 |
| Angular 22.2 (actual) con TypeScript 6.0, `angular-eslint` 22; `?.` en plantillas con semántica JS; HttpClient sigue en XHR a propósito (ADR 0021) | ✅ v2.105.0 |
| Migración a zoneless como decisión propia (y, después, HttpClient con fetch) | ⏳ |
| Backend en el último parche de su línea de Spring Boot, con sus jars vigilados por la misma política que npm (`check-maven` sobre la GitHub Advisory Database, ADR 0022) | ✅ v2.106.0: 3.5.16 + Tomcat 10.1.61, Jackson 2.21.7, pgjdbc 42.7.14; job `Avisos Maven`; auditoría en `docs/security/AUDITORIA-2026-10.md` |
| Spring Boot 4.x (salto mayor: Framework 7, Security 7, Hibernate 7, Jackson 3), ronda propia con la CI activa (B-38) | ⏳ fase 0 en v2.116.0 (ADR 0029): inventario medido en `docs/BOOT4-MIGRACION.md`, puerta `make boot4-readiness`, `spring-security-test` fuera; fase 1 espera un paquete de dependencias 4.x verificable |
| Endpoint de salud/versión para monitorización externa | ✅ v2.76.0: `/api/health` aporta liveness/versión y `/api/health/ready` comprueba conexión de base de datos sin filtrar detalles |
| Auditoría de seguridad completa (S-01…S-15): dependencias al último parche con CVE verificadas, BCrypt 12 con recálculo, lista de 13 304 contraseñas comunes, cabeceras COOP/CORP, `limit_req` y `server_tokens off` en nginx, contenedores sin privilegios y de solo lectura, `security.txt` | ✅ v2.118.x–2.119.0 (`docs/security/AUDITORIA-2026-10.md`, ADR 0031) |
| Cobertura backend medida y con suelo (JaCoCo) | ✅ v2.107.0 (B-39, ADR 0023) |
| Índice de búsqueda propio (tabla invertida, sin dependencias) | ✅ v2.109.0 (B-41, ADR 0025) |
| Verificación de las migraciones PostgreSQL sin Docker (`make postgres-migrate`) | ✅ v2.118.0 (B-46) |
| Iconos PWA/OG con la forma hoja de la identidad; capturas de referencia versionadas | 💡 |
| Aviso al entrar para quien conserva una contraseña de la lista de comunes o con su identidad dentro (campaña amable, sin expulsar) | ✅ v2.121.0 (S-16, B-50) |

## Convenciones que no negociamos

- Dos apps (`apps/web-angular/`, `apps/api-java/`), paquetes por dominio, DTOs explícitos,
  migraciones inmutables: ver `docs/ARCHITECTURE.md`.
- Cero dependencias nuevas sin justificación de seguridad/escalabilidad (R27).
- Cada funcionalidad llega con tests, capturas verificadas, CHANGELOG y
  versión SemVer nueva por push.
- Estética serena, sin emojis en la interfaz: iconos SVG propios.
