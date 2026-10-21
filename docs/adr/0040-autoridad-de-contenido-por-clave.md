# ADR 0040 — La autoridad sobre el contenido ajeno la da `moderation.posts`, no el rol

**Estado:** aceptada · **Fecha:** 2026-10-20 · **Versión:** 2.141.0 · **Modifica:** ADR 0039 §3

## Contexto

Desde S-27 el perímetro del equipo es de claves granulares (`PermissionService`), y desde
ADR 0039 la interfaz abre la consola por clave efectiva. Quedaba una isla de rol: actuar
sobre contenido que no es propio —editar o retirar un mensaje ajeno, cambiar etiquetas o
prefijo de un hilo ajeno, cerrar, mover, renombrar o fijar hilos, marcar o quitar la
solución— seguía siendo «el autor o el equipo» **por rol** en cuatro servicios
(`PostService.requireAuthorOrStaff`, `ThreadService.requireAuthorOrStaff`,
`ThreadAdminService.requireStaff`, `PostModerationService.requireOwnership`), mientras la
clave `moderation.posts` («Fijar mensajes y marcar spam») solo guardaba la cola de
cuarentena y el anclado.

La auditoría lo recogió como S-40 (BAJO, sin exposición: el modelo era *más* estricto que
la clave) y el BACKLOG como B-74, sin prioridad, porque la alternativa operativa —cambiar el
rol a MEMBER— retiraba la autoridad entera. El problema era de coherencia: una sobrescritura
`moderation.posts = false` sobre un STAFF cerraba las puertas de la consola pero no las
acciones; una concesión a un MEMBER abría puertas a acciones que después respondían 403.

## Decisión

1. **Una sola respuesta.** `ContentAuthority` (`moderation`) contesta quién puede actuar
   sobre contenido ajeno: el autor siempre; cualquier otra cuenta si `PermissionService.has(user,
   moderation.posts)` —administración siempre, equipo por defecto, miembros por concesión
   explícita—. Los cuatro servicios delegan en él (`requireAuthorOrModerator`,
   `requireModerator`); `PostModerationService` consulta la clave directamente porque ya
   tenía `PermissionService`.
2. **Cada negativa queda en la auditoría** como `permission_denied` con la clave, igual que
   cualquier otra comprobación de permiso (`AuthRejectionAuditor`), con la misma ventana por
   actor y clave. Los mensajes de error al que llama no cambian.
3. **La lectura sigue siendo de rol.** Quién ve la cuarentena dentro de un hilo o un hilo
   retirado (`seesEverything`, `isStaff(viewer)`) se decide en cada vista; una consulta de
   permisos por petición no compra nada que un lector pudiera hacer con ella. Una cuenta de
   equipo sin la clave ve, pero no actúa.
4. **La etiqueta de la clave dice lo que guarda**: «Moderar mensajes e hilos ajenos (editar,
   retirar, fijar, cerrar, mover, spam)».
5. **La interfaz sigue a la API** (ADR 0039): `AuthStore.canModerateContent()` =
   `can('moderation.posts')` decide las casillas de moderación, la barra flotante, las
   herramientas del hilo, «Anclar», «Solución», etiquetas/prefijo de hilos ajenos y «Eliminar
   mensaje» en la consola. Sigue siendo cortesía: la API es la autoridad.
6. **Fuera de alcance, a propósito**: muro de perfil, eventos y recursos conservan su
   comprobación de rol (contenidos de otro tipo, con otra conversación pendiente); las
   sanciones siguen siendo `moderation.bans`; el cambio de rol y el borrado de cuentas siguen
   siendo de ADMIN.

## Alternativas descartadas

- **Dejarlo como estaba** (la decisión de ADR 0039 §3). Era defendible mientras la clave no
  prometiera más de lo que daba; con la delegación en uso, la incoherencia es una trampa
  para quien administra.
- **Una clave nueva** (`moderation.content`). Añadiría una fila al catálogo para separar
  «fijar y spam» de «editar y cerrar», que en la práctica van juntas en cualquier equipo;
  más superficie sin un caso que la pida.
- **Inyectar `PermissionService` en cada servicio.** `ContentAuthority` concentra el criterio
  (autor o clave) y el registro de negativas en un sitio; los servicios reciben una
  dependencia pequeña en lugar de repetir la regla.

## Consecuencias

- Compatibilidad: sin sobrescrituras, nada cambia (el equipo tiene la clave por defecto y
  los miembros no). Con sobrescrituras, el comportamiento pasa a ser el que la consola ya
  mostraba.
- `ContentAuthorityTest` fija las tres situaciones: autor sin clave, equipo con la clave
  revocada (403 en las cuatro acciones, denegaciones auditadas, resto de claves intactas) y
  miembro con la clave concedida (edita, cierra y marca solución; no sanciona).
- S-40 pasa a «resuelto» y B-74 a «hecho».
