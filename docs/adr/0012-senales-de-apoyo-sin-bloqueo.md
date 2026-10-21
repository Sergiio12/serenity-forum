# ADR 0012: señales de apoyo sin bloqueo

- **Estado**: aceptada
- **Fecha**: 2026-10-08
- **Decide**: cómo el foro reacciona cuando un mensaje puede indicar que un
  miembro está en riesgo: detecta, acompaña y avisa al equipo sin bloquear,
  sin diagnosticar y sin guardar más de lo necesario

## Contexto

Serenity es un foro de salud mental. Hasta ahora la única respuesta automática
a un texto era la automoderación (`automod`): un filtro de palabras que retiene
o rechaza mensajes que rompen las normas. Un mensaje como «quiero morirme» no
rompe ninguna norma —es una petición de ayuda— y el filtro, con razón, no lo
tocaba. Pero nadie lo veía tampoco: el equipo solo se enteraba si otro miembro
lo denunciaba como «rompe las normas», que es la categoría equivocada.

La página `/ayuda` lista las líneas de crisis de cada país, pero quien escribe
en un mal momento no va a buscarla.

## Decisión

Se añade el módulo `com.serenity.forum.safety`, separado de `automod` porque su
contrato es el opuesto:

| | Automoderación (`automod`) | Señales de apoyo (`safety`) |
|---|---|---|
| Qué busca | texto que rompe las normas | texto que puede indicar riesgo |
| Qué hace con el mensaje | lo retiene o lo rechaza | **nada**: se publica íntegro |
| Qué ve el autor | «expresión no permitida» | una tarjeta con recursos de ayuda, sin explicar por qué |
| Qué ve el equipo | cola de cuarentena | cola de señales, con extracto en vivo |
| Quién decide | el filtro (y luego el staff) | **siempre una persona** |

Principios que el código hace cumplir:

1. **Nunca bloquea.** `SafetySignalService.screen*` devuelve un booleano y
   persiste una señal; no lanza excepciones de negocio ni modifica el
   contenido. Se ejecuta dentro de la transacción de escritura: si la señal
   falla, falla también la publicación —preferimos no publicar un mensaje de
   riesgo sin que nadie se entere a publicarlo a ciegas—, pero no hay ninguna
   rama en la que el mensaje se rechace por su contenido.
2. **No diagnostica.** La tarjeta (`SupportCardComponent`) agradece, ofrece la
   línea 024, el 112 y `/ayuda`, y recuerda que el foro no sustituye la
   atención profesional. No menciona detección, filtros ni señales; una prueba
   lo comprueba. Se muestra como mucho una vez cada 45 minutos por sesión.
3. **Una persona cierra cada señal.** `POST /moderation/safety/{key}/review`
   exige un resultado (`SUPPORT_OFFERED`, `ESCALATED`, `NO_ACTION`,
   `FALSE_POSITIVE`) y deja rastro en el registro de moderación
   (`SAFETY_REVIEWED`) y en el de seguridad (`safety_signal_reviewed`).
4. **Minimización.** La señal guarda un puntero al contenido (ids), los
   términos que coincidieron y los metadatos de revisión; **no copia el
   texto**: el extracto se lee en vivo al mostrar la cola y desaparece con el
   mensaje. El registro de seguridad anota la señal sin los términos. No hay
   tablas `_aud`: una señal no es un registro cuya historia haya que
   reconstruir.
5. **Retención y borrado.** Las señales revisadas se borran a los 180 días
   (`@Scheduled`, `purgeReviewed`), y la eliminación de una cuenta borra todas
   sus señales (`eraseAllOf`). Ambas acciones quedan en el registro de
   seguridad.
6. **Privado es privado.** Las conversaciones privadas no se leen. La
   cobertura es: mensajes de hilo (apertura con su título, respuestas y
   ediciones), publicaciones del muro y sus comentarios.
7. **El equipo está exento**, igual que en los filtros de palabras: citan el
   léxico al escribir normas y cada cita sería una falsa alarma.
8. **Gravedad y ruido.** `HIGH` avisa por la campana a todo el equipo (una vez
   por miembro con señal abierta); `MEDIUM` solo entra en la cola y en sus
   contadores. Un contenido con señal abierta no genera otra.
9. **Los miembros también avisan.** La denuncia admite la categoría `CONCERN`
   («me preocupa esta persona»): además de la denuncia abre una señal
   `MEMBER_REPORT` de gravedad alta con la nota del denunciante.

### Léxico

`safety_terms` arranca con 30 expresiones en español e inglés (sin acentos,
en minúsculas; `WordMatcher.normalize` las compara igual que los filtros). La
administración las cura desde la pestaña de automoderación. Un léxico es una
herramienta roma: produce falsos positivos y se le escapan cosas. Por eso el
diseño admite ambos errores sin coste para la persona: un falso positivo es
una tarjeta amable y un vistazo del equipo; un falso negativo deja las cosas
como estaban antes de este ADR.

### Edición de mensajes

De paso se cierra un hueco de la automoderación: editar un mensaje no pasaba
por los filtros, así que un mensaje limpio podía reescribirse en lo que el
filtro rechaza. Ahora `PUT /posts/{id}` aplica las mismas reglas: `BLOCK`
rechaza la edición sin tocar el mensaje; `QUARANTINE` retiene una respuesta
editada como si fuera nueva (devuelve sus contadores, que la aprobación vuelve
a dar) y, en el mensaje de apertura —donde retener ocultaría la conversación
de todos—, pide reformular. El léxico de apoyo también lee las ediciones.

## Consecuencias

- Nuevas tablas `safety_terms` y `safety_signals` (V46, H2 y PostgreSQL),
  sin `_aud`.
- `PostDto` y `ProfilePostDto` ganan `supportOffered`; solo es `true` en la
  respuesta a quien escribe. Las lecturas y los terceros nunca lo ven.
- Nuevos `ModAction` (`SAFETY_*`), `NotificationType.SAFETY_SIGNAL` (solo
  staff; la campana abre la cola, no el mensaje), categoría de denuncia
  `CONCERN`.
- Permisos: la cola usa `moderation.reports`; el léxico, `admin.automod`. No
  se añade ninguna clave nueva al catálogo: la cola es parte de atender
  denuncias y el léxico es configuración de la automoderación.
  **Revisado en 2.136.0 (S-34):** `moderation.reports` es delegable a cuentas
  que no son equipo, y con ella viajaban la cola de señales y el historial de
  cualquier miembro. La cola, el resumen, el historial y la revisión exigen
  desde entonces `moderation.safety` («Revisar las señales de apoyo»), del
  equipo por defecto; el léxico sigue bajo `admin.automod`.
- Lo que este ADR **no** hace, deliberadamente: no usa ningún modelo de
  lenguaje ni servicio externo (el texto no sale del servidor), no puntúa
  personas, no automatiza ninguna acción sobre la cuenta, no escribe al autor
  en privado en nombre del equipo. Un `AiProvider` futuro podría proponer
  señales, pero con el mismo contrato: nunca bloquea, siempre revisa una
  persona.

## Alternativas descartadas

- **Tratar el riesgo como una regla `QUARANTINE` más.** Retiene el mensaje,
  es decir, silencia a quien pide ayuda. Rechazado por principio.
- **Guardar el texto en la señal.** Facilita la cola cuando el mensaje se
  borra, a cambio de conservar lo más sensible que escribe un miembro fuera
  de su control. Se prefiere mostrar «el contenido ya no está» (y la decisión
  del equipo queda en el registro).
- **Avisar al equipo también de las `MEDIUM`.** Con un léxico generalista la
  campana se convierte en ruido y deja de leerse. Los contadores de la pestaña
  hacen ese trabajo.
- **Leer las conversaciones privadas.** Es donde más riesgo real habría, y
  también donde la expectativa de privacidad es total. Queda fuera hasta que
  exista un consentimiento explícito que hoy no se pide.
