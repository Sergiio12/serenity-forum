# ADR 0030 — Las notificaciones guardan plantilla y argumentos y se componen en el idioma de quien lee

**Estado:** aceptada · **Fecha:** 2026-10-14 · **Versión:** 2.117.0

## Contexto

Los ADR 0026, 0027 y 0028 dejaron la interfaz, las respuestas del servidor y los correos
en el idioma de la persona. Quedaba lo que el servidor **escribe para después**: la
notificación de la campana se componía en español en el momento del hecho («nube_tinta
respondió en «Dormir mejor».») y se guardaba ya compuesta en `notifications.message`. Quien
leía en inglés veía la pantalla en inglés y el aviso en español; y como el texto nace en
una transacción de otra persona (quien responde, quien modera), no hay `Accept-Language`
que leer al escribirlo.

Opciones consideradas:

- **Guardar el texto ya traducido al idioma de la cuenta del destinatario.** Sencillo, pero
  congela el aviso en el idioma de aquel día: cambiar de idioma deja la campana mezclada,
  y una cuenta sin elección (`lang` nulo) seguiría recibiendo español aunque navegue en
  inglés. Descartada.
- **Guardar un código de tipo y que la SPA componga la frase.** Obliga a duplicar en el
  cliente las ~40 frases y sus argumentos (y a versionar ese contrato), rompe los lectores
  que hoy muestran `message` tal cual (SSE, Web Push, pruebas) y deja sin traducir los
  avisos anteriores. Descartada.
- **Guardar la plantilla española (clave del diccionario del servidor) y los argumentos
  aparte, y componer al leer.** Reutiliza el diccionario y el escáner de B-43, mantiene
  `message` como texto español para compatibilidad y para las filas antiguas, y permite que
  la campana siga `Accept-Language` mientras SSE y *push* siguen el idioma de la cuenta.
  Elegida.

## Decisión

1. **`notification.Notice`**: un *record* `Notice.of(plantilla, args…)` sustituye al
   `String message` en las dos sobrecargas de `NotificationService.notify(...)`. La
   plantilla es el texto español con marcadores `{n}`; los argumentos son texto libre (un
   nombre, un título, un extracto) que se muestra tal cual, o un `MessageKey` cuando es un
   sustantivo traducible («permanente», «Me encanta», «resuelta»/«descartada»). Quitar la
   sobrecarga de `String` obliga al compilador a convertir los 33 puntos de emisión; el
   escáner `tools/i18n-map server-check` conoce `Notice.of` y exige entrada en `en.json`
   para cada plantilla y rechaza concatenaciones.
2. **V53** añade a `notifications` (y a su sombra `_aud`) `template VARCHAR(300)` y
   `args VARCHAR(600)` (JSON: cadena = literal, `{"key": "…"}` = `MessageKey`), ambas
   nulas. `message` se conserva con el español compuesto: las filas anteriores no se
   tocan y se sirven como siempre; si la plantilla o los argumentos no caben, la fila
   nace sin plantilla y cae al español (el extracto de un mensaje privado puede ser largo).
3. **Se compone al leer.** `GET /api/notifications` traduce con el `Locale` de la
   petición (`ServerMessages.translate`, mismo resolutor que los errores); el evento SSE
   y el *push* —que no tienen petición delante— usan el idioma de la cuenta
   (`user_settings.lang`, ADR 0028), con español por defecto; el texto de reserva del
   *push* («Tienes una notificación nueva.») se traduce igual.
4. **Los *feeds* públicos** (`/api/feed/rss.xml`, `/api/events/calendar.ics`) traducen sus
   textos fijos (título, descripción del canal, «Abierto por {0} en «{1}».», nombre del
   calendario, «Enlace de reunión») con el `Locale` de la petición, declaran
   `<language>` acorde y responden `Vary: Accept-Language` para las cachés intermedias.
   Títulos y mensajes se citan como se escribieron.
5. **Los registros de moderación se quedan en español, a propósito.** `moderation_logs`
   es evidencia de auditoría: el detalle («"antes" → "después"», «Asignada a …») se guarda
   como lo escribió el sistema en su momento y no se recompone; la SPA ya traduce los
   códigos de acción (`ModAction`) y las etiquetas de la consola. Reescribir evidencia al
   leer la haría depender del diccionario vigente.

## Consecuencias

- Compatibilidad: sin cabecera o con `Accept-Language: es`, el JSON es byte a byte el de
  antes (mismo `message`); las pruebas que comparaban frases españolas siguen pasando.
- Añadir un idioma sigue siendo añadir un diccionario: las plantillas de notificación son
  41 claves más en `apps/api-java/src/main/resources/i18n/en.json`.
- Una notificación nueva se escribe con `Notice.of(...)`; una frase con dos formas
  («te ha mencionado.» / «te ha mencionado en «{1}».») son dos plantillas, no un texto
  ensamblado.
- Las etiquetas de las reacciones en la SPA (`core/reaction-kinds.ts`) son claves `tk()` y
  los botones del hilo y el diálogo «Quién reaccionó» las pasan por `t` (v2.118.0), con
  las mismas traducciones que la campana.
