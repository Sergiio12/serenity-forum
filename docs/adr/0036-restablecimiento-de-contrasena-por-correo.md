# ADR 0036 — Restablecimiento de contraseña por correo: respuesta uniforme, enlace de un solo uso atado a la contraseña

**Estado:** aceptada · **Fecha:** 2026-10-19 · **Versión:** 2.126.0

## Contexto

Hasta ahora «¿Olvidaste tu contraseña?» llevaba a la página de ayuda: quien olvidaba
la suya tenía que escribir al equipo y esperar a que una administradora se la
cambiara a mano. Era la única salida honesta mientras el foro no podía enviar
correo (ADR 0024 lo hizo opcional). Con la verificación del alta (ADR 0035) el
circuito ya existe —puerto `OutboundMail`, enlaces firmados de `MailTokenService`,
páginas `/correo/*` en la SPA— y la cuarta pasada de la auditoría (S-19) fijó las
reglas que un enlace que abre una cuenta debe cumplir: una sola vez, sin tokens en
registros ni en la barra de direcciones, y sin revelar si la cuenta existe.

## Decisión

1. **Solo con remitente.** `GET /api/site` publica `passwordResetAvailable`; sin él, el
   enlace del login sigue llevando a la ayuda y `POST /api/auth/password-reset`
   responde `400`.
2. **La solicitud responde siempre `202`**, se escriba el usuario, la dirección o nada
   que exista. Si hay cuenta activa y verificada, el correo «Restablece tu contraseña en
   {sitio}» sale **en un hilo aparte**: la respuesta tarda lo mismo haya o no buzón al
   que escribir. Un alta pendiente recibe su enlace de activación (no tiene contraseña
   que recuperar); una cuenta eliminada (ADR 0018) no recibe nada. Tres correos por hora
   y cuenta, pida quien pida; diez solicitudes por hora y dirección IP (el mismo
   presupuesto que el alta), y en nginx la zona estrecha `serenity_auth`.
3. **El enlace vale una hora y una sola vez**, sin tabla: el token (`RESET_PASSWORD`)
   lleva dentro de lo firmado un **resumen del hash de la contraseña vigente**
   (`MailTokenService.bindingOf`). Cambiar la contraseña —por este enlace, desde Ajustes
   o como sea— cambia el hash y mata el enlace. Un correo viejo es inofensivo.
4. **`POST /api/auth/password-reset/confirm {token, password}`** aplica la misma
   política de contraseñas del alta (`PasswordPolicy`: longitud, clases, lista de
   comunes, sin el usuario ni el correo dentro), guarda el hash nuevo, **sube
   `tokenVersion`** (todas las sesiones mueren) y anota `password_reset` en la auditoría.
   Responde `204` y **no abre sesión**: la persona entra como siempre, segundo factor
   incluido. Un enlace que abriera sesión saltaría el TOTP.
5. La SPA sirve `/contrasena/olvidada` (pedir el enlace) y `/correo/contrasena?token=`
   (contraseña nueva) con un único componente; retira el token de la barra de
   direcciones en cuanto lo lee (S-19) y comprueba la política antes de enviar.

## Alternativas descartadas

- **Tabla de tokens usados**: más estado, más borrado; el atado al hash da el mismo
  «una sola vez» con lo que ya existe y además invalida el enlace si la contraseña cambia
  por otra vía.
- **Abrir sesión al confirmar**: cómodo, pero saltaría el segundo factor y convertiría el
  correo en una credencial completa.
- **Preguntas de seguridad o verificación por datos personales**: el foro guarda lo mínimo
  a propósito (ADR 0033, 0034); no hay con qué preguntar y no debe haberlo.
- **Enviar el correo en la petición**: una respuesta ~100 ms más lenta cuando la cuenta
  existe diría lo que el `202` calla (la misma lección de S-20).

## Consecuencias

- Quien olvida su contraseña se recupera sola si el despliegue tiene remitente; el
  equipo deja de cambiar contraseñas a mano (y de conocerlas).
- La administración sigue pudiendo restablecer desde la consola para los casos sin
  correo.
- `PasswordResetFlowTest` recorre el circuito: respuesta idéntica para cuenta y no
  cuenta, política aplicada, enlace que muere al usarse y al cambiar la contraseña por
  Ajustes, tokens ajenos o sin atado rechazados, presupuesto por cuenta.
