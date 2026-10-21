# ADR 0035 — El alta verifica el correo cuando hay remitente, y responde igual exista o no la dirección

**Estado:** aceptada · **Fecha:** 2026-10-18 · **Versión:** 2.124.0

## Contexto

`POST /api/auth/register` respondía `409 «Ese correo electrónico ya está registrado»`.
En un foro de salud mental esa frase es un dato: confirma a quien pregunte que una
dirección concreta tiene cuenta aquí. El guardián de altas (10 por hora y dirección) y
el `limit_req` de nginx frenan el barrido masivo, no la consulta puntual sobre una
persona. La tercera pasada de la auditoría de seguridad lo anotó como **S-18** (MEDIO) y
el backlog como **B-53**, pendiente de una pieza: para que el alta pueda responder lo
mismo en los dos casos hace falta que el buzón, y no el formulario, sea quien distinga.

ADR 0024 hizo el correo saliente **opcional**: sin `serenity.mail.host` el foro funciona
igual y la opción del resumen semanal desaparece. Ese mismo puerto (`OutboundMail`) y el
mismo emisor de enlaces firmados (`MailTokenService`) sirven ahora para el alta.

## Decisión

1. **Con remitente, la cuenta nueva no entra hasta abrir el enlace.** El alta crea la
   fila con `users.email_verified_at = NULL`, envía «Activa tu cuenta en {sitio}» con un
   enlace a `/correo/verificar?token=` (propósito `VERIFY_EMAIL`, 48 h) y responde
   **`202 {emailVerificationPending: true}`**, sin token ni usuario. Si el relé rechaza
   el correo, la transacción se deshace y el alta responde `503`: no queda ninguna
   cuenta a medias.
2. **Si la dirección ya tenía cuenta, la respuesta es la misma `202`**, byte a byte, y
   cuesta lo mismo (el hash de la contraseña se calcula antes de consultar la dirección,
   S-20). A esa dirección le llega «Ya tienes una cuenta en {sitio}» con su nombre de
   usuario; si la cuenta está pendiente de activar se le reenvía el enlace, y si fue
   eliminada (ADR 0018) se le dice eso y cómo volver, sin nombre de usuario (S-21). A
   quien rellenó el formulario no le llega nada. El fallo de ese aviso no cambia la
   respuesta. El nombre de usuario ocupado sigue respondiendo `409`: es público por
   diseño (perfiles, menciones) y `GET /auth/username-available` ya lo decía.
3. **`POST /api/auth/verify-email {token}`** marca la dirección confirmada, registra
   `email_verified` en la auditoría y abre la primera sesión (`200 {token, user}`), para
   que la persona aterrice dentro. El enlace vale **una sola vez** (desde 2.125.0, S-19):
   una cuenta ya activa responde `400 «ya está activada: entra con tu contraseña»`, porque
   un token que siguiera abriendo sesión 48 horas sería una contraseña escrita en una
   URL. Es pública, comparte el límite por IP del alta y en nginx va en la zona estrecha.
4. **Entrar con la contraseña correcta y el correo sin confirmar responde `403`** con
   `type: urn:serenity:problem:email-unverified` y reenvía el enlace (tres por hora y
   cuenta). Solo quien sabe la contraseña ve ese mensaje; para el resto la cuenta
   pendiente es indistinguible de una cuenta normal con contraseña incorrecta.
5. **Sin remitente nada cambia**: `email_verified_at` se rellena al crear la cuenta, el
   alta responde `201` con sesión y el correo repetido sigue siendo `409`, porque sin
   correo no hay forma honesta de dar la respuesta uniforme. El operador puede además
   apagarlo con `serenity.mail.verify-registration=false` aun teniendo remitente.
6. **Las altas que no se confirman en siete días se eliminan físicamente**
   (`EmailVerificationMaintenance`, cada seis horas): se borran sus filas, su historial
   `users_aud` y se libera el nombre de usuario y la invitación que gastaron. Es la
   excepción deliberada a la baja con lápida de ADR 0018 y al historial de ADR 0006: una
   cuenta que nunca entró no es un registro de la comunidad, es un formulario sin
   terminar. Queda una línea en la auditoría (`register_expired`).
7. **La primera cuenta de un foro vacío** (la administradora, ADR 0021) pasa por la misma
   verificación: si el despliegue tiene remitente, conviene comprobarlo antes del primer
   alta (`POST /api/admin/digest/run` o un alta de prueba).

V56 añade `users.email_verified_at` y lo rellena con `created_at` en las cuentas
existentes: nadie que ya era miembro tiene que hacer nada. La columna no se audita (es
un estado, no una decisión) y por defecto la entidad la rellena al crearse, de modo que la
semilla de demostración y cualquier otra vía de alta producen cuentas utilizables.

## Alternativas descartadas

- **Responder siempre `201` fingiendo éxito** sin correo: dejaría a la persona sin
  sesión y sin explicación, y la cuenta «fantasma» no existiría; peor que el `409`.
- **Verificar solo las altas con correo repetido**: la respuesta distinta (202 frente a
  201 con sesión) seguiría diciendo lo mismo que el 409.
- **Una cola o un proveedor de correo transaccional externo**: fuera de R27 (sin
  dependencias nuevas) y del alcance; el adaptador SMTP de ADR 0024 basta.
- **Conservar las altas sin confirmar como lápidas**: guardaría un correo y un hash de
  alguien que no llegó a ser miembro, justo lo contrario de la minimización que
  persigue la medida.

## Consecuencias

- La SPA muestra «Revisa tu correo» tras el alta pendiente, sirve `/correo/verificar`
  con el mismo componente que los enlaces del resumen y convierte el 403 del login en un
  aviso, no en un error.
- Los despliegues con remitente ganan un paso de fricción en el alta a cambio de no
  confirmar pertenencias; los despliegues sin remitente no cambian.
- Un alta pendiente **no es miembro todavía** (desde 2.126.1, S-22): no aparece en el
  directorio, la búsqueda, el total, «último miembro», los cumpleaños ni la clasificación,
  y su perfil responde `404` hasta que abre el enlace. El nombre sí queda reservado
  (`username-available` lo dice), porque la alternativa —dos cuentas con el mismo nombre
  en carrera— es peor que confirmar que alguien lo pidió. Desde 2.135.0 (S-33) tampoco se
  le puede escribir en el muro, seguir, abrir conversación, ignorar ni sancionar:
  `UserRepository.findByUsername` exige el correo confirmado y solo el flujo de
  verificación la encuentra (`findPendingByUsername`); la purga de las altas caducadas va
  cuenta por cuenta para que una referencia extraviada no la congele.
- `MailRecorder`, el relé de pruebas, se comporta como una instalación con correo; la
  suite mantiene `verify-registration=false` salvo en `EmailVerificationFlowTest`, que
  recorre el circuito completo (alta, aviso de dirección repetida, relé caído, token
  ajeno y purga).
