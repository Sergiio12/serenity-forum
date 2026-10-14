# ADR 0028 — El idioma vive en la cuenta: `user_settings.lang`, viaja con la sesión y decide el idioma de los correos

**Estado:** aceptada · **Fecha:** 2026-10-14 · **Versión:** 2.115.0

## Contexto

Tras los ADR 0026 (interfaz) y 0027 (respuestas del servidor), el idioma era una elección
**del navegador**: `localStorage['serenity.lang']` en la SPA y la cabecera `Accept-Language`
en cada petición. Funciona para lo que se responde a una petición, pero deja fuera dos cosas:

1. Lo que el servidor escribe **sin petición delante**: el correo de confirmación y el
   resumen semanal (ADR 0024) salen de un *scheduler* o de una transacción posterior, no
   hay cabecera que leer. Seguían en español para todo el mundo.
2. La elección **no acompaña a la persona**: otro navegador, otro dispositivo o un
   borrado de datos del sitio vuelven al idioma del navegador.

Opciones consideradas:

- **Deducir el idioma del último `Accept-Language` visto** y guardarlo en silencio al
  iniciar sesión. Guarda un dato sin que la persona lo pida y lo cambia solo (una sesión
  desde un navegador ajeno rompería el idioma del resumen). Descartado.
- **Columna en `forum_user`**. El idioma es una preferencia como las demás, no identidad,
  y `forum_user` tiene sombra `_aud` (ADR 0012): cada cambio de idioma dejaría una
  revisión. Descartado.
- **Columna en `user_settings`**, nula hasta que la persona elige. Es donde viven las
  preferencias, no tiene auditoría (no hace falta: no es un dato sensible ni de
  moderación), ya tiene DTO, petición parcial y pruebas. Elegida.

## Decisión

1. **V52 `ALTER TABLE user_settings ADD COLUMN lang VARCHAR(5)`** (H2 y espejo
   PostgreSQL). Nulo = «sin elección guardada»: en pantalla decide el navegador, por correo
   español. Solo se aceptan los idiomas que el foro habla (`@Pattern("es|en")`, mensaje
   «idioma no disponible»); añadir uno es añadir un diccionario y ampliar el patrón.
2. **Se guarda cuando la persona lo elige, no antes.** `PUT /api/members/me/settings
   {"lang":"en"}` desde el selector del pie o de Ajustes (`LanguagePreferenceService.choose`
   en la SPA): el navegador cambia al instante y, si hay sesión, se guarda en la cuenta; si
   el guardado falla la pantalla conserva el idioma nuevo y la cuenta el anterior, sin
   diálogo ni reintento manual. Un visitante anónimo sigue teniendo solo el `localStorage`.
3. **Viaja con la sesión.** `SelfDto.lang` sale en `POST /api/auth/login`, `POST
   /api/auth/register` y `GET /api/auth/me`; `AuthStore` lo aplica (`I18nService.set`) al
   entrar y en cada verificación de sesión. **La cuenta gana al navegador** cuando hay
   elección guardada; sin ella no toca nada. La tarjeta pública de miembro no lo lleva.
4. **Los correos se escriben en ese idioma.** `SettingsService.localeOf(user)` (`es` si
   nulo) alimenta `EmailDigestComposer` y `EmailDigestService`, que pasan por
   `ServerMessages.translate(plantilla, locale, args)` con el mismo diccionario plano del
   ADR 0027 (`i18n/en.json`, +22 claves). Las líneas del resumen guardan **plantilla y
   argumentos** (`Entry(threadId, title, MessageKey note, Object... noteArgs)`), de modo que
   un resumen compuesto una vez puede leerse en cualquier idioma; los encabezados de bloque
   son `MessageKey` para que `tools/i18n-map server-check` los vea.

## Consecuencias

- Un miembro que eligió inglés recibe en inglés la confirmación y el resumen semanal, y
  entra en inglés desde cualquier navegador. Quien nunca tocó el selector no nota nada:
  `lang` nulo, misma pantalla, mismos correos.
- La elección es **un dato de la cuenta**: entra en la exportación (`GET
  /api/members/me/export` ya serializa `UserSettingsDto`) y desaparece con la cuenta.
  No tiene auditoría ni historial.
- El criterio de prioridad «cuenta sobre navegador» tiene un caso límite asumido: si el
  `PUT` falla al cambiar de idioma, la siguiente verificación de sesión devuelve la
  pantalla al idioma guardado. Es coherente (la cuenta es la verdad) y el siguiente clic
  vuelve a intentarlo.
- Siguen en español a propósito las **notificaciones guardadas**, los **registros de
  moderación** y los *feeds* RSS/ICS: las notificaciones se escriben para un destinatario
  en el momento del hecho (traducirlas exige guardar plantilla y argumentos en la fila, no
  solo `lang`), y los *feeds* son públicos sin sesión. Quedan como trabajo posterior del
  mismo backlog (B-45), no como deuda silenciosa.
