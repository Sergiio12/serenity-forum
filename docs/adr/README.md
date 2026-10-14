# Registro de decisiones de arquitectura (ADR)

Cada decisión estructural del proyecto se escribe una vez, con su contexto, sus
alternativas y sus consecuencias. El objetivo es que dentro de dos años se pueda saber
**por qué** el repositorio tiene la forma que tiene sin tener que reconstruir la
conversación que lo decidió.

Formato: [Architecture Decision Records](https://adr.github.io/) en Markdown, una
decisión por fichero, numeradas y **nunca reescritas**: si una decisión cambia, se añade
un ADR nuevo que la sustituye y se marca el anterior como reemplazado.

| # | Decisión | Estado |
| - | -------- | ------ |
| [0001](0001-estructura-del-monorepo.md) | Estructura del monorepo y nombres de directorio (`apps/` + `tools/`) | aceptada |
| [0002](0002-lenguajes-de-las-herramientas.md) | Lenguajes de las herramientas propias (Python y Zig; Rust aplazado, C/C++ descartado) | aceptada |
| [0003](0003-licencia-agpl.md) | Licencia AGPL-3.0 | aceptada |
| [0004](0004-estados-de-ci.md) | Estados de verificación de la CI y política de dependencias | aceptada |
| [0005](0005-ci-cache-artefactos-y-gobierno.md) | Abaratar y ampliar la verificación: cachés, artefactos y gobierno (complementa 0004) | aceptada |
| [0006](0006-auditoria-de-registros-y-borrado-logico.md) | Auditoría de registros y borrado lógico (43 tablas con pista, nada sale físicamente) | aceptada |
| [0007](0007-identidad-externa-indescifrable-y-observabilidad.md) | Claves públicas en las URL, diario de eventos único con retención y franja de roles ADMIN/todo·STAFF/no-confidencial | aceptada |
| [0008](0008-backend-mysql-opcional.md) | Backend MySQL opcional del módulo de auditoría, con el cliente del protocolo escrito en la propia crate | aceptada (cliente verificado; almacén pendiente) |
| [0009](0009-actions-desactivado-verificacion-local.md) | GitHub Actions en pausa (solo `workflow_dispatch`); la puerta de calidad es `make check` en local hasta que se reactive | aceptada |
| [0010](0010-avatares-normalizados-en-almacen-local.md) | Avatares normalizados a JPEG en almacenamiento local, con clave opaca en la base y evolución futura a S3 | aceptada |
| [0011](0011-agradecimientos-independientes-de-reacciones.md) | Agradecimientos independientes del sistema de reacciones, con contador propio por mensaje | aceptada |
| [0012](0012-senales-de-apoyo-sin-bloqueo.md) | Señales de apoyo: detección por léxico que nunca bloquea, tarjeta de recursos para el autor, cola revisada por personas, sin copia del texto y con retención | aceptada |
| [0013](0013-exportacion-de-datos-propios.md) | Exportación de los datos propios: un JSON síncrono con solo lo que el miembro aportó, tres descargas al día, secciones acotadas y rastro en auditoría; lo ajeno y lo interno del equipo quedan fuera | aceptada |
| [0014](0014-puerto-de-ia-local-primero.md) | Puerto de IA: identidad `AiProvider` y una sola pasarela con presupuesto, cortacircuitos, *fallback* y veto a proveedores externos; primer puerto `RiskClassifier` con un clasificador local de reglas que solo rebaja, nunca bloquea | aceptada |
| [0016](0016-pausa-de-bienestar-guardar-sin-empujar.md) | Pausa de bienestar: `user_settings.quiet_until`; las notificaciones sociales se guardan pero no se empujan (SSE/Web Push) y la SPA esconde contadores; seguridad y moderación llegan siempre; 1–30 días, reversible, sin borrar nada | aceptada |
| [0015](0015-observabilidad-por-traccion-y-contrato-generado.md) | `GET /api/metrics` en texto Prometheus escrito a mano con token de operador (404 sin token) y `GET /api/openapi.json` generado por reflexión desde los controladores, con la publicidad de rutas leída de la misma lista que aplica `SecurityConfig`; sin dependencia nueva | aceptada |
| [0017](0017-subida-de-angular-un-salto-mayor-cada-vez.md) | Subida de Angular un salto mayor por ronda: 19.2 → 20.3 (2.100.0) y → 21.2 LTS (2.101.0) con `ng update`, migraciones automáticas sí, opcionales no, `prefer-inject` cumplido, zona explícita en `app.config.ts`; cierra los nueve avisos de runtime del framework y poda `.deps-audit.json`; 22 y zoneless, como decisiones propias | aceptada |
| [0018](0018-baja-de-cuenta-con-plazo-de-reflexion.md) | Baja de cuenta pedida por la propia persona: contraseña (y 2FA) para pedirla, 14 días de reflexión con la cuenta en uso, cancelación explícita, `AccountErasureService` como único camino (tumba V15 + borrado de diario de ánimo con historial, push, marcadores, seguimientos, avatar); mensajes y correo se conservan | aceptada |
| [0019](0019-edad-minima-de-la-comunidad.md) | Edad mínima de dieciséis años, declarada al registrarse (`ageConfirmed`) y respetada por la fecha de nacimiento del perfil; un solo número (`AgePolicy`, `GET /site.minimumAge`); recursos para menores (ANAR) en la ayuda; sin verificación documental ni perfilado | aceptada |
| [0020](0020-postgresql-como-puerta.md) | PostgreSQL es puerta: `make postgres-smoke` (clúster efímero de `pgserver`, o `SERENITY_DB_URL`) en `make check` y estado propio en la CI; paridad de dialecto en `schema-parity`; una migración PostgreSQL que nunca pudo aplicarse (V27) se corrige en el sitio; `readOnly` no delega en escritores | aceptada |
| [0021](0021-angular-22-y-typescript-6.md) | Angular 22.2 con TypeScript 6.0 en una ronda (ADR 0017); `?.` en plantillas con semántica JS sin envoltorios `$safeNavigationMigration` ni diagnósticos suprimidos; `HttpClient` sigue en XHR a propósito; zoneless y `fetch` quedan como decisiones aparte | aceptada |
| [0022](0022-avisos-maven-y-linea-de-spring-boot.md) | Las dependencias Maven se juzgan con la misma política que npm (`check-maven` sobre la GitHub Advisory Database, job `Avisos Maven`, grupos por `ecosystem`); Spring Boot en el último parche de su línea con propiedades adelantadas solo por aviso; los avisos sin corrección se aceptan solo si no aplican, con fecha del salto a Boot 4 (B-38) | aceptada |
| [0023](0023-cobertura-del-backend-con-jacoco.md) | Cobertura del backend con JaCoCo: informe en cada `mvn test` y en la vía offline (agente + CLI del paquete), un suelo por encima del cual no se discute (líneas 85 %, ramas 65 %, medidos 90,8 / 74,6) y nada de perseguir la cifra | aceptada |
| [0024](0024-resumen-semanal-por-correo.md) | Resumen semanal por correo: doble consentimiento (enlace firmado HMAC, sin tabla de tokens), texto plano solo con titulares públicos, baja de un clic sin sesión y `List-Unsubscribe`, puerto `OutboundMail` con SMTP apagado por defecto y envío programado acotado | aceptada |
| [0025](0025-indice-de-busqueda-propio.md) | Índice de búsqueda propio: dos tablas invertidas sin dependencias, un analizador para documento y consulta (acentos, plural, palabras vacías), mantenido por un oyente de Hibernate en la misma transacción antes del commit, visibilidad siempre desde la fuente, todas las palabras + prefijo, relevancia por defecto y reconstrucción por lotes | aceptada |
| [0026](0026-internacionalizacion-de-la-interfaz.md) | Internacionalización de la interfaz: el texto español es la clave, diccionario inglés estático en el *bundle*, pipe `t` impuro y `tk` para tablas estáticas, español por defecto hasta completar la cobertura (selector en el pie y en Ajustes, recordado en el navegador), y `tools/i18n-map` como puerta (claves sin traducir, huérfanas, marcadores y pantallas a medias) | aceptada |
| [0027](0027-textos-del-servidor-en-el-idioma-del-cliente.md) | Textos del servidor en el idioma del cliente: `ApiException` con plantilla y argumentos (`{0}`), `ServerMessages` con el mismo diccionario plano español→inglés en el *classpath*, `Accept-Language` resuelto por `LocaleResolver` (filtros leen la cabecera, nunca la `Locale` de la JVM), `MessageKey` para sustantivos traducibles, y `tools/i18n-map server-check` como puerta (concatenaciones con variable = fallo) | aceptada |
| [0028](0028-idioma-de-la-cuenta.md) | El idioma vive en la cuenta: `user_settings.lang` (V52, nulo = sin elección), se guarda solo cuando la persona elige, viaja con la sesión (`SelfDto.lang`, la cuenta gana al navegador) y decide el idioma de los correos (`SettingsService.localeOf` → `ServerMessages`); notificaciones, moderación y *feeds* siguen en español a propósito | aceptada |
| [0029](0029-boot-4-en-dos-tiempos.md) | Spring Boot 4 en dos tiempos: no se migra a ciegas ni con JAR de procedencia no verificable; fase 0 ahora (inventario medido en `docs/BOOT4-MIGRACION.md`, puerta `make boot4-readiness` contra patrones ya retirados en 4.x, `spring-security-test` fuera del pom); fase 1 en rama propia cuando exista un paquete de dependencias 4.x verificable | aceptada (fase 0 aplicada) |

Las decisiones de diseño de la aplicación que no cambian la estructura del repositorio
(seguridad, modelo de datos, API) viven en `docs/ARCHITECTURE.md`.
