# ADR 0046 — Cambio de la dirección de correo de una cuenta

**Estado:** aceptada · **Fecha:** 2026-10-26 · **Versión:** 2.177.0

## Contexto

La dirección de correo de una cuenta es a donde van el enlace para restablecer la contraseña
(ADR 0036), los recibos de seguridad (S-75: contraseña, segundo factor, llaves, descargas,
baja) y el resumen semanal (ADR 0024). Hasta esta versión no se podía cambiar: quien perdía
el buzón —un proveedor cerrado, una cuenta de trabajo al dejar el trabajo, un buzón
comprometido— se quedaba sin recuperación posible y con los avisos yendo a un sitio que ya
no controlaba, o que controlaba otra persona (S-81). La única salida era escribir al equipo,
que tampoco tenía herramienta para hacerlo.

Restricciones: sin dependencias ni tablas nuevas; la API decide; compatibilidad con los
clientes existentes; la misma política de pruebas que el resto de cambios de credenciales
(step-up o contraseña en el cuerpo, recibo por correo); sin oráculo de direcciones (S-18).

## Decisión

1. **Dos pasos, cada uno con su prueba.** `POST /api/auth/change-email
   {currentPassword, newEmail}` exige la contraseña (cuenta contra el muro de login de IP y
   cuenta, como `change-password`) y responde `202 {pending:true}`: la cuenta **sigue con su
   dirección** hasta que el buzón nuevo abra el enlace que recibe
   (`/correo/cambiar?token=`, 24 horas). `POST /api/auth/change-email/confirm {token}` es
   público —el token es la prueba— y responde `204`.
2. **El enlace es un token firmado sin tabla** (`MailTokenService`, propósito `CHANGE_EMAIL`)
   cuyo *binding* lleva el resumen del hash de la contraseña y de la dirección actual, más la
   dirección nueva. Muere si entre medias cambia la contraseña (quien pidió el cambio quizá no
   era el dueño) o si otro enlace ya movió la cuenta; solo sirve una vez.
3. **El buzón antiguo se entera dos veces**: al pedirlo («Cambio de correo pedido», con la
   dirección nueva enmascarada) y al confirmarse («Correo de tu cuenta cambiado»), ambos
   enviados antes de que la cuenta deje esa dirección. Es el único momento en que el dueño
   legítimo puede reaccionar a un cambio hecho con una contraseña robada.
4. **Una dirección que ya tiene cuenta responde igual que una libre** (`202`), sin enlace, y
   su dueño recibe una nota de que alguien intentó llevarse otra cuenta a su buzón; una
   cuenta eliminada (ADR 0018) no recibe nada. Tres peticiones por cuenta y hora.
5. **El consentimiento del resumen semanal era de la dirección** (ADR 0024): al cambiarla la
   suscripción se da de baja y la página del enlace lo dice; se vuelve a pedir desde Ajustes.
6. **Sin correo saliente** nada puede avalar el buzón nuevo: el cambio se aplica al instante
   con la contraseña (`200 {pending:false}`), con `409` si la dirección ya existe, como hace el
   alta en esa misma instalación.

## Consecuencias

- `ForumUser.email` deja de ser inmutable; `emailVerifiedAt` se renueva con la confirmación.
  Los índices y la unicidad existentes bastan (sin migración).
- Auditoría: `email_change_requested` y `email_changed` (con direcciones enmascaradas);
  etiquetas en el panel del equipo.
- La SPA añade el bloque «Cambiar dirección de correo» en Ajustes › Cuenta y la página del
  enlace (`EmailLinkComponent`, acción `change`).
- **Desde la 2.178.0, la consola completa el rescate**: `PUT /api/admin/users/{u}/email`
  (ADMIN, `@StepUp`, nunca sobre una misma) envía el **mismo enlace** a la dirección que el
  equipo anota tras comprobar la identidad por otro canal; el motivo queda en el registro de
  moderación (`CHANGE_EMAIL`) y en la auditoría, el buzón antiguo y la campana se enteran, y la
  cuenta no cambia hasta que el buzón nuevo abra el enlace. El equipo nunca fija la dirección
  directamente: el buzón sigue teniendo que demostrarse. Sin relé no existe la acción (`400`).
