# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado
[SemVer](https://semver.org/lang/es/). Cada ronda de desarrollo se documenta aquí y la versión del
proyecto (`backend/pom.xml`, `frontend/package.json`) se actualiza con ella.

## [2.0.0] — 2026-09-07

### Añadido — foro privado con llave propia (blindaje de acceso)

- **Modo de acceso PUBLIC/PRIVATE**: interruptor de administración. En PRIVATE toda la API exige
  sesión salvo el arranque (login, registro con invitación, `/site`, `/health`): un visitante solo
  ve la pantalla de entrada. El frontend monta el contenido solo cuando corresponde, así el muro
  no genera ni una petición rechazada.
- **Invitaciones de un solo uso**: códigos `XXXX-XXXX-XXXX` (alfabeto sin caracteres
  confundibles, generados con `SecureRandom`), con nota, caducidad opcional, consumo automático,
  retirada y listado. Solo la administración puede gestionarlos.
- **Muro antifuerza bruta propio**: limitador de ventanas deslizantes en memoria; login limitado
  por IP y por cuenta (8 intentos / 15 min por defecto) y registro por IP. Umbrales
  configurables (`serenity.security.*`).
- **Registro de seguridad**: `audit_log` guarda accesos rechazados, ciclo de vida de las
  invitaciones, registros y cambios de modo de acceso; consulta paginada solo para la
  administración. Cada entrada se escribe en transacción propia (`REQUIRES_NEW`).
- **Cabeceras de endurecimiento**: `nosniff`, `DENY` de frames, CSP `default-src 'none'`,
  política de referente y de permisos en toda la API, y `no-store` en los extremos de sesión.
- **Contraseñas exigentes**: mínimo 10 caracteres con mayúsculas, minúsculas y números, en un
  único `PasswordPolicy` aplicado en registro y cambio de contraseña (frontend y backend).

### Cambiado — cero dependencias de terceros en la autenticación

- **JWT propio (HS256)**: el codec JOSE (cabecera fija, carga útil mínima `sub/role/iat/exp`,
  firma HMAC-SHA256 con `Mac`, comparación en tiempo constante con `MessageDigest.isEqual`) se
  escribe en casa y **se eliminan las tres dependencias jjwt**; la clave de firma exige ahora
  32 bytes mínimos o la aplicación no arranca.
- **CORS estricto**: solo se aceptan las cabeceras `Authorization` y `Content-Type` (antes `*`).
- Panel **Administración → Acceso y seguridad**: interruptor de modo privado, generador y tabla
  de invitaciones, registro de seguridad; el registro muestra el campo de invitación y una
  contraseña exigente solo cuando el modo del foro lo pide.

## [1.6.0] — 2026-09-07

### Añadido — búsqueda de todo el contenido de un miembro (XenForo)

- **«Find all content»**: nueva vista de resultados `/busqueda?author=usuario` que lista las
  discusiones y los mensajes más recientes de cualquier miembro (hasta 10 por sección),
  con su ficha como única coincidencia de la sección de miembros. Endpoint público
  `GET /api/search?author=` (404 si el miembro no existe, 400 si no llega `q` ni `author`).
- Acceso desde el menú «Contenido» de cada perfil («Buscar todo su contenido»), que ahora
  también admite enlaces en el desplegable junto a las opciones de hilos y mensajes.

### Corregido — precisión y pulido de la interfaz

- **Contadores globales exactos**: `GET /api/stats` ya no cuenta los hilos borrados
  blandamente ni sus mensajes; las cifras del foro reflejan solo contenido visible.
- **Pluralización completa**: «1 hilo / 1 respuesta / 1 vista / 1 mensaje / 1 voto» en la
  cabecera de foros, listas de hilos, miniestadísticas de portada y etiquetas, novedades,
  conectados y resultados de búsqueda (antes «1 hilos», «0 resp.»).
- **Hilos similares a ancho completo**: el bloque salía comprimido y centrado al estar
  dentro de la barra de paginación; ahora ocupa todo el ancho del contenido, como en XenForo.
- **Barra superior sin solapes**: con la navegación completa de un miembro del equipo, el
  buscador tapaba los enlaces a 1440 px; los enlaces con homónimo en la barra lateral
  (Trofeos, Ayuda) se retiran en pantallas medianas y vuelven desde 1580 px, y la tagline
  «foro de salud mental» solo se muestra cuando hay espacio de sobra (nunca se parte en
  varias líneas).

## [1.5.0] — 2026-09-07

### Añadido — portada, descubrimiento y reacciones al estilo XenForo/Hypixel

- **Banner de bienvenida en la portada**: cabecera con degradado verde de la marca, eslogan,
  acciones rápidas (Crear hilo o Únete + Qué hay de nuevo) y marcador del foro en tarjetas:
  discusiones, mensajes, miembros y **último miembro registrado** (nuevo campo
  `latestMemberUsername` en `GET /api/stats`).
- **Hilos similares**: bloque bajo las respuestas de cada hilo (`GET /api/threads/{id}/similar`)
  que lista hasta 5 discusiones relacionadas — primero las que comparten etiquetas (por
  actividad), con respaldo a lo último del mismo foro y excluyendo siempre el propio hilo.
- **Reacciones con iconografía propia**: los emojis de las reacciones (chips y selector) se
  sustituyen por iconos SVG del foro con color por tipo (Me gusta azul, Me encanta rojo,
  Jaja ámbar, Guau turquesa, Triste gris, Enfadado naranja), al estilo de la barra de
  reacciones de XenForo 2. Sin emojis en toda la interfaz.

## [1.4.0] — 2026-09-07

### Añadido — configuración del foro al estilo XenForo (popup + preferencias)

- **Popup de cuenta** (menú del nombre en la barra superior, réplica del «visitor tab» de
  XenForo): cabecera con avatar, nombre, título y «Miembro desde: …»; contadores en columnas
  (mensajes, puntos, me gusta) enlazados a tu contenido y clasificación; accesos con icono a tu
  perfil, tu contenido, mensajes privados e hilos vigilados; bloque de preferencias con enlaces
  directos a Preferencias, Firma y Contraseña; «Cerrar sesión» destacado al pie.
- **Enlaces directos a cada pestaña**: `/ajustes?tab=…` (cuenta, perfil, notificaciones,
  privacidad, apariencia) y `/miembros/{usuario}?tab=…` (muro, actividad, mensajes, info) leen
  la pestaña de la URL y la actualizan al navegar, igual que las páginas de cuenta de XenForo.
- Nuevo test: el componente de ajustes abre la pestaña pedida por `?tab=`, aplica la pestaña por
  defecto sin parámetro y cada interruptor envía solo el campo cambiado (52 tests frontend).

## [1.3.0] — 2026-09-06

### Cambiado — identidad por nombre de usuario único

- **El nombre de usuario es el identificador principal**: obligatorio al registrarse, único en
  todo el foro (insensitive a mayúsculas, verificado también a nivel de base de datos) y es el
  nombre que se muestra en publicaciones, likes, sanciones, notificaciones y auditoría. No hay
  nombres reales en ningún punto del sistema.
- **Comprobación de disponibilidad en vivo** al registrarse (`GET /api/auth/username-available`):
  avisa de duplicados, formato inválido y nombres reservados del equipo mientras se escribe.
- Nombres reservados (`staff`, `moderador`, `administrador`, `serenity`, `soporte`…) para que
  nadie suplante al equipo ni a la infraestructura.
- Mundo demo renombrado a apodos seudónimos (`EquipoSerenidad`, `nube_tinta`, `apuntes_y_cafe`,
  `piano_y_lluvia`, `paso_a_paso`) y emojis decorativos sustituidos por iconos SVG del foro.

### Mejorado — consola de moderación y administración

- **Centro de moderación** rediseñado como consola de control: cabecera con contadores en vivo,
  pestañas con icono y conteo, tarjetas de resumen navegables, denuncias y apelaciones con borde
  de estado, filas de sanciones/aislamientos con avatar, diálogos con encabezado dedicado y
  presets de duración (1 h, 24 h, 7 días, 30 días).
- **Administración** rediseñada con el mismo lenguaje: búsqueda con icono, estados de cuenta
  codificados (Activo / Silenciado / Suspendido) con iconografía, acciones por miembro con
  iconos (permisos, suspender, silenciar, eliminar), borrador de sanción destacado, panel de
  configuración en bloques (identidad, altas, normas) y diálogo de permisos con cabecera.
- Corregido: el muro del perfil no cargaba sus publicaciones hasta que se pulsaba la pestaña.

## [1.2.0] — 2026-09-06

### Añadido — R22: página de miembro réplica XenForo (estilo CubeCraft)

- **Maquetación clásica de miembro**: barra lateral (avatar grande, estadísticas en filas,
  rejillas de avatares «Siguiendo»/«Seguidores» con contador y «Mostrar todos», bloque de
  información con género, cumpleaños y ubicación) y columna principal con cabecera de identidad,
  pestañas y muro. Misma estructura que la captura de referencia, con la paleta oscura del foro.
- **Cabecera de identidad**: línea «Título, Género, Edad · desde Ubicación», galones de
  autoridad, **estado** en cursiva (última publicación del propio muro) y línea «Fue visto por
  última vez: viendo …, hace X» alimentada por un latido de presencia (`POST /api/presence/ping`)
  que registra la sección visitada en cada navegación. El botón «Seguir» muestra «Te sigue /
  No te sigue».
- **Comentarios en el muro**: cada publicación admite comentarios anidados (`V17`,
  `profile_post_comments`) con autor, fecha al estilo «Hoy a las 20:15» y **likes propios**
  (`profile_post_comment_likes`); cajas «A X (y N más) les gusta esto.» en publicaciones y
  comentarios, con nombres visibles. Notificaciones al autor del post/comentario.
- **Género** opcional (Femenino/Masculino/Otro) configurable en Ajustes → Perfil, expuesto con
  la edad calculada en la línea de identidad (`users.gender`, `age`).
- Pestañas del perfil renombradas al modelo XenForo: Mensajes del perfil · Actividad reciente
  (feed mezclado por fecha) · Mensajes (hilos/mensajes) · Información (ficha completa y
  edición rápida).

## [1.1.0] — 2026-09-06

### Añadido — R21: autoridad del staff y perfiles por rol

- **Autoridad del equipo**: el staff y la administración no pueden ser ignorados ni recibir
  denuncias, y el equipo no puede ignorar a nadie. Las reglas viven en el backend
  (`IgnoreService`, `ModerationService`) y el perfil expone `viewerCanIgnore`/`viewerCanReport`
  para que la interfaz las refleje siempre.
- **Estética de autoridad en los perfiles**: galones «EQUIPO DE MODERACIÓN» / «ADMINISTRACIÓN»
  en el encabezado y tarjeta «Miembro del equipo» con la explicación de su papel.
- **Denuncias con criterio**: tampoco se pueden denunciar los mensajes propios.
- **Configuración del foro (ADMIN)**: nombre, lema, normas de la comunidad y apertura del
  registro (`GET /api/site` público, `PUT /api/admin/site`), con migración `V16`
  (`site_settings`). El registro cerrado se aplica en el alta; el nombre y el lema se muestran
  en el pie de página y las normas, en la ayuda.
- **Baja de cuentas (ADMIN)**: `DELETE /api/admin/users/{username}` con migración `V15`
  (`users.deleted_at`). La cuenta no puede iniciar sesión (su token deja de autenticar),
  desaparece de directorio/online/cumpleaños/ranking/estadísticas y su perfil responde 404;
  sus mensajes conservan el historial y su nombre queda reservado. Las cuentas del equipo
  no se pueden eliminar.
- Administración → nueva pestaña «Configuración» y acción «Eliminar cuenta» con confirmación.

### Corregido

- El directorio de miembros excluye ahora las cuentas eliminadas y el listado de conectados
  recuperó su ordenación explícita por última actividad al migrar la consulta a JPQL.

## [1.0.0] — 2026-09-06

Primera versión pública completa del foro. Incluye la base (rondas R1–R14, commit inicial del
repositorio) y las rondas R15–R20.

### Añadido — Base del foro (R1–R14)

- Foro XenForo completo: categorías con subforos, hilos fijados/cerrados, respuestas con
  multi-cita, me gusta y paginación.
- Registro/login JWT con roles `MEMBER`, `STAFF`, `ADMIN` y BCrypt.
- Trofeos automáticos por hitos, puntos y escalera de títulos; tabla de líderes.
- Perfiles XenForo con portada, estadísticas, muro con publicaciones y comentarios.
- Seguimiento de hilos («watch»), feed de novedades y buscador global.
- Mensajería privada (conversaciones), menciones `@usuario` y notificaciones.
- Encuestas embebidas en hilos con cierre por fecha.
- Kit de moderación: denuncias con cola, avisos, silencios, baneos, aislamientos, recursos y
  registro; panel de administración con gestión de categorías y permisos.
- Marcadores, presencia («conectados ahora»), estadísticas del sitio y páginas de ayuda.
- Sistema de diseño propio (tema oscuro, tokens SCSS, iconos SVG inline) y editor de textos
  con barra de formato al estilo XenForo.

### Añadido — R15: capa social

- Seguir miembros con muro de actividad, seguidores/seguidos.
- Avisos del staff destacados para toda la comunidad.
- Editor de mensajes enriquecido con previsualización y citas acumulativas entre hilos.

### Añadido — R16: centro de ajustes y privacidad

- «Ajustes» unificado: perfil, preferencias, seguridad y privacidad.
- Privacidad efectiva: los miembros ignorados desaparecen de tu experiencia en ambos sentidos.
- Perfil personalizable (bio, ubicación, firma) con vista previa.

### Añadido — R17: calidad de conversación

- Mejor respuesta: el autor marca la solución; el hilo pasa a «resuelto».
- Borradores automáticos al responder o crear hilos.
- Ordenación de listados (recientes, populares, sin responder) y enlaces permanentes limpios.

### Añadido — R18: usabilidad social

- Tarjeta de miembro al pasar el cursor (avatar, rango, estadísticas, acciones).
- Confirmación modal en todas las acciones destructivas de moderación.

### Añadido — R19: clasificación y comunidad

- Prefijos de hilo por foro con filtrado de listados.
- Etiquetas (máx. 5) con autocompletado, nube de etiquetas y páginas por etiqueta.
- Historial de ediciones: cada edición guarda revisión con motivo; restauración no destructiva.
- Lista de ignorados gestionable y widget de «conectados ahora» con staff destacado.

### Añadido — R20: comunidad y sindicación

- **Cumpleaños**: fecha de nacimiento pública opcional; aviso «¡Hoy es su cumpleaños!» en el
  perfil y widget de próximos cumpleaños en portada (hoy primero, con edad que cumplen;
  29-F se celebra el 28 en años no bisiestos). Migración `V14` con backfill idempotente.
- **RSS**: `GET /api/feed/rss.xml` público con los 20 últimos hilos activos (RSS 2.0, fechas
  RFC 822 GMT, extractos de 280 caracteres); enlace «RSS del foro» en la portada.

### Corregido

- CI: el paso de tests del backend fallaba en GitHub Actions desde R15 por dos motivos
  encadenados: el conflicto entre `junit-platform-console-standalone` (test scope) y Jupiter 5.12
  de `spring-boot-starter-test` bajo Surefire (se retira el lanzador del `pom.xml`; los scripts lo
  toman del bundle de herramientas) y una aserción frágil en `ForumFlowTest` que dependía del
  orden de ejecución de las clases de test (`fix(tests)`). El pipeline además publica el resumen
  de Surefire como anotaciones cuando falla, para diagnosticar sin descargar logs.
- Añadido `scripts/bootstrap-deps.sh` para reconstruir el entorno de dependencias offline.

### Cambiado

- Versionado del proyecto unificado a SemVer con etiquetas Git por versión; políticas de
  dependencias (versiones exactas, `npm ci`, actualizaciones deliberadas) documentadas en
  `README.md`.
- Documentación regenerada: `README.md` (instalación paso a paso y funcionalidades),
  `docs/API.md` (contrato REST completo) y `docs/ARCHITECTURE.md` (decisiones V1–V14).

[1.0.0]: https://github.com/Sergiio12/ARENA-AI/releases/tag/v1.0.0
