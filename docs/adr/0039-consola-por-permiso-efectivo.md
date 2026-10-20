# ADR 0039 — La consola se abre por permiso efectivo, no por rol

**Estado:** aceptada · **Fecha:** 2026-10-19 · **Versión:** 2.137.0

## Contexto

Desde S-27 el perímetro del equipo en la API es de permisos granulares: un administrador
puede delegar cualquier clave `moderation.*` a una cuenta MEMBER (`PUT
/api/admin/users/{u}/permissions`), y cada ruta de consola exige su clave
(`PermissionService.require`). La delegación funciona en la API —`SanctionAuthorityTest`
lo demuestra— pero la interfaz nunca se enteró: `staffGuard`, el enlace «Moderación», la
barra del equipo y el distintivo de pendientes miraban `role === 'STAFF' || 'ADMIN'`. Un
miembro al que se le delegaba «revisar la cola de denuncias» era enviado a la portada al
abrir `/moderacion`; la delegación era inútil desde la interfaz (B-72).

Al otro lado, el equipo completo tampoco tenía un mapa fiable de qué pestañas pedirían
403 a un delegado: el resumen de la consola lee la auditoría (`moderation.audit`), las
señales su propia clave (`moderation.safety`, S-34), las apelaciones la de sanciones.

## Decisión

1. **La API cuenta a cada cuenta lo que tiene.** `SelfDto.permissions` lista las claves
   efectivas del catálogo (orden del catálogo; ADMIN todas; el resto, sobrescrituras más el
   valor por defecto del rol) y viaja en `POST /auth/login`, `/auth/login/verify`,
   `/auth/register` y `GET /auth/me`. La resolución (`EffectivePermissions`) es una sola
   lectura de `user_permissions` y la comparte el diálogo de permisos de la administración.
   No es una nueva fuente de autoridad: la API sigue decidiendo en cada ruta; la lista solo
   evita ofrecer puertas que responderían 403.
2. **La SPA pregunta por clave.** `AuthStore.can(clave)` y `AuthStore.canModerate()` (alguna
   `moderation.*`). Una sesión restaurada de antes de 2.137.0 no trae lista: STAFF cae al
   conjunto por defecto y MEMBER a nada hasta que `/auth/me` la refresca en el arranque.
3. **Qué cambia de sitio.** `staffGuard` y el enlace «Moderación» abren a `canModerate()`;
   la barra del equipo se muestra a quien puede moderar y solo con las colas de sus claves
   (denuncias y cuarentena → `moderation.reports`; apelaciones → `moderation.bans`); el
   distintivo de pendientes solo se pide con `moderation.audit` (es lo que exige
   `pending-count`); cada pestaña de la consola declara su clave (`MODERATION_TABS[].permission`)
   y `visibleTabs()` filtra: resumen y registro → `audit`; denuncias y cuarentena →
   `reports`; señales → `safety`; apelaciones y sanciones → `bans`; aislamientos →
   `isolation`. Un delegado aterriza en la primera pestaña que tiene; un `?pestana=` que no
   puede abrir cae a esa misma; el resumen no se pide sin `audit`. Los atajos «Sancionar
   autor» / «Sancionar a {nombre}» solo aparecen con `moderation.bans`, y «Eliminar mensaje»
   sigue siendo del equipo (rol), porque `PostService` así lo exige. *(Modificado por ADR
   0040 en 2.141.0: la autoridad sobre contenido ajeno pasa a la clave `moderation.posts`.)*
4. **`/admin` sigue siendo de ADMIN.** Las claves `admin.*` (dos en 2.137.0; cuatro desde
   2.138.0, S-39) no tienen titular por defecto fuera de ADMIN y la consola de administración mezcla rutas de rol (sitio,
   invitaciones, borrado de cuentas) con rutas de clave; abrirla a una clave suelta daría
   una página de 403. Si algún día se delega `admin.automod` a alguien que no es ADMIN, la
   decisión se revisa para esa pestaña concreta.

## Alternativas descartadas

- **Un endpoint aparte (`GET /auth/me/permissions`).** Una petición más en cada arranque
  para un dato que cabe en la representación propia y que ya se calcula para el diálogo de
  permisos.
- **Que la SPA infiera por rol y deje que la API responda 403.** Es lo que había: la
  guarda de ruta devolvía a casa antes de que la API pudiera decir que sí.
- **Mover la autoridad a la SPA (ocultar = prohibir).** No: `can()` es cortesía de
  interfaz; cada ruta sigue con `PermissionService.require` y su registro de rechazos.

## Consecuencias

- Versión menor (campo nuevo en un DTO público). Clientes antiguos ignoran el campo.
- `SanctionAuthorityTest` comprueba la lista del delegado, del miembro llano, del equipo
  y del administrador; en la SPA, `auth-store`, `auth.guard`, `staff-bar` y
  `moderation.component` cubren el delegado con una sola clave.
- Pendiente: `/admin` por clave si alguna vez se delega una `admin.*` (ver punto 4).
