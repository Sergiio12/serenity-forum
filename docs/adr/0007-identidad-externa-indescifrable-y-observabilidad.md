# ADR 0007 — Identidad externa indescifrable y observabilidad unificada

- **Estado**: aceptada y ejecutada en el código (versión 2.19.0)
- **Fecha**: 2026-09-17
- **Decide**: tres cosas que se sostienen mutuamente —(1) **las URL del foro no
  enseñan claves primarias**, (2) **la verdad de lo que pasa en el foro vive en
  un único diario de eventos** con retención explícita, y (3) **la frontera de
  roles**: el administrador lo ve absolutamente todo; el moderador, solo lo no
  confidencial.

## Contexto

Tres grietas crecían juntas tras la 2.18.0:

1. Las URL de contenido (`/threads/{id}`, conversaciones, posts, muro de
   perfil) viajaban con el **PK numérico de la tabla**: el visitante podía
   enumerar contenidos cercanos, medir el ritmo de crecimiento y adivinar
   recursos aún no enlazados.
2. El conocimiento operativo estaba **disperso**: `audit_log` (seguridad),
   `moderation_log`, `system_logs`, el registro de aplicación… cruzar un
   incidente pedía saltar de consola en consola y ninguna compartía la IP ni un
   `correlation_id` común.
3. La política de acceso del equipo estaba dada para «staff», sin separar qué
   pertenece a la **administración** (dato confidencial, configuración del
   sitio) de lo que un moderador usa cada día.

## Decisiones

### 1. `public_key` en toda la superficie URL

Hilos y conversaciones (V30), posts (V31), mensajes y comentarios del muro de
perfil (V32) crecen con una columna `public_key VARCHAR(36)` con backfill por
`RANDOM_UUID()` y restricción `UNIQUE`. El PK numérico sigue siendo la llave
interna, pero deja de viajar en navegadores. Los componentes `ThreadSurfaceRefs`,
`ConversationRefs` y `ProfileWallRefs` aceptan **referencia dual** —clave pública
desde el frontend, PK numérico desde las consolas del staff e integraciones— y
responden 404 amistoso a lo que no es ni una ni otra.

*Por qué dual y no clave única: los flujos de moderación existentes (renombre de
hilos por ID, colas, rastro) no pagaban el cambio; el navegador, que es el que
fuga, viaja siempre con la clave.*

### 2. Diario único con retención pactada

V29 crea `event_journal`: canal (`audit`, `security`, `moderation`, `system`),
nivel con CHECK, actor, IP y `correlation_id` compartido. Toda acción del staff
—reportes, sanciones, etiquetas renombradas, incidencias cerradas— se espeja
jugando el mismo `ModAction`/`JournalChannel`, así que la consola principal pasa
a ser «Admin → Sistema». El sistema se observa a sí mismo: el filtro de
contexto de peticiones graba accesos anónimos fallidos **con IP**, y el
mantenimiento (`ObservabilityMaintenance`, cada hora) borra el diario a los
180 días y los registros de sistema a los 60, dejando su propio recibo
(`observability_purged`) solo cuando borró algo.

### 3. Franja de roles verificada en código

- **ADMIN**: todo, sin excepciones. Específicamente: configuración del foro,
  diario y registros del sistema, rastro de seguridad, exportaciones,
  `automod` (filtros de palabras), roles y permisos, borrado de cuentas, y el
  detector de **cuentas relacionadas** —este último pasa de
  `moderation.audit` a `hasRole('ADMIN')` porque su señal nace de las
  direcciones de inicio de sesión, que son confidenciales.
- **STAFF (moderador)**: cola de denuncias y cuarentena, advertencias y notas,
  sanciones con jerarquía, aislamientos, contenido (fijar, retirar, spam) y las
  activaciones pendientes. No hay —y no habrá expuestos por diseño— endpoints
  staff para emails o contraseñas de otros miembros.
- La frontera no es retórica: tiene tests a nivel API (moderador 403 en
  `/moderation/related`, administrador 200 sin IPs) y a nivel componente.

### Medidas que cierran los flancos que estos cambios hicieron visibles

- **Tickets SSE de un solo uso** (`POST /notifications/stream-ticket` +
  `?ticket=`): el token deja de aparecer en una URL (logs, historial,
  referer); el `?token=` ya no autentica.
- **Anti-sondeo de nombres** (60/h e IP) y **techos anti-flood por cuenta**
  (`serenity.posting.*`: hilos 5/h, respuestas 60/h, muro 30/h, privados
  120/h, reportes 10/h) — el muro de registro/IP no bastaba contra una cuenta
  legítima comprometida.
- **`Pagination.limited`**: todo listado paginado acotado a 100 filas y página
  nunca negativa, en un único punto del backend.

## Consecuencias

- Ninguna URL de contenido enseña ya información estructural; el staff conserva
  el acceso numérico que su flujo pide sin excepción.
- El diario es la fuente canónica de «quién hizo qué»; las consolas antiguas
  siguen existiendo, pero todas escriben al mismo carril.
- Cualquier superficie nueva con dato confidencial arranca del lado ADMIN y
  baja al staff solo con una decisión explícita, como la que marcó cuentas
  relacionadas.
- Coste conocido y asumido: el backfill de claves es irreversible, los tickets
  SSE añaden una llamada por reapertura de canal (cada 5 s por cliente) y los
  techos de flood se calibran en `application.yml` sin redeploy.
