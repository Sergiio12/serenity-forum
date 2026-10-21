# ADR 0024 — Resumen semanal por correo: opt-in doble, texto plano y solo lo público

**Estado:** aceptada · **Fecha:** 2026-10-10 · **Versión:** 2.108.0

## Contexto

El foro no enviaba correo. Todo aviso llegaba por la campana, el canal SSE o Web Push (ADR en
2.74.0), es decir, solo a quien estaba dentro o tenía el navegador abierto. La hoja de ruta
(F4 💡) pedía un resumen semanal opcional para quien se pasa días sin entrar, y el usuario lo
fijó como el segundo paso de la ronda actual tras la cobertura (B-39).

Un correo es distinto de una notificación en tres cosas que importan aquí: **sale del
servidor** (pasa por un relé y acaba en un buzón que no gobernamos), **persiste** (el buzón lo
guarda años) y **llega sin pedirlo** (nadie abrió el foro para verlo). En un foro de salud
mental eso obliga a tres decisiones antes de escribir una línea: qué puede viajar, quién
decide que viaje y cómo se para.

## Decisión

1. **Doble consentimiento.** Pedirlo en Ajustes (`POST /digest`) crea una fila *pendiente* y
   envía un enlace al correo de la cuenta; solo ese enlace (`POST /digest/confirm`, sin sesión)
   activa el envío. Una dirección escrita mal o ajena no recibe nunca un resumen: como mucho
   un correo de confirmación que dice «si no lo pediste, no hagas nada». El enlace caduca a
   las 48 h y la petición se limita a 3 por hora y cuenta.
2. **Solo contenido público, solo titulares.** El resumen lleva títulos y enlaces de: hilos
   que la persona vigila con respuestas nuevas, hilos nuevos en etiquetas que vigila y lo más
   comentado de la semana, más el número de avisos sin leer. **Nunca** mensajes privados,
   señales de apoyo, diario de ánimo ni extractos de texto: lo que llega a un buzón ajeno es
   lo mismo que vería cualquiera sin sesión. Si los tres bloques están vacíos, no hay correo.
3. **Texto plano, sin seguimiento.** `text/plain` UTF-8, sin HTML, sin imágenes, sin
   píxeles ni enlaces con identificadores de campaña. Cada resumen lleva el enlace de baja en
   el cuerpo y en `List-Unsubscribe` / `List-Unsubscribe-Post` (RFC 2369 / 8058), y
   `Auto-Submitted: auto-generated`.
4. **Salir no exige entrar.** `POST /digest/unsubscribe` con el token del enlace funciona
   sin sesión y es idempotente; `DELETE /digest` hace lo mismo desde Ajustes. La baja es la
   tumba lógica habitual (queda en la pista: `digest_requested`, `digest_confirmed`,
   `digest_unsubscribed`), y la baja de cuenta (ADR 0018) borra la fila y su historial.
5. **Tokens firmados, no guardados.** `MailTokenService` firma `propósito|usuario|caducidad`
   con HMAC-SHA256 bajo una clave **derivada** del secreto JWT (`SHA-256("serenity-mail|" +
   secreto)`): no hay tabla de tokens, un token de confirmación no sirve para la baja ni al
   revés, caducan solos (48 h / 180 días) y nunca podrían confundirse con una sesión.
6. **Puerto y adaptadores.** `OutboundMail` es la única frontera: `SmtpOutboundMail` (Jakarta
   Mail vía `spring-boot-starter-mail`, STARTTLS exigido por defecto, tiempos de espera
   cortos), `DisabledOutboundMail` cuando no hay `serenity.mail.host` (la API responde 409 y
   la SPA ni ofrece la opción: `GET /digest` → `available: false`) y un grabador `@Primary`
   en las pruebas. La elección la hace `MailConfiguration` a mano, no la autoconfiguración de
   Boot, porque un *host* vacío debe significar «apagado» y no «un remitente a ninguna parte».
7. **Envío programado aparte y acotado.** `EmailDigestScheduler` corre con
   `serenity.mail.digest.cron` (lunes 9:00) **solo si** `serenity.mail.digest.enabled`
   (apagado por defecto); recorre a lo sumo `max-per-run` suscripciones confirmadas sin envío
   en seis días, cada destinatario en su propio `try`, y sella `last_sent_at` solo al entregar
   (un rechazo del relé se reintenta la semana siguiente). `POST /admin/digest/run` (ADMIN,
   botón en Administración › Configuración) ejecuta lo mismo a mano, con el mismo hueco, para
   probar el relé antes de dejar la tarea sola.

## Alternativas descartadas

- **Un solo clic (sin confirmación).** Más simple y es lo que hacen muchos foros; aquí
  significaría que un error de tecleo en el registro manda correos de un foro de salud
  mental a un desconocido. Descartado.
- **HTML con extractos.** Más atractivo y más informativo; también más datos en un buzón que
  no gobernamos y una superficie (imágenes remotas, CSS, *tracking*) que no queremos. Los
  títulos ya son públicos; el extracto puede no serlo mañana (edición, retirada).
- **Dejar que `spring.mail.host` decida.** `MailSenderAutoConfiguration` crea el remitente
  en cuanto la propiedad existe, aunque esté vacía; el interruptor quedaría en manos del
  formato del `.env`. La decisión explícita en `MailConfiguration` es una clase.
- **Tabla de tokens.** Permitiría revocar un enlace concreto; a cambio, otra tabla con
  secretos y una tarea de purga. La caducidad corta de la confirmación y el hecho de que el
  token de baja solo pueda *bajar* hacen que la revocación no aporte nada.
- **Incluir el estado en la exportación de datos (ADR 0013).** Se queda fuera en esta ronda,
  como las suscripciones push: es una preferencia visible en Ajustes y no contenido de la
  persona. Anotado por si la revisión legal lo pide.

## Consecuencias

- Nueva dependencia de ejecución (`spring-boot-starter-mail`, excepción a R27 justificada
  aquí): la versión la gobierna el BOM de Boot; sin `host` no se abre ninguna conexión.
- Nueva tabla `email_digest_subscriptions` (+ `_aud`, V50), tres códigos de auditoría con
  etiqueta en la consola, nueve variables de despliegue `SERENITY_MAIL_*` (compose,
  `.env.example`, `deploy-env-check`) y dos rutas públicas más en `PublicRoutes.PUBLIC_ANY`
  (las de los enlaces del correo, protegidas por su propio token).
- El paquete offline no trae Jakarta Mail hasta que el propietario lance `deps-cache.yml`;
  aquí se han compilado y probado con `spring-context-support` 6.2.9 y Angus Mail 2.0.3
  copiados a mano (Boot 3.5.16 gestiona Jakarta Mail 2.1.5 / Angus 2.0.5 en la CI).
- Lo que no hace, a propósito: ni verifica el correo del registro (sigue sin exigirse), ni
  envía nada más por correo (recuperación de contraseña, avisos del equipo). Cada uno de esos
  sería una decisión propia con su ADR.
