# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado
[SemVer](https://semver.org/lang/es/). Cada ronda de desarrollo se documenta aquí y la versión del
proyecto (`apps/api-java/pom.xml`, `apps/web-angular/package.json`) se actualiza con ella.

## [2.202.0] — 2026-10-27

### Seguridad

- **Diez menciones por mensaje** (S-114, MEDIO, B-149): un mensaje avisa a los diez primeros
  miembros distintos que cita; el resto queda como texto. Una cuenta ya no puede hacer sonar
  miles de campanas por hora con un solo texto.
- **Restaurar una revisión es una edición más** (S-115, MEDIO, B-150): pasa por el filtro de
  palabras, la cuarentena, el léxico de apoyo y el bloqueo de cuentas en silencio o suspendidas, y
  ya no deshace una corrección del equipo sin pasar por los mismos controles.
- Centésima decimoquinta pasada: flujo en vivo y mantenimiento de notificaciones revisados sin más
  hallazgos.

## [2.201.0] — 2026-10-27

### Seguridad

- **El RSS respeta el aviso de contenido sensible** (S-113, BAJO, B-148): un primer mensaje que su
  autor marcó como sensible aparece en el canal con el aviso en lugar del extracto, como en el hilo,
  la búsqueda y «Novedades».
- Centésima decimocuarta pasada: estadísticas, trofeos y prefijos revisados sin más hallazgos;
  B-147 anota una instantánea para `GET /stats`.

## [2.200.0] — 2026-10-27

### Seguridad

- **Editar una publicación del muro pasa por el léxico de apoyo** (S-111, MEDIO, B-145): una
  publicación reescrita como petición de ayuda abre su señal y ofrece al autor la tarjeta de
  recursos, igual que al publicarla o que al editar un mensaje de hilo.
- **Techo de 500 miembros ignorados por cuenta** (S-112, BAJO, B-146); dejar de ignorar libera sitio.
- Centésima decimotercera pasada: señales de apoyo, exportación y diario de ánimo revisados sin más
  hallazgos.

## [2.199.0] — 2026-10-27

### Seguridad

- **Las conversaciones nuevas tienen presupuesto propio** (S-110, MEDIO, B-144): 10 por cuenta y
  hora además del de mensajes; responder a las ya abiertas no cambia. Una cuenta recién creada ya no
  puede hacer sonar la campana de cientos de miembros por hora.
- Centésima duodécima pasada: conversaciones privadas, presencia y configuración del sitio revisadas
  sin más hallazgos.

## [2.198.0] — 2026-10-27

### Seguridad

- **Las pestañas de la consola tienen techo** (S-109, BAJO, B-143): avisos y aislamientos muestran
  los 200 más recientes y la cola de cuarentena los 200 retenidos más antiguos —antes se servían
  enteras—; el contador del panel sigue siendo el total y la pestaña avisa cuando hay más.
- Centésima undécima pasada: estructura de foros, denuncias, notas del equipo y registro de
  moderación revisados sin más hallazgos.

## [2.197.0] — 2026-10-26

### Seguridad

- **El calendario y los recursos dejan rastro** (S-108, BAJO, B-142): publicar, editar o retirar
  un evento o una página de recursos queda en el registro de seguridad con quién, la referencia y
  el título (nunca la descripción ni los enlaces), con sus etiquetas en la consola.
- Centésima décima pasada: iCal público, validación de enlaces y vigilancia de hilos revisados sin
  más hallazgos.

## [2.196.0] — 2026-10-26

### Seguridad

- **Máximo 100 etiquetas vigiladas por miembro** (S-107, BAJO, B-141): la lista se lee entera en
  la barra lateral, en «Mis datos» y en cada resumen semanal; el tope evita que crezca sin fin. La
  página de la etiqueta explica el motivo cuando se alcanza.
- Centésima novena pasada: búsqueda, encuestas y etiquetas revisadas sin más hallazgos.

## [2.195.0] — 2026-10-26

### Seguridad

- **El Web Push es discreto** (S-106, MEDIO, B-139): un mensaje privado, una publicación o un
  comentario en el perfil avisan solo de quién y de qué; sanciones, avisos, resoluciones, señales y
  avisos de seguridad dicen únicamente «Tienes una notificación nueva.». Las respuestas, menciones,
  gracias, seguimientos, soluciones y etiquetas siguen llegando con nombre y título público. El
  texto completo espera en la campana, dentro de la sesión.
- **La auditoría de registros ya no nombra conversaciones privadas** (S-105, BAJO, B-140): una
  notificación de mensaje descartada se resume como «MESSAGE — conversación privada».
- Centésima octava pasada: entrega push, retención de notificaciones y resumen semanal por correo
  revisados sin más hallazgos.

## [2.194.0] — 2026-10-26

### Seguridad

- **Las listas de seguidores y seguidos se paginan** (S-104, MEDIO, B-138): `GET /members/{u}/followers`
  y `/following` devuelven páginas (`size` ≤ 100, 20 por defecto) en vez de la lista entera; eran las
  únicas lecturas públicas sin tope. **Cambio de forma de respuesta** (lista → `{items, page, size,
  totalElements, totalPages}`); la aplicación web se actualiza en la misma versión.
- Centésima séptima pasada: exportación «Mis datos», ajustes y presencia revisados sin más hallazgos.

### Interfaz

- Diálogo de seguidores/seguidos del perfil: carga de 40 en 40 con «Mostrar más»; la vista previa
  pide solo los nueve avatares que enseña (U-85).

## [2.193.0] — 2026-10-26

### Seguridad

- **Una invitación de un solo uso ya no puede entrar dos veces** (S-101, MEDIO, B-136): el código
  se quema bajo bloqueo de fila y se vuelve a juzgar; de dos altas simultáneas una entra y la otra
  recibe 409 y se deshace.
- **El modo de acceso se valida de forma estricta** (S-102, BAJO, B-137): un valor que no sea
  `PUBLIC` o `PRIVATE` devuelve 400 en vez de abrir el foro.
- **Acuñar una invitación pide reautenticación** (S-103, BAJO, B-137), como cambiar el modo de
  acceso; la consola repite la llamada tras el diálogo.
- Centésima sexta pasada: configuración del foro, invitaciones, rastro de auditoría y
  automoderación revisados sin más hallazgos.

## [2.192.0] — 2026-10-26

### Seguridad

- **El diario de ánimo no guarda versiones de la nota** (S-98, MEDIO, B-134): `mood` y `note` dejan
  de auditarse; la revisión solo conserva quién y cuándo. Las copias anteriores se retirarían con
  una migración V58 pendiente de decisión.
- **El diario se puede borrar** (S-99, MEDIO, B-134): `DELETE /mood/today` y `DELETE /mood`
  (historial incluido, sin anotación en la auditoría).
- **La nota de revisión de una señal de apoyo ya no se copia al registro de moderación** (S-100,
  MEDIO, B-135): el registro guarda el veredicto; la nota queda en la señal, dentro del permiso de
  señales y de su retención de 180 días.
- Centésima quinta pasada: perímetro del diario y de las señales revisado sin más hallazgos.

### Interfaz

- Widget de ánimo: «Borrar el de hoy» y «Borrar todo el diario» (con confirmación) (U-84).

### Mantenimiento

- El diario de ánimo pasa a su propio servicio HTTP (`MoodApi`, con su spec de contrato);
  `ForumApi` vuelve a caber en el límite del guard.

## [2.191.1] — 2026-10-26

### Seguridad

- Centésima cuarta pasada: exportación de datos, baja de cuenta (24 tablas cotejadas) y buscador
  revisados sin hallazgos; la búsqueda de mensajes excluye además, por defensa en profundidad, los
  hilos pendientes de revisión.

### Interfaz

- Al retirar del propio muro una publicación ajena (S-95), la confirmación dice quién la escribió.

## [2.191.0] — 2026-10-26

### Seguridad

- **Los dispositivos push retirados se olvidan y registrarlos tiene presupuesto** (S-97, BAJO,
  B-133): 20 registros por hora y cuenta (`429` después) y borrado nocturno, con revisiones, de las
  suscripciones retiradas o revocadas hace más de 30 días.
- Centésima tercera pasada: calendario, recursos y su ICS revisados sin más hallazgos.

### Interfaz

- Pie del muro en móvil: con cinco acciones, «Me gusta · Comentar» bajan a su línea a la derecha en
  lugar de apretarse (U-83).

## [2.190.0] — 2026-10-26

### Seguridad

- **La dueña del perfil puede retirar lo que otras personas escriben en su muro** (S-95, MEDIO,
  B-132): borrar sí, editar no; no cuenta como moderación. Hasta ahora solo la autora o el equipo
  podían hacerlo.
- **El «me gusta» del muro respeta «ignorar» y el aislamiento** (S-96, BAJO): quien está ignorada
  por la dueña o la autora, o aislada de la autora, no puede dejarlo (sí retirarlo); el aviso llega
  a quien escribió la publicación, no a la dueña del muro.
- Centésima segunda pasada: escritura, comentarios, edición y lectura del muro revisados sin más
  hallazgos.

### Interfaz

- **Pie de los mensajes reordenado** (U-82): en el hilo, herramientas y reacciones a la izquierda
  (menú, Solución, Citar, fichas, puntuación, «Quién reaccionó») y acciones principales a la
  derecha: Gracias · Me gusta · Otras reacciones · Responder. «Me gusta» es ahora un botón directo
  (antes solo existía dentro del selector). En el muro, «Me gusta» pasa a la derecha junto a
  «Comentar»; Editar, Eliminar y Denunciar quedan a la izquierda. Verificado en escritorio y móvil.

## [2.189.0] — 2026-10-26

### Seguridad

- **Quien abandona una conversación deja de leerla** (S-93, MEDIO, B-131): la historia que ve se
  congela en el momento de irse; lo que las demás personas escriban después no le llega ni por la
  URL ni por un aviso antiguo. La historia previa se conserva.
- **El aislamiento alcanza a las conversaciones ya abiertas** (S-94, BAJO): la persona aislada no
  puede seguir respondiendo en una conversación privada anterior a la sanción; recibe la misma
  frase genérica que «ignorar». La otra parte sí puede contestar.
- Centésima primera pasada: apertura, pertenencia, políticas de privacidad y tope de mensajes
  revisados sin más hallazgos.

### Interfaz

- El diálogo de «Abandonar conversación» dice exactamente qué se conserva: lo dicho hasta ahora, no
  lo que se diga después (es/en).

## [2.188.0] — 2026-10-26

### Seguridad

- **La puerta de sanción ya no nombra a nadie del equipo** (S-91, MEDIO, B-130): `GET /me/sanction`
  y la copia de la apelación que recibe su autora salen sin `issuedByUsername` ni
  `assignedToUsername`; la consola del equipo los conserva. Cierra el hueco que S-36 dejó abierto
  en la pantalla que más lee una persona recién suspendida.
- **La consulta de cuentas relacionadas firma con quien la hace** (S-92, BAJO): el rastro anota la
  administradora como actor y la cuenta consultada en el detalle.
- Centésima pasada: denuncias, permisos delegados, notas de miembro y cuentas relacionadas revisadas
  sin más hallazgos.

### Interfaz

- Puerta de sanción: «Emitida por: El equipo de moderación» y, con la apelación pendiente, «El
  equipo la tiene en su cola; te avisaremos con la decisión.» (es/en).

## [2.187.0] — 2026-10-26

### Seguridad

- **El rastro de seguridad deja de guardar la dirección del acceso nuevo** (S-90, BAJO, B-129):
  `login_new_address` anota la red (`/24` o `/48`) en lugar de la IP completa, que solo llega al
  titular por campana y correo; el historial de accesos caduca a los 90 días y la baja lo borra,
  pero el rastro es para siempre. `LoginIpMaintenance` caduca con la misma ventana las filas
  antiguas que aún la llevaban.
- Nonagésima novena pasada: exportación de datos, petición y cancelación de baja y tumba revisadas
  sin más hallazgos.

## [2.186.1] — 2026-10-26

### Seguridad

- Nonagésima octava pasada: calendario comunitario (`/api/events`, `.ics`) y recursos por categoría
  revisados sin hallazgo (escrituras solo del equipo, borrado blando oculto en toda consulta,
  enlaces solo `http(s)` y `.ics` sin inyección de propiedades).

### Interfaz

- Cerrar una encuesta muestra el motivo que da la API cuando se rehúsa (hilo ya no visible, sin
  permiso), en vez del aviso genérico; el voto ya lo hacía.

### Mantenimiento

- Se retira del repositorio la captura de trabajo `.tmp-card.png` que se coló en una versión anterior.

## [2.186.0] — 2026-10-26

### Seguridad

- **La encuesta sigue la visibilidad de su hilo** (S-89, BAJO): votar o cerrar la encuesta de un hilo
  en cuarentena responde `404` a quien no sea su autor ni del equipo, como la propia página del hilo;
  antes un id adivinado permitía votar y leer pregunta, opciones y recuento de contenido aún no
  publicado. El borrado se trata igual que en la página (el equipo sí lo alcanza).

### Interfaz

- Cuando la API rehúsa un seguimiento (S-88), el perfil y la tarjeta de miembro muestran el motivo que
  da la API en vez del aviso genérico; la tarjeta, que antes se quedaba callada, también lo anuncia.


### Seguridad

- **Ignorar también cierra el seguimiento** (S-88, BAJO): quien ha sido ignorado no puede seguir a
  la persona que le ignora (`403` con el texto genérico) y, al ignorar, se retira el seguimiento que
  ya tuviera sobre ti. Hasta ahora era la única puerta abierta: la campana callaba, pero el nombre
  seguía en tu lista de seguidores.

### Interfaz

- Recorrido a 360 px de mensajería, nueva conversación, ajustes, notificaciones, búsqueda, novedades,
  miembros, hilo, hilo nuevo, moderación y administración: sin desbordamientos ni recortes. Único
  retoque: el lema del pie se traduce cuando es uno de los predeterminados («Foro comunitario de
  salud mental»), en vez de mezclar castellano e inglés; un lema escrito por el equipo sale tal cual.


### Seguridad

- **La tarjeta de miembro olvida lo que leyó otra sesión** (S-87, BAJO): la caché de perfiles de
  la tarjeta emergente (tres minutos, en memoria de la pestaña) se sella con la época de sesión;
  un inicio o cierre de sesión en la misma pestaña invalida lo leído antes, así que «Te sigue»,
  el botón Seguir o las chapas de sanción que ve el equipo no se muestran a quien llega después.

### Interfaz

- **El nombre vuelve a la tarjeta de miembro** (U-80): la portada teñida se pintaba por encima del
  nombre de usuario —solo se veía el avatar— en cualquier ancho y tema. La cabecera que se monta
  sobre la portada queda posicionada; una prueba vigila la regla.


### Interfaz

- **Perfil en móvil** (U-79): desde la 2.140.0 la portada de un perfil visto a ≤ 920 px no mostraba
  el avatar y la cara de 168 px quedaba al final de la página, detrás del muro (la regla que lo
  escondía estaba dentro de la consulta de escritorio en vez de la de móvil). El avatar vive ahora
  en la portada, junto al nombre, a cualquier ancho; la copia grande de la lateral desaparece.
  Escritorio byte a byte igual.
- La frase de presencia «viendo un perfil de miembro» se traduce entera: las etiquetas de sección
  (`core/presence-sections`) pasan a ser claves del diccionario (25 entradas en inglés) y el
  perfil las pasa por el `t` pipe; una prueba comprueba que todas tienen traducción.


### Seguridad

- **Presupuesto para la subida de avatar** (S-86, BAJO): 12 por cuenta y hora, contadas antes de
  decodificar la imagen; al pasarse, `429` con `Retry-After`. El resto de la cadena (cabecera
  real, techo de píxeles antes de decodificar, recodificación a JPEG sin metadatos, clave
  aleatoria, entrega con tipo fijo y `nosniff`) se revisó sin hallazgos.

### Internacionalización

- Los mensajes de los presupuestos por hora (hilos, respuestas, muro, mensajes, reportes,
  reacciones, avatar) y el de la exportación diaria se traducen al inglés como cualquier otro
  error; el escáner del servidor reconoce ahora `guard(…)` y `new FloodingException(…)`.

## [2.182.0] — 2026-10-26

### Seguridad

- **Cadena de compilación sin avisos** (S-85, BAJO). `npm audit fix` (`body-parser`, `fast-uri`,
  `serialize-javascript`, `qs`) y un `overrides` de `vite` 8.3.5 —`@angular/build` 22.2.4 lo
  fija en 8.3.0— dejan `apps/web-angular` y `tools/ui-audit` en 0 avisos; la excepción de
  `braces` desaparece de `.deps-audit.json`, que queda sin excepciones npm. Nada de esto se
  despliega: afecta al servidor de desarrollo y a la compilación.
- Revisadas sin hallazgo la exportación de datos (solo mensajes propios, `@StepUp`, presupuesto
  diario, `no-store`) y la baja de cuenta (lápida + borrado de 14 tablas personales, campos
  sensibles fuera de la historia de revisiones). Avisos Maven: solo los dos ya aceptados.

## [2.181.0] — 2026-10-26

### Seguridad

- Revisada la mensajería privada por sus límites (destinatarios, participantes fijos, bloqueo
  posterior a la apertura, abandono, presupuesto por hora): sin hallazgos; detalle en la pasada 92
  de `docs/security/AUDITORIA-2026-10.md`.

### Interfaz

- **El filtro de palabras dice dónde está el problema.** Cuando lo que coincide no es el cuerpo
  del mensaje, la respuesta nombra el campo: «Hay una expresión no permitida por las normas del
  foro en la firma / las etiquetas / la encuesta / el motivo de la edición». Traducido también en
  inglés.

## [2.180.0] — 2026-10-26

### Seguridad

- **El filtro de palabras cubre etiquetas, encuestas y motivos de edición** (S-84, BAJO). Una
  etiqueta nueva, la pregunta y las opciones de una encuesta y el motivo que acompaña a una
  edición son textos públicos escritos por el miembro: pasan ahora por las mismas reglas de
  automoderación que un mensaje (coincidencia ⇒ `400`, nada se crea, el equipo exento). Con esto
  queda cerrado el inventario de textos que un miembro escribe y los demás leen; los mensajes
  privados se dejan fuera a propósito (solo los ven sus participantes, que tienen bloqueo y
  denuncia).

## [2.179.0] — 2026-10-26

### Seguridad

- **El filtro de palabras también cubre el perfil** (S-83, MEDIO). Biografía, ubicación y firma
  (`PUT /api/members/me`) y la sección de presencia que se muestra como «viendo …»
  (`POST /api/presence/ping`) pasan ahora por las mismas reglas de automoderación que un mensaje:
  coincidencia ⇒ `400`, el equipo exento y el intento contado en la regla. La sección de presencia
  queda además limitada a texto llano (letras, cifras, espacios y puntuación ligera), de modo que
  un cliente manipulado no puede colocar etiquetas ni enlaces en el perfil.
- Revisadas las escrituras automáticas del cliente (latido de presencia, `last_seen`, sondeos):
  acotadas por diseño; no procede un presupuesto global de escrituras.

## [2.178.0] — 2026-10-26

### Seguridad

- **Rescate de buzón desde la consola** (S-82, BAJO; ADR 0046). Para quien perdió el buzón y la
  contraseña: la administración, tras comprobar la identidad por otro canal, anota la nueva
  dirección y el motivo («Cambiar correo…» en Miembros, con reautenticación) y el foro envía a
  esa dirección **el mismo enlace** de 24 horas; la cuenta no cambia hasta que el buzón nuevo lo
  abra, el buzón antiguo y la campana reciben aviso, y el motivo queda en el registro de
  moderación (`CHANGE_EMAIL`) y en la auditoría. El equipo nunca fija la dirección directamente.

### Perfil

- La tarjeta flotante del miembro muestra los **días en la comunidad** junto a mensajes, hilos,
  reacciones, seguidores y puntos: la misma cifra que el perfil.

## [2.177.0] — 2026-10-26

### Seguridad

- **Cambiar la dirección de correo de la cuenta** (S-81, MEDIO; ADR 0046). La dirección a la
  que van la recuperación de contraseña y todos los recibos de seguridad no se podía cambiar.
  Ahora, desde Ajustes › Cuenta: se pide con la contraseña, el buzón nuevo confirma con un
  enlace de 24 horas y un solo uso (atado al hash de la contraseña y a la dirección actual: si
  la contraseña cambia entre medias, el enlace muere) y el buzón antiguo recibe aviso al pedirlo
  y al confirmarse. Una dirección ya registrada responde igual que una libre y su dueño recibe
  una nota; tres peticiones por cuenta y hora. El resumen semanal se da de baja al cambiar (el
  consentimiento era de la dirección anterior). Sin correo saliente el cambio se aplica con la
  contraseña. Auditoría `email_change_requested` / `email_changed` con direcciones enmascaradas.
- Revisadas sin hallazgo las cabeceras de los correos salientes (asuntos con el nombre del foro,
  iCal de eventos): `jakarta.mail` pliega los saltos de línea como continuación.

## [2.176.0] — 2026-10-26

### Seguridad

- **La campana olvida** (S-80, BAJO). No existía retención de notificaciones: cada reacción,
  respuesta o seguimiento dejaba para siempre una fila con nombre de usuario, título y extracto,
  más su revisión. `NotificationMaintenance` purga cada noche los avisos leídos hace más de 90
  días, los descartados hace más de 30 y cualquiera de más de un año, junto con su historial.
  Revisado sin hallazgo el rastro que deja una baja en las bandejas ajenas (ADR 0018).

### Perfil

- **«Actividad reciente» crece con el mismo historial que «Publicaciones»**: la línea de tiempo
  se alimenta de las páginas cargadas y ofrece su propio «Cargar más», que pide hilos y mensajes
  a la vez (solo lo que falte de cada uno).

## [2.175.0] — 2026-10-26

### Seguridad

- **Gracias y «me gusta» de muro entran en el presupuesto social y no repiten el aviso** (S-79,
  MEDIO). Tras cerrar las reacciones y los seguimientos (S-78), quedaban tres alternadores que
  hacían sonar la campana ajena en bucle: `POST /posts/{id}/thank`, el «me gusta» de una
  publicación de muro y el de un comentario. Ahora comparten `posting.social-actions-per-hour`;
  las gracias avisan una sola vez por mensaje y los «me gusta» de muro, una vez al día por
  persona (varios en un mismo perfil el mismo día son un solo aviso).

### Perfil

- **La pestaña «Publicaciones» recorre todo el historial del miembro.** Las cifras de los
  filtros son ya las reales (hilos abiertos, mensajes escritos) y bajo la lista aparece «Cargar
  más · Mostrando n de total»: la primera pulsación sustituye la vista previa de cinco por
  páginas de veinte desde `GET /api/members/{u}/threads` y `…/posts` (públicas, del más
  reciente al más antiguo, con el mismo filtro de visibilidad que el resumen). «Ver todo su
  contenido» sigue llevando a la búsqueda.

## [2.174.0] — 2026-10-26

### Seguridad

- **Reaccionar y seguir ya no sirven como timbre de acoso** (S-78, MEDIO). Ninguna de las dos
  acciones pasaba por un presupuesto y cada alta creaba un aviso nuevo con su evento en vivo y
  su Web Push por dispositivo: quitar y volver a poner una reacción en bucle hacía sonar el móvil
  de otra persona a coste cero. Ahora comparten el presupuesto `posting.social-actions-per-hour`
  (120 por cuenta y hora; `429` con `Retry-After`) y, además, el foro no repite el aviso cuando
  ese mismo miembro ya avisó a esa persona por ese mismo objeto (`notifyOnce`): deshacer y
  rehacer no vuelve a sonar. Nada cambia para el uso normal.

## [2.173.0] — 2026-10-26

### Seguridad

- **La salida Web Push rechaza también los rangos internos que el JDK no marca** (S-77, BAJO).
  Antes de cada envío el foro resuelve el endpoint que registró el miembro y descarta loopback,
  enlace local, RFC 1918 y multidifusión; ahora descarta además IPv6 de uso local (`fc00::/7`,
  el de las redes de contenedores y de los metadatos de instancia IPv6), CGNAT
  (`100.64.0.0/10`), `198.18.0.0/15`, `192.0.0.0/24`, `0.0.0.0/8` y las direcciones IPv4
  embebidas en IPv6 (`64:ff9b::/96`, `2002::/16`). Nuevo `security/PrivateNetwork`, único punto
  para cualquier petición saliente cuyo destino elija un miembro.
- Revisados sin hallazgo los presupuestos de alta, restablecimiento y verificación de correo
  (por IP y por cuenta; respuestas uniformes; enlaces de un solo uso).

## [2.172.0] — 2026-10-26

### Seguridad

- **El restablecimiento de contraseña por correo deja recibo** (S-75, MEDIO). Al confirmar el
  enlace, el foro ya cerraba las sesiones y auditaba `password_reset`, pero no avisaba al dueño:
  quien tuviera acceso pasajero al buzón podía cambiar la contraseña y borrar los correos sin
  dejar rastro visible. Ahora llega «Contraseña restablecida en …» (sin enlaces, nunca un
  oráculo: los intentos fallidos no envían nada), como el resto de cambios de credencial.
- **Techo de ocho dispositivos push por cuenta** (S-76, MEDIO). Cada notificación es una
  petición HTTPS por dispositivo registrado; sin límite, una cuenta podía apuntar miles de
  «endpoints» a un host ajeno y usar el foro como origen de la inundación. Al registrar el
  noveno dispositivo se retira el más antiguo (los navegadores rotan endpoints; los nuevos son
  los vivos). Las llaves de acceso ya tenían techo (5).

### Interfaz

- La tarjeta de miembro muestra también los **hilos abiertos** junto a mensajes, reacciones,
  seguidores y puntos; las cinco cifras caben sin recortar etiquetas.

## [2.171.0] — 2026-10-26

### Seguridad

- **Inscribir o retirar un segundo factor exige una prueba reciente de credenciales** (S-74,
  ALTO). `POST /api/auth/2fa/setup`, `/2fa/enable`, `/2fa/disable`, `POST /api/auth/passkeys/options`
  y `POST /api/auth/passkeys` aceptaban cualquier sesión válida: con un token robado (un
  dispositivo desatendido, un volcado de `sessionStorage`) se podía inscribir un autenticador
  que el dueño no tiene —y dejarlo fuera en el siguiente acceso— o añadir una llave propia que
  sobrevive al cambio de contraseña. Ahora llevan `@StepUp` (ADR 0044, ventana de 10 minutos):
  la SPA abre el diálogo de reautenticación y repite la petición sin cambios de pantalla.
  `DELETE /api/auth/passkeys/{id}`, `change-password` y la baja de cuenta ya exigen la
  contraseña en cada llamada y no se duplican. `StepUpFlowTest` fija los cinco 403 con token
  viejo y la inscripción tras reautenticar.
- La versión de token (`tokenVersion`), que invalida las sesiones, se incrementa ahora sobre
  la fila bloqueada (`findByUsernameForUpdate`) en el cambio de contraseña, el cierre de
  sesiones, el cierre de las demás y el restablecimiento por correo: dos revocaciones en el
  mismo instante desde dos dispositivos ya no pueden leer el mismo valor y dejar vivo un token
  que ambas querían matar (ADR 0045).

## [2.170.0] — 2026-10-26

### Añadido

- **Perfil: la pestaña «Información» cuenta algo**. Hasta ahora era una lista de pares
  clave-valor que repetía la columna lateral (rango, mensajes, seguidores…) y mostraba guiones
  en los datos vacíos. Ahora son tres tarjetas construidas con el perfil que la página ya tiene
  (ninguna petición nueva): **«Sobre {nombre}»** —biografía, la firma tal y como se ve bajo sus
  mensajes, y solo los datos que la persona comparte (ubicación, género, cumpleaños, alta y
  última conexión); a quien le falta algo en su propio perfil se le ofrece completarlo, sin
  obligar—; **«En cifras»** —días en la comunidad, mensajes, hilos abiertos, reacciones,
  mensajes por semana y reacciones por mensaje (en blanco mientras no se puedan medir),
  seguidores, siguiendo, puntos—; y **«Trayectoria»** —la cronología de la persona: alta,
  trofeos con su fecha y puntos, último hilo y última respuesta—. Componente propio
  (`profile-about`) con la lógica pura en `profile-insights.ts` y sus pruebas.
- API: `GET /api/members/{username}` añade `signature` (misma regla que bajo los mensajes) y
  `threadCount` (hilos visibles abiertos).

### Corregido

- La etiqueta «Cumpleaños» del perfil se traducía como «Birthdays» (la clave era la del
  calendario): ahora «Fecha de cumpleaños» → «Birthday».

### Seguridad

- S-73 (comprobado, sin hallazgo): el perfil de otra persona no lleva correo, última IP ni
  fecha de nacimiento completa, y la firma nueva respeta el ajuste «firma apagada» en el perfil
  igual que bajo los mensajes (`MemberCardPrivacyTest`). Los campos personales de `users`
  (biografía, ubicación, firma, género, nacimiento) están fuera de Envers por minimización
  (`@NotAudited`), así que el «historial de ediciones del perfil» que quedaba en el backlog se
  descarta: no existe tal historial, a propósito.

## [2.169.0] — 2026-10-26

### Corregido

- **La misma escritura dos veces en el mismo instante respondía 500** (S-72, MEDIO). Seguir a
  alguien, agradecer un mensaje, vigilar una etiqueta, pedir el resumen por correo o registrar el
  mismo nombre desde dos pestañas a la vez: el servicio comprobaba «todavía no» para las dos
  peticiones y la restricción única de PostgreSQL detenía la segunda al confirmar; esa excepción
  (`DataIntegrityViolationException`) no tenía quien la atendiera y acababa en el 500 genérico
  con traza de error e incidente técnico. Medido en PostgreSQL 16 con `PostgresConcurrencyTest`:
  `follow=[201, 500]`, `thank=[200, 500]`, `register=[201, 500]`. Ahora responde `409` con el
  mismo contrato que la secuencial («Esa operación ya se había realizado o choca con un dato
  existente.») y un WARN sin incidente; y una transacción abortada por un bloqueo —interbloqueo o
  espera agotada, posible desde los bloqueos de fila de la 2.168.0— responde `409` con
  `Retry-After: 1` en lugar de 500. Tras el cambio: `follow=[201, 409]`, `thank=[409, 200]`,
  `register=[201, 409]`, cero errores no controlados en el registro.

## [2.168.0] — 2026-10-26

### Corregido

- **Los contadores se perdían bajo peticiones simultáneas en PostgreSQL** (S-71, ALTO).
  `like_count`, `likes_received`, `reply_count` y `post_count` se movían con «leer, sumar uno,
  escribir» en memoria; H2 atiende una petición cada vez y nunca lo mostró, PostgreSQL atiende
  en paralelo y ganaba la última escritura: ocho respuestas a la vez dejaban `reply_count = 1`
  (comprobado con `PostgresConcurrencyTest`, nuevo en `make postgres-smoke`). Ahora la fila se
  bloquea (`SELECT … FOR UPDATE`) en su primera carga dentro de la transacción, en orden fijo
  mensaje → hilo → miembro (ADR 0045): `findByIdForUpdate`/`findByUsernameForUpdate` en los
  repositorios, `requireUserForUpdate`/`requireThreadForUpdate` en los servicios, y
  `common/RowLocks` para releer bajo bloqueo lo que ya estaba cargado (borrado de mensajes,
  liberación de la cuarentena). Con el bloqueo, ocho reacciones y ocho respuestas simultáneas
  dejan exactamente 8, 8 y 8 en PostgreSQL 16.

## [2.167.0] — 2026-10-26

### Añadido

- **Tarjeta de miembro: «Última publicación»**. Al pulsar un nombre, la tarjeta añade una línea
  con lo último que escribió la persona —«Último hilo» o «Última respuesta», su antigüedad y el
  título como enlace— calculada con el perfil que la tarjeta ya carga (sin petición nueva). El
  mensaje de apertura de un hilo propio cuenta como el hilo aunque la base lo feche unos
  milisegundos después. Comprobado en claro y oscuro sobre datos reales.

### Seguridad

- Pasada 78 (S-70): **barrido de SQL nativo con el motor real a mano**. Las 10 consultas
  `nativeQuery`, las de `EntityManager` (`PersonalDataEraser`, `EmailVerificationMaintenance`,
  índice de búsqueda) y las de `JdbcTemplate` (`RecordAuditRepository`) van parametrizadas; los
  únicos fragmentos concatenados salen de enumeraciones (`entity.table()`) o de un `switch`
  cerrado (orden de la búsqueda), y el prefijo `LIKE` del índice solo recibe letras y dígitos
  del analizador. Sin hallazgo de inyección ni de sintaxis no portable. El smoke de PostgreSQL
  comprueba además que al restaurar un hilo vuelven **todos** sus mensajes: el restore los busca
  por el instante exacto del borrado y el motor debía devolver el mismo `timestamp` que recibió
  (`PostgresWriteSmokeTest`, moderación: 41 pasos).

## [2.166.0] — 2026-10-26

### Añadido

- **Perfil › «Publicaciones» como línea de tiempo**. Las dos listas de la pestaña (hilos y
  mensajes) usan los mismos elementos que «Actividad reciente» (B-98): icono, verbo («Abrió un
  hilo en {categoría}», «Respondió en»), título y hora relativa; los hilos muestran su número de
  respuestas y los mensajes, que hasta ahora no tenían fecha, la enseñan junto al extracto
  (`<time datetime>`). Sin cabeceras de día: `.timeline--flat`. Comprobado en 1280 px y 390 px.

### Seguridad

- Pasada 77 (S-69): **las escrituras de seguridad de cuenta sobre PostgreSQL**. Tras S-67
  (una transacción `readOnly` que escribía), `PostgresWriteSmokeTest` incorpora una cuarta
  historia con las rutas posteriores a la 2.104: reautenticación con contraseña, exportación con
  `@StepUp`, cierre de las demás sesiones, alta/baja del segundo factor TOTP, registro y retirada
  de una llave de acceso (WebAuthn simulado por `FakeAuthenticator`), reautenticación con llave,
  restablecimiento de contraseña por correo y la cola de auditoría que deja todo ello. 17 pasos,
  todos `2xx` en PostgreSQL 16: ninguna divergencia respecto a H2. `FakeAuthenticator` pasa a ser
  reutilizable fuera de `auth` y `security/TotpCodes` da el código TOTP vigente a otras pruebas.

## [2.165.0] — 2026-10-25

### Corregido

- **La exportación de datos propios fallaba con `500` en PostgreSQL** (S-67, ALTO). Desde la
  2.157.0 `MemberExportService.export` avisaba al titular (notificación + correo + auditoría)
  dentro de una transacción `readOnly`; H2 deja pasar la inserción, PostgreSQL la rechaza
  (`cannot execute INSERT in a read-only transaction`) y el derecho de portabilidad quedaba
  roto en el motor de producción. La transacción ya no es de solo lectura. Lo destapó
  `make postgres-smoke`, que vuelve a ejecutarse en el entorno del agente (bundle con
  `postgresql-42.7.7` y `flyway-database-postgresql-11.7.2`, SHA-1 cotejado con Maven Central).

### Seguridad

- Pasada 76 (S-68): **semilla de demostración sobre PostgreSQL**. El perfil `postgres` sin
  `prod` heredaba `seed-demo-data: true`: sobre una base real vacía creaba `admin` y cinco cuentas
  más con la contraseña publicada en el repositorio. Ahora `application-postgres.yml` la apaga
  salvo `SERENITY_SEED_DEMO_DATA=true`, y `DemoSeedPolicy` garantiza que con `prod` activo la
  semilla nunca se escribe, sea cual sea el orden de los perfiles o el valor de la variable.
  `PostgresProfileTest` liga el YAML real (postgres solo → no; con la variable → sí; desarrollo →
  sí; `prod,postgres` + variable → no). Los smoke de PostgreSQL piden la semilla explícitamente.
  Revisado además sin hallazgo: ningún otro método `readOnly` escribe (la auditoría usa
  `REQUIRES_NEW`; el reenvío de verificación no toca la base).

## [2.164.0] — 2026-10-25

### Seguridad

- Pasada 75 (S-66): **la clave de firma de desarrollo en un despliegue**. `application-prod.yml`
  ya impedía heredar el secreto JWT publicado en `application.yml` (riesgo aceptado como S-09), pero quedaban dos
  huecos: un despliegue que activara `postgres` sin `prod` —base real, clave pública— y un
  operador que rellenara `SERENITY_JWT_SECRET` pegando el literal del repositorio. Con esa clave
  cualquiera firma un token de administrador. `SigningKeyGuard` conoce el literal y aborta el
  arranque con `prod` o `postgres` activos; en desarrollo sólo avisa en el log.
  `SigningKeyGuardTest` liga el `application.yml` real para que la constante no se desvíe.
  Revisados además, sin hallazgo: `@RequestParam` libres (todos acotados o validados contra
  listas cerradas), cabeceras leídas (`X-Request-Id` saneado, `X-Forwarded-For` sólo con saltos
  declarados), tope de píxeles y formato real del avatar, reinicio de contraseña (HMAC ligado al
  hash, 1 h, 3/h por cuenta, 202 uniforme) y consumo único del TOTP en el inicio de sesión.

### Mejorado

- **«Actividad reciente» del perfil** (B-98): línea de tiempo agrupada por día («Hoy», «Ayer»,
  «12 sep»), cada entrada con su verbo («Abrió un hilo en {foro}» / «Respondió en»), la hora,
  el título enlazado y, en las respuestas, el extracto recortado a dos líneas. Antes era una
  lista plana con el icono sin explicar y la fecha completa repetida en cada fila.

## [2.163.1] — 2026-10-25

### Seguridad

- Pasada 74 (S-65): **composición de SQL dinámico y consultas nativas**. Revisadas las seis
  consultas `nativeQuery` (filtros de palabras, suscripciones push y de resumen, mensajes, hilos,
  términos de seguridad) y el constructor de la búsqueda indexada: todas ligan parámetros; el
  `ORDER BY` de la búsqueda sale de un `switch` sobre la lista cerrada `relevance|newest|oldest|replies`
  (cualquier otro valor es `400` antes de llegar a SQL) y el analizador sólo deja pasar letras y
  dígitos, de modo que ningún `%`, `_`, `!` ni `\` alcanza los `LIKE` de prefijo. Sin hallazgo;
  queda `SearchAnalyzerTest.queryTermsNeverCarryLikeWildcardsOrEscapes` como guardia de esa
  propiedad. El tamaño del cuerpo JSON ya estaba acotado (S-23) y nginx lo refuerza con `2m`.

### Mejorado

- **Clasificación** (B-97): el podio y cada fila llevan el tinte de su rango (o del equipo y la
  administración), como el directorio y el perfil; el título de la fila es la placa compacta en
  vez de texto suelto; «Mi puesto» traduce el título y el siguiente peldaño y enlaza a «Ver quién
  tiene este rango» en el directorio. Hasta ahora los títulos de esta página se mostraban en el
  idioma del servidor aunque la interfaz estuviera en inglés.

## [2.163.0] — 2026-10-25

### Seguridad

- Pasada 73 (S-64): **comodines en el filtro por nombre**. Las tres consultas `LIKE` sobre el
  nombre de usuario (`/members?q=`, también con `rank=`, y la búsqueda rápida y por miembros)
  pasaban lo tecleado tal cual: `%` listaba el directorio entero, `_` valía por cualquier
  carácter (`a_b` encontraba `axb`) y una barra invertida final —el carácter de escape por
  defecto— es un error de base de datos en PostgreSQL (`500`), invisible en H2. Ahora
  `LikePattern.literal` escapa `!`, `%` y `_` y las consultas declaran `escape '!'`, sin
  depender del dialecto; las consultas derivadas de Spring Data (`tags`) ya escapaban.
  `MemberDirectoryFlowTest` cubre `%`, `_`, `\`, `!` y la combinación con `rank`.

### Mejorado

- **Bloque «Rango» del perfil** (B-95): enlace «Ver quién tiene este rango» al directorio
  acotado al peldaño del miembro (o al equipo), subrayado con el tinte del bloque, como ya
  hacía la tarjeta.

## [2.162.0] — 2026-10-25

### Seguridad

- Pasada 72 (S-63): **topes de las lecturas públicas**. Para cada ruta `GET` abierta al
  invitado que deja elegir cuánto leer (`size`, `limit`, `windowDays`…, nombres tomados de las
  firmas del mapeo vivo), se piden `1000000`, `2147483647`, `0` y `-5` con recursos reales
  detrás de las variables de ruta (foro, hilo, etiqueta, miembro). Las 15 lecturas responden
  `200` acotadas a 100 elementos como máximo (o `400` en `similar`), ninguna `5xx` y ninguna
  quedó sin probar por un `404`. Sin hallazgos; queda `PublicListCapsTest` como guardia.

### Mejorado

- **Tarjeta de miembro** (B-93): junto al progreso de rango, el enlace «Ver quién tiene este
  rango» abre el directorio acotado al peldaño del miembro (o al equipo si es del equipo),
  subrayado con el tinte de la tarjeta y texto en color legible.

## [2.161.0] — 2026-10-25

### Seguridad

- Pasada 71 (S-62): **perímetro anónimo**. Recorriendo el mapeo vivo, las 56 rutas que
  `PublicRoutes.isPublic` abre al invitado (variables de ruta rellenas, cuerpo `{}` donde se
  exige) responden un estado deliberado: 27×`200`, 14×`404`, 12×`400`, 1×`204`, 1×`403`
  (`/api/metrics` sin token) y un único `401`, el canal SSE que exige su ticket de un solo
  uso. Ningún manejador público desreferencia el principal sin guarda: ni un `5xx`. Queda
  `AnonymousReadPerimeterTest` como guardia junto a `StaffPerimeterTest`.

### Mejorado

- **Escalera de títulos en `/trofeos`** (B-91): cada peldaño es ahora un enlace a
  `/miembros?rango=<slug>` («Pulsa un peldaño para ver quién está en él»), con el icono y el
  tinte de su placa (`_rank-tints.scss`) y la etiqueta traducida; el peldaño actual y los
  superados se distinguen sobre el mismo tinte. `GET /api/trophies/titles` publica además
  `slug` (añadido compatible).

## [2.160.0] — 2026-10-25

### Añadido

- **Filtro por rango en el directorio de miembros** (B-89). `GET /api/members?rank=` acota a
  `team` (equipo, por rol) o a un peldaño de la escalera (`new`…`legend`, por puntos de
  trofeo); se combina con `q` y `sort`, y un valor desconocido responde `400` como un orden
  desconocido. En la SPA, una fila de chips teñidos con la paleta de rango
  (`_rank-tints.scss`) bajo las pestañas de orden: `?rango=` en la URL, repulsar quita el
  filtro, el subtítulo cuenta «n miembros tienen el rango …» y un rango vacío explica que se
  gana con puntos y enlaza a `/trofeos`. Con un rango acotado la lista no marca podio. El
  *slug* vive en `MemberTitle` (API) y en `MEMBER_TITLES[].slug` (SPA); la prueba de paridad
  comprueba también los slugs y que el modificador CSS deriva de ellos.

### Seguridad

- Pasada 70 (S-61): segunda mitad de la matriz de autorización tras S-60 — **lo que es de su
  autor** (editar y borrar un mensaje, cerrar una encuesta, escribir, marcar leída o abandonar
  una conversación ajena) y **lo que es del equipo por rol** (crear, editar y borrar entradas
  del calendario y recursos de un foro). Con recursos reales y cuerpos válidos, quien no es ni
  autor ni equipo recibe `403` (o `404` donde la existencia misma es privada: la conversación),
  el invitado `401`, y nada cambia. Sin hallazgos; queda `AuthorAndTeamToolsTest` como guardia.

## [2.159.1] — 2026-10-25

### Seguridad

- Pasada 69 (S-60): matriz de autorización de las **herramientas del equipo fuera de los
  prefijos** `/admin` y `/moderation` (fijar/cerrar, renombrar, mover, borrar y restaurar
  hilos; etiquetas y prefijo; mejor respuesta; fijar y marcar spam un mensaje; resolver,
  descartar y lote de denuncias; renombrar etiqueta; editar o borrar el muro ajeno). Con
  recursos reales y cuerpos válidos, quien no es ni equipo ni autor recibe `403` en las 17 y
  el invitado `401`; nada cambia. Sin hallazgos; queda `StaffToolsOutsidePerimeterTest` como
  guardia permanente junto a `StaffPerimeterTest` (S-27).

### Mejorado

- Paleta de rango en un solo sitio (`styles/_rank-tints.scss`, mixin `tint-classes`): la usan
  la portada de la tarjeta de miembro, el bloque «Rango» del perfil y, nueva, la lista de
  miembros, cuyas filas llevan un filete del color de la chapa (esmeralda equipo, oro
  administración, el tono del peldaño para el resto).

## [2.159.0] — 2026-10-25

### Seguridad

- **«Cerrar las demás sesiones» sin perder esta** (S-59, B-88). Nuevo `POST /api/auth/logout-others`:
  sube `tokenVersion` (mueren todos los tokens emitidos y se cierran los canales en vivo) y
  devuelve un token nuevo para el dispositivo que lo pide, recordado o no como estaba. Como el
  que llama conserva una sesión viva, es una acción con reautenticación (ADR 0044): con un
  token de más de 10 minutos responde `403 step-up-required` y la SPA pide la contraseña o la
  llave antes. Audita `sessions_revoked_others`. En Ajustes → Cuenta el botón se suma a «Cerrar
  sesión en todos los dispositivos», y el aviso de «inicio de sesión desde una dirección nueva»
  (que ya enviaba a Ajustes) deja de pedir algo que no existía. `LogoutOthersFlowTest`.

### Mejorado

- La placa de rango recibe los puntos también en la lista de miembros, la clasificación, los
  hilos, las categorías, el muro y las conversaciones: el tooltip dice en todas partes cuánto
  falta para el siguiente rango.

## [2.158.0] — 2026-10-25

### Corregido

- **Pulsar un nombre de usuario abre su tarjeta, no cambia de página** (U-78). La directiva
  `appMemberCard` ya pedía fijar la tarjeta al hacer clic, pero el `routerLink` del mismo
  enlace navegaba igual: en pantallas táctiles, sin «hover», la tarjeta era inalcanzable. El
  clic se captura antes que el enrutador; Ctrl/Cmd/Mayús/botón central siguen abriendo el
  perfil como un enlace normal, y Enter desde el teclado abre la tarjeta **y le entrega el
  foco** (`role="dialog"`), que Escape devuelve al nombre.

### Mejorado

- **Placa de rango** (`shared/rank-badge`): cada peldaño de la escalera lleva su glifo (hoja,
  mensaje, personas, medalla, estrella, corona), bisel y destello periódico (respetando
  `prefers-reduced-motion`); la de administración es dorada y la del equipo esmeralda, ambas
  con su icono; «Leyenda del foro» late suavemente. El título se **traduce** (`core/member-titles`,
  espejo de `MemberTitle.java` con prueba de paridad) y el tooltip explica cómo se gana y, cuando
  se conocen los puntos, cuánto falta para el siguiente.
- **Tarjeta de miembro**: portada teñida con el color del rango (o del equipo/administración),
  cuatro cifras (mensajes, reacciones, seguidores, puntos), barra de progreso hacia el siguiente
  rango, ubicación, última línea del muro, chip «Te sigue» y botón de cierre cuando está fijada.
- **Página de perfil**: la portada muestra ubicación y biografía bajo las placas; bloque
  lateral «Rango» con placa, puntos, barra y lo que falta para subir (enlace a Trofeos); el
  bloque de seguidores enlaza también a quiénes sigue; la fila «Rango» de Información y las
  listas sociales usan la placa con tooltip.

### Seguridad

- Pasada 67 (S-58): revisión de las lecturas en bloque de conversaciones privadas y del diario
  de ánimo. Sin hallazgos: ambas solo se leen como participante o titular, con `404` ante un id
  ajeno, y no existe lectura de conversaciones desde las consolas del equipo. Se descarta
  `@StepUp` en `POST /api/auth/logout-sessions`: la rotación mata también el token del que
  llama, así que una sesión robada no gana nada con ella.

## [2.157.0] — 2026-10-25

### Seguridad

- **La exportación de datos exige una sesión reciente y avisa al titular** (S-57, B-86).
  `GET /api/members/me/export` y `GET /api/admin/audit/export` se suman a las acciones con
  reautenticación (ADR 0044): con un token de más de 10 minutos responden `403
  step-up-required` y la SPA pide la contraseña o la llave antes de descargar. Cada descarga
  del archivo personal deja ahora, además del rastro `data_exported`, una notificación de
  seguridad en la campana y un correo («Copia de tus datos descargada») con qué hacer si no
  fue el titular. Ajustes lo anuncia junto al botón.

## [2.156.0] — 2026-10-25

### Seguridad

- **Reautenticación para las acciones administrativas delicadas** (S-56, B-85, ADR 0044).
  Cambiar el rol de una cuenta, delegar permisos, eliminar una cuenta, retirar el segundo
  factor de alguien o cambiar la configuración del sitio exigen ahora que la sesión haya
  demostrado una credencial hace menos de 10 minutos. Si no, la API responde `403` con
  `type: urn:serenity:problem:step-up-required` y la SPA abre un diálogo («Confirma que eres
  tú») que acepta la contraseña o la llave de acceso, renueva el token **sin cerrar las demás
  sesiones** y repite la acción pedida. Nuevos `POST /api/auth/reauth`,
  `POST /api/auth/reauth/passkey/options` y `POST /api/auth/reauth/passkey`, todos bajo el muro
  de intentos; el rastro guarda `step_up` (y `login_failed` si la contraseña no coincide).
  Las lecturas no cambian.

### Corregido

- Una contraseña errónea en el diálogo de reautenticación ya no se confunde con una sesión
  caducada (el `401` de `/api/auth/reauth` es parte del flujo).

## [2.155.0] — 2026-10-25

### Seguridad

- **Aviso de inicio de sesión desde una dirección nueva** (S-55, B-84). Cuando una cuenta
  entra —con contraseña, código o llave— desde una dirección que no figura en su historial
  de los últimos 90 días, el titular recibe una notificación de seguridad en la campana (sin
  actor: viene del foro) y un correo con la dirección y la hora, con qué hacer si no fue él:
  cambiar la contraseña y cerrar las demás sesiones desde Ajustes. El primer acceso y los
  habituales no avisan. El rastro de seguridad guarda `login_new_address`.

### Corregido

- `AiGatewayTest` fallaba de forma intermitente con la suite completa en marcha: el primer
  hilo del pool tardaba más que el presupuesto de 100 ms de la prueba. Ahora prueba con 1 s;
  el comportamiento del cortacircuitos no cambia.

## [2.154.0] — 2026-10-25

### Seguridad

- **Cobertura del segundo paso en el equipo** (S-54, B-83). Acceso y seguridad muestra
  «Segundo paso del equipo»: cada cuenta ADMIN, STAFF o con permisos delegados con lo que la
  protege (solo contraseña, solo código, llave de acceso, llave y código) y su última
  actividad, las más expuestas primero, con un resumen de cuántas entran solo con contraseña.
  `GET /api/admin/users/second-factor` (permiso `admin.audit`). La barra del equipo avisa a
  la propia cuenta —«Sin segundo paso» en rojo, «Añade una llave de acceso» en ámbar cuando
  solo hay código— y lleva al bloque de llaves; Ajustes explica que, con llave registrada, el
  código puede desactivarse sin perder el segundo paso.
- `GET /api/auth/me` incluye `passkeyCount`.
- Un origen de `SERENITY_WEBAUTHN_ORIGINS` que no pertenezca a `rpId` impide arrancar la
  aplicación en vez de fallar en la primera ceremonia (S-53).

## [2.153.0] — 2026-10-25

### Seguridad

- **Llaves de acceso (passkeys / WebAuthn) como segundo factor** (S-52, B-82, ADR 0043).
  Desde Ajustes › Cuenta se registran hasta cinco llaves (huella, cara, PIN del dispositivo
  o llave física) con un nombre; al entrar, tras la contraseña, el foro ofrece «Usar llave
  de acceso» además del código TOTP si lo hay. La firma va atada al origen y a un desafío de
  un solo uso: una página que imite al foro no puede retransmitirla. Retirar una llave exige
  la contraseña actual; el rescate administrativo retira TOTP y llaves a la vez; altas,
  bajas y firmas rechazadas quedan auditadas (`passkey_added`, `passkey_removed`,
  `passkey_rejected`) y las dos primeras avisan por correo. Verificador propio y acotado
  (atestación `none`, ES256/RS256, CBOR estricto, punto en curva, contador) sin
  dependencias nuevas; tabla `passkey_credentials` (V57); `SERENITY_WEBAUTHN_RP_ID` y
  `SERENITY_WEBAUTHN_ORIGINS` opcionales. Probado con el autenticador virtual de Chromium
  (`tools/ui-audit/passkeys.mjs`).
- `POST /api/auth/login` añade `secondFactor: {totp, passkey}` al reto (`totpRequired`
  se mantiene); `POST /api/auth/login/verify` responde `401` a un código cuando la cuenta
  solo tiene llaves.

## [2.152.0] — 2026-10-25

### Seguridad

- **Las violaciones de la CSP cuentan en las métricas**: `serenity_csp_reports_total{directive}`
  en `GET /api/metrics` y la alerta `SerenityCspViolations` en el manual de operación, para
  que un intento de inyección o una política rota avisen sin leer el registro. La etiqueta
  solo admite las directivas declaradas en la política (el resto cuenta como `other`): un
  cuerpo anónimo no puede crear series.

## [2.151.0] — 2026-10-25

### Seguridad

- **Informes de violación de la CSP** (S-51, B-81, ADR 0042): la política de nginx añade
  `report-uri /api/csp-report` y la API recibe los informes del navegador en una ruta
  anónima que acepta el formato clásico y el de la Reporting API, responde 204 siempre
  (413 por encima de 2 KiB, 429 tras 30 por hora y por IP), elimina cadena de consulta y
  fragmento de las URL y emite cada violación como `WARN` e incidente técnico de origen
  `csp`. El primer intento de inyección —o la primera regresión de la propia política— deja
  de ocurrir en silencio. Probado de extremo a extremo con Chromium sobre el build de
  producción.

## [2.150.0] — 2026-10-25

### Seguridad

- **Trusted Types en la CSP de la SPA** (S-50, ADR 0041): la política de producción exige
  `require-trusted-types-for 'script'` con solo dos políticas, `angular` (lo que pasa por el
  saneador) y `serenity` (la URL del service worker). Un XSS que llegue a `innerHTML`, `eval`
  o a la URL de un worker ya no se ejecuta aunque entre en los scripts propios; no se admite
  `bypassSecurityTrust*`.
- **`make ui-csp`**: sirve el build de producción con las cabeceras reales de `deploy/nginx` y
  recorre las 45 rutas como invitado y con sesión; falla ante cualquier violación de la
  política, comprueba el worker registrado, el texto enriquecido pintado y que el índice no
  lleve scripts en línea.
- **Angular 22.2.3** (endurecimiento de la codificación de parámetros HTTP frente a
  contaminación de prototipos), CLI 22.2.4 y linters al día; `npm audit` de producción a cero.

## [2.149.0] — 2026-10-24

### Corregido

- **El foco no se pierde tras «Reintentar»** (U-77): cuando el reintento de una carga fallida
  funciona, el bloque desaparece con el botón enfocado y el foco caía a `<body>` en las siete
  pantallas que lo usan. Ahora pasa al título de lo que acaba de llegar (o a su primer control),
  esperando a que el contenido se pinte y sin interferir si alguien movió el foco mientras tanto.

### Cambiado

- **`PUT /api/admin/site` con regla de parche** (S-49, defensa en profundidad): lema, normas y
  correo de contacto omitidos conservan su valor y «» los vacía; nombre, registro y modo de acceso
  siguen siendo obligatorios. «Aplicar modo de acceso» envía solo lo que edita, así que ninguna
  consola puede dejar en blanco textos que no mostró. Los clientes que ya enviaban todos los campos
  no cambian.

## [2.148.0] — 2026-10-22

### Corregido

- **Modo de acceso solo con la configuración cargada** (S-49, U-76): en «Acceso y seguridad» el
  interruptor de foro privado se pintaba aunque `/api/site` hubiera fallado, y «Aplicar» habría
  guardado el resto de la configuración en blanco. Ahora el bloque muestra el aviso con «Reintentar»
  y guardar sin configuración se rehúsa.

### Cambiado

- **Invitaciones y registro de seguridad en su propio componente** (`app-admin-security`), con los
  bloques de fallo unificados en `app-load-error`; la consola de administración baja de 831 a 638
  líneas.

## [2.147.0] — 2026-10-22

### Corregido

- **Denunciar y avisar no se duplican** (U-75): los diálogos de denuncia y de aviso formal esperan
  ocupados mientras la petición está en vuelo (un segundo Enter ya no envía dos denuncias ni dos
  avisos) y, si falla, quedan abiertos con el foco en su botón.
- **Giro visible en todos los botones** (U-75): el indicador de ocupado toma el color del botón
  (antes era blanco fijo e invisible en botones fantasma en tema claro); las acciones de fila se
  atenúan. `appBusy` cubre ya los 78 botones de envío de la SPA (consolas, ajustes, 2FA, avatar,
  pausa, notificaciones push, exportaciones, nueva sanción, bulk de denuncias…).

## [2.146.0] — 2026-10-22

### Añadido

- **Los botones que envían se ocupan en vez de deshabilitarse** (U-74): `appBusy` muestra el giro,
  lo anuncia (`aria-busy`) y traga el clic mientras la petición está en vuelo, pero el foco no se
  pierde: si el envío falla, quien usa teclado o lector sigue en el botón. 30 botones (respuesta,
  mensaje, hilo nuevo, acceso, registro, denuncia, aviso, muro, apelación, consolas…).

### Corregido

- **Registro de moderación** (U-74): los filtros ya no desaparecen cuando no hay coincidencias y la
  acción preajustada desde una tarjeta del resumen se ve en el selector. La pestaña vive en
  `ModerationLogComponent`.

## [2.145.0] — 2026-10-22

### Añadido

- **El primer salto entre portada, foro, hilo y perfil ya no espera a su código** (U-73):
  `IdlePreloadStrategy` descarga esas rutas en un rato libre del navegador, nunca con ahorro de
  datos, 2G o `prefers-reduced-data`. La puerta de sanción solo se descarga a quien la ve
  (`@defer`). `make ui-outages` recorre cada ruta con la API en 503 y exige «Reintentar».

### Corregido

- **La configuración del foro no se edita a ciegas** (U-73): si no llegan los valores actuales se
  muestra el aviso con «Reintentar» en vez de un formulario vacío que, guardado, habría dejado el
  foro en blanco. Nueva conversación trata el fallo del directorio de apodos.

## [2.144.0] — 2026-10-22

### Añadido

- **Un fallo de red o del servidor se distingue de «no encontrado» y se puede reintentar** (U-72):
  `app-load-error` («No pudimos cargar el hilo», pista y «Reintentar» que repite la petición) en el
  hilo, el perfil, Ajustes y las seis pestañas de Moderación que solo avisaban; el hilo y el perfil
  reservan «no encontrado» para 404/410. El anuncio de ruta lee una vez el título que llegue tarde
  (API lenta) en los tres segundos siguientes.

## [2.143.1] — 2026-10-22

### Corregido

- **Las tablas de las consolas tienen nombre y los enlaces repetidos de la portada dicen a dónde
  van** (U-71): once tablas con `aria-label` (su pestaña o sección), «Ver hilos de {foro}» y
  «Publicar en {foro}». `make a11y-check` señala desde ahora toda tabla sin nombre.

## [2.143.0] — 2026-10-22

### Añadido

- **El título de la página sigue al idioma y a la sección abierta** (U-69): `PageTitleStrategy`
  traduce los `title:` de las rutas («Members — Serenity») y antepone la pestaña de una consola o
  la etiqueta («Sanciones · Moderación — Serenity», «ansiedad · Etiqueta — Serenity»), así el
  historial y el anuncio de U-68 distinguen cada pantalla. Diez nombres de página nuevos en el
  diccionario inglés. `make ui-states` mide además el esquema de títulos (`outline`).

### Corregido

- **Volver atrás a una pestaña de moderación o administración no terminaba la navegación**: el
  constructor navegaba a la misma dirección para fijar `?pestana=`, Angular cancelaba la
  navegación en curso y omitía la nueva, y no llegaba `NavigationEnd` (sin título, sin foco, sin
  meta description). La pestaña se abre ahora sin navegar (U-69).
- **Esquema de títulos** (U-70): rótulos del pie en `h2`, portada del perfil antes que el lateral
  en el DOM, estados vacíos y formularios de consola al nivel que les toca; 0 saltos en 45 rutas.

## [2.142.1] — 2026-10-22

### Corregido

- **Al cambiar de página, el foco va al contenido y el lector oye el título** (U-68): tras pulsar
  un enlace interno o volver atrás, el foco pasa a `<main>` (sin desplazar) y una región viva
  cortés lee el título de la página nueva; antes caía a `<body>` y nada se anunciaba. Los cambios
  de pestaña, de página o de ancla no se tocan; los componentes que enfocan algo concreto al cargar
  siguen ganando. `RouteFocusService` + 3 pruebas Jest.

## [2.142.0] — 2026-10-22

### Corregido

- **Un hilo borrado se puede restaurar desde su página** (B-78): el equipo vuelve a abrir un hilo
  con borrado lógico (`GET /api/threads/{id}`, por id o clave pública) y ve los mensajes que se
  ocultaron con él, el aviso «Hilo eliminado…» y «Restaurar»; antes la página respondía «Hilo no
  encontrado.» y el único botón de restaurar quedaba inalcanzable. Para quien no es equipo sigue
  siendo 404, también por clave pública.
- **Acciones confirmadas que cambian de estado** (U-67, WCAG 4.1.3): silenciar o levantar un
  silencio o una suspensión, aislar o retirar un aislamiento desde el perfil, eliminar o restaurar
  un hilo, cerrar una encuesta y abandonar una conversación anuncian el resultado; eliminar y
  restaurar el hilo dejan el foco en el botón contrario.

## [2.141.28] — 2026-10-22

### Corregido

- **Eliminar, retirar o levantar con teclado o lector, fuera de la consola** (U-66, WCAG 2.4.3 /
  4.1.3): eliminar un mensaje del muro del perfil, retirar un evento del calendario, retirar una
  invitación o levantar una sanción, eliminar una cuenta o cambiar un rol desde la administración
  anuncian el resultado y dejan el foco en la fila vecina (o en la misma fila si sigue, o en la
  cabecera de la sección), en vez de perderlo al principio de la página. La lógica compartida es
  `RowFocus`, que la consola de moderación también usa.

## [2.141.27] — 2026-10-22

### Corregido

- **Actuar en la consola de moderación con teclado o lector** (U-65, WCAG 2.4.3 / 4.1.3): al resolver
  o descartar una denuncia, levantar una sanción, resolver una apelación o retirar un aislamiento se
  anuncia el resultado («Denuncia descartada.», «Sanción levantada.», …) y el foco pasa a la fila
  siguiente —o a la pestaña activa si la lista queda vacía— en vez de caer al principio de la página.
  Lo mismo para aprobar o rechazar un mensaje en cuarentena y el cierre en lote.

## [2.141.26] — 2026-10-22

### Corregido

- **Publicar con teclado o lector** (U-64, WCAG 2.4.3 / 4.1.3): al publicar una respuesta o un
  mensaje del muro se anuncia «Respuesta publicada.» / «Publicado en el muro.» y el foco va al mensaje
  nuevo (antes caía al principio de la página sin aviso). Los saltos desde el mapa del hilo y los
  enlaces a un mensaje también enfocan el destino. La tira del mapa del hilo tiene un nombre legible
  («Mapa del hilo: respuestas: 3; …») en vez de las cifras leídas de un tirón.

## [2.141.25] — 2026-10-21

### Corregido

- **Teclado en los formularios largos** (U-63, WCAG 2.1.1 / 2.4.3): la barra de formato del editor es
  una sola parada de Tab (flechas para moverse dentro, Inicio/Fin), en vez de siete antes de llegar al
  texto; «Vista previa» anuncia su estado. En el registro, «Crear cuenta» ya no está desactivado hasta
  marcar las casillas (desaparecía del recorrido de Tab): al pulsarlo sin ellas explica qué falta,
  marca las casillas y lleva el foco a la primera.

## [2.141.24] — 2026-10-21

### Corregido

- **Campana y menú de cuenta** (U-62, WCAG 2.4.3): al abrirse reciben el foco como diálogo (el lector
  anuncia «Notificaciones recientes» o «Cuenta» y Tab sigue por el primer enlace); antes el foco se
  quedaba en el botón. Con ratón no aparece contorno; con teclado se dibuja alrededor de la capa.

## [2.141.23] — 2026-10-21

### Cambiado

- **Batería de estados** (U-61): `states.mjs` comprueba de forma permanente que los diálogos y los
  paneles en línea reciben el foco al abrirse (`focus-enter`) y que los paneles con «Cancelar»
  (editar mensaje del hilo o del muro, «Editar perfil», editar foro, renombrar y sinónimo de etiqueta)
  devuelven el foco a su botón (`close`, `closeIn`, `returnTo` en `LAYERS`). Sin cambios en la
  aplicación.

## [2.141.22] — 2026-10-21

### Corregido

- **Foco al editar mensajes y perfil** (U-60, WCAG 2.4.3): «Editar» un mensaje del hilo abre el editor
  con el foco en el texto (antes caía en el primer botón de la barra) y «Cancelar» devuelve el foco a
  «Más acciones» del mensaje; en el muro, «Cancelar» vuelve a «Editar»; el formulario «Editar mi perfil»
  recibe el foco al aparecer, gana el botón «Cancelar» que le faltaba y, al cerrarse, el foco vuelve a
  «Editar perfil» (`aria-expanded`). `appFocusOnShow` prefiere el primer campo a cualquier botón que lo
  preceda, en todas las capas.

## [2.141.21] — 2026-10-21

### Corregido

- **Foco perdido al cerrar paneles en línea** (U-59, WCAG 2.4.3): el montaje de la verificación en dos
  pasos, la edición de un foro y los formularios de renombrar o añadir sinónimo a una etiqueta
  dejaban el foco en `<body>` al cancelar; ahora vuelve al botón que los abrió (y los paneles reciben
  el foco al aparecer; Escape los cierra).
- «Ver mensaje» en Denuncias mide 24 px de alto en móvil (antes 19).

### Añadido

- Directiva `appReturnFocus` (`shared/focus-on-show/`).

## [2.141.20] — 2026-10-21

### Añadido

- `ui-audit` (`states.mjs`): tres capas más —nueva sanción, ficha de sanción y permisos de un
  miembro— con contraste por estado, teclado y «cubierto» (U-58). `semilla-demo.py` deja una
  sanción de demostración ya levantada para que la ficha exista.

## [2.141.19] — 2026-10-21

### Corregido

- **Pestañas que no eran la primera** (U-57): interruptores de Ajustes de 24 px de alto (antes 22);
  la tabla del léxico de señales recupera el estilo de consola y deja de ensanchar la página en
  móvil; el nombre de cada portada en «Apariencia» va en una pastilla legible sobre el degradado;
  los filtros del registro de moderación tienen borde de campo visible; el botón activo
  «Borrados/Cambios» de registros usa el color de texto sobre acento; el selector del registro de
  auditoría ya no desplaza la página a 320 px; las duraciones de la pausa forman su propio grupo.

### Añadido

- `ui-audit`: `PAGES` incluye las 17 pestañas de Ajustes, Moderación y Administración (45 rutas);
  `audit.mjs` acepta `aria-labelledby`; `states.mjs` mide el texto contra una pastilla hija.
- `console-tables.spec`: los paneles hijos de las consolas deben traer el parcial `styles/console`.

## [2.141.18] — 2026-10-21

### Corregido

- **Interruptores de Ajustes sin nombre** (U-56, WCAG 4.1.2): los ocho `role="switch"` (firma,
  notificaciones, cumpleaños, en línea) se anunciaban sin decir de qué eran. Ahora toman nombre y
  explicación del texto de su fila (`aria-labelledby`/`aria-describedby`).

### Añadido

- `serenity_a11y_audit fields` también señala botones sin texto ni nombre y diálogos sin título.

## [2.141.17] — 2026-10-21

### Corregido

- **Nueve campos más sin nombre accesible** (U-55, WCAG 1.3.1/4.1.2), todos en capas o paneles que solo
  existen tras un clic: sinónimo de etiqueta, nota de ánimo, edición y comentario del muro, motivo y
  «aislar» del menú de moderación, selector de rol, motivo de la suspensión y el selector de archivo del
  avatar (que además sale del orden de tabulación: lo abre su botón).

### Añadido

- `serenity_a11y_audit fields`: rastreo estático de las plantillas de la SPA en busca de campos sin
  nombre; `make a11y-check` lo encadena tras el contraste.

## [2.141.16] — 2026-10-21

### Corregido

- **Campos sin nombre accesible** (U-54, WCAG 1.3.1/4.1.2): las cajas de respuesta y edición del hilo,
  la respuesta en conversación, el muro del perfil, la firma y el motivo de edición solo tenían
  placeholder. Ahora llevan nombre (`aria-label`); la firma recupera además su placeholder.
- **Alta y restablecer contraseña**: la pista, el estado en vivo y el error de cada campo van asociados
  con `aria-describedby`, y el campo inválido lleva `aria-invalid`.

### Añadido

- `PostEditorComponent`: entrada `label`.
- `ui-audit` (`audit.mjs`): `a11y-name` cubre los campos y `a11y-describe` vigila las pistas y errores
  de campo; mide también las tres rutas de invitado.

## [2.141.15] — 2026-10-21

### Corregido

- **Error de formulario fuera de vista** (U-53, WCAG 3.3.1): al publicar un hilo o abrir una conversación
  con datos inválidos, el aviso aparecía en la cabecera del formulario, por encima de la ventana
  (−448 px en 390×667), y el foco seguía en el botón. Ahora el aviso recibe el foco y se trae al centro
  de la ventana en cada intento.

### Añadido

- Directiva `appErrorFocus` (`shared/error-focus/`) para avisos de formulario lejos del botón de envío.

## [2.141.14] — 2026-10-21

### Corregido

- **Foco oculto al navegar con Tab** (U-52, WCAG 2.4.11): el control enfocado quedaba bajo la cabecera
  pegajosa o bajo la barra inferior del móvil (unas 200 paradas de Tab en las 28 rutas a 390×667 con
  letra ampliada; 24 controles con la letra por defecto). `scroll-padding` en `html` reserva ambas
  franjas en todo desplazamiento programado.

### Añadido

- `states.mjs`: métrica `focus-obscured` (recorrido con Tab a lo ancho de móvil).

### Interno

- Los avisos en línea (`.alert-*`) pasan a `styles/_alerts.scss` (tope de 1000 líneas de `styles.scss`).

## [2.141.13] — 2026-10-21

### Corregido

- **Ficha de miembro** (U-51): en un teléfono bajo (667 px) o apaisado los botones «Ver perfil /
  Seguir / Mensaje privado» quedaban fuera de la ventana sin desplazamiento; ahora la ficha mide su
  altura máxima con el hueco real (descontando la barra inferior) y se desplaza dentro. Desplazar su
  propio contenido ya no la cierra. Escape en una ficha fijada devuelve el foco al enlace que la
  abrió (o al del nombre junto al avatar).

### Añadido

- `make ui-states-phone` (390×667 con letra a 20 px) y la ficha de miembro como capa permanente de
  `states.mjs`.

## [2.141.12] — 2026-10-21

### Corregido

- **Menú de cuenta y selector de reacciones en teléfono bajo con letra ampliada** (U-50): «Cerrar
  sesión» quedaba bajo la barra inferior (los desplegables de la cabecera tienen ahora altura máxima
  y se desplazan) y las dos primeras reacciones del selector quedaban fuera del borde izquierdo
  (nueva directiva `appKeepOnScreen`, que lo recoloca solo cuando asoma).

### Añadido

- `states.mjs`: `SERENITY_STATES_HEIGHT` (ventana baja) y «cubierto» señala el control que no llega a
  la pantalla ni desplazando.

## [2.141.11] — 2026-10-21

### Corregido

- **Menú principal del móvil bajo la barra inferior** (U-49): en un teléfono de 667 px de alto, o con
  la letra del navegador ampliada, los últimos destinos («Vigilados», «Marcadores», «Mensajes»)
  quedaban tapados por la barra fija sin forma de llegar a ellos. El panel tiene ahora altura máxima
  y se desplaza él.
- Con la letra a 20 px y 360 px de ancho, la chapa de rango en el hilo y las cifras de la
  clasificación desplazaban la página: la chapa se recorta con puntos suspensivos sin ensanchar la
  fila y las cifras bajan de línea de una en una.

### Añadido

- `states.mjs`: `SERENITY_STATES_FONT` pasa la batería completa (contraste, cubierto, teclado,
  objetivos) con la letra por defecto del navegador que se pida.

### Interno

- `app.component.scss` superaba el tope de 1000 líneas del guard: el panel de resultados de la
  búsqueda de la cabecera pasa a `app-search-panel.scss` (misma encapsulación, `styleUrls`).

## [2.141.10] — 2026-10-21

### Corregido

- **Puntos de corte en `em`** (U-48): las 85 consultas de medios de anchura estaban en píxeles y no
  seguían a la letra por defecto del navegador; con la letra a 24 px y 768 px de ancho la portada se
  desplazaba 224 px en horizontal (los botones del aviso de bienvenida) y la clasificación 70 px.
  Conversión N/16: con la letra por defecto el corte cae en el mismo píxel.

### Añadido

- `browser.mjs`: `launch(…, { defaultFontSize })` fija la letra por defecto del navegador; la pasada
  de reflujo de `states.mjs` la usa (320 px/16, 390 px/20 y 768 px/24) y ya no culpa a lo que asoma
  dentro de una tira con desplazamiento propio.

## [2.141.9] — 2026-10-21

### Corregido

- **Tamaños de letra en `rem`** (U-47): el cuerpo (`14px` → `0.875rem`) y 83 tamaños de letra
  de componentes estaban en píxeles y no crecían con la letra por defecto del navegador. La
  conversión es aritmética (N/16): con la raíz por defecto el resultado es el mismo píxel (50/50
  capturas idénticas); con raíz a 20 px el cuerpo pasa de 14 a 17.5 px y la pasada de reflujo sigue
  en 0 hallazgos en las 28 rutas.

## [2.141.8] — 2026-10-20

### Corregido

- **Reflujo a 320 px** (U-46, WCAG 1.4.10): perfil (notas del equipo), búsqueda, administración y
  las pantallas de visita desplazaban la página en horizontal (un `<input>` con `flex: 1` no
  encoge por debajo de su `size`; la cabecera de visita con `Entrar` + `Registro`). La lista de
  actividad del centro de moderación pasa a una columna por debajo de 420 px: la frase ya no se
  corta a la altura del nombre.

### Añadido

- `states.mjs`: pasada `reflow` (320 px y 390 px con raíz a 20 px) con el elemento culpable.

## [2.141.7] — 2026-10-20

### Corregido

- **Objetivos táctiles en móvil** (U-45): en el tablón, «quién» y «cuándo» del último mensaje
  iban apilados a 16 px (el pulgar que iba al último mensaje abría el perfil); en la portada el
  autor de cada tendencia quedaba pegado al título; en marcadores dos autores quedaban uno sobre
  otro. Ahora 24 px de alto o más interlínea por debajo de 760 px (WCAG 2.5.8).

### Añadido

- `states.mjs`: medida `target-size` a 390 px y enlaces sueltos en `covered`.

## [2.141.6] — 2026-10-20

### Añadido

- `states.mjs` prueba el **teclado de cada capa** (U-44): `tab-trap` en modales, `escape` y
  `focus-return` (al botón que la abrió o, si era una opción de menú, al botón del menú). Dos
  capas más: diálogo de confirmación (eliminar mensaje) y de suspensión; Escape cancela y
  nunca se pulsa Enter.

## [2.141.5] — 2026-10-20

### Corregido

- **El menú «…» de cada mensaje quedaba debajo del mensaje siguiente** (U-43): la entrada
  `fade-up … both` dejaba un `transform` aplicado que creaba un contexto de apilamiento; con
  ratón solo se podían pulsar las primeras opciones (y las del último mensaje). Ahora
  `animation-fill-mode: backwards` en mensajes, caja de respuesta y menú del perfil.
- **Móvil: el avatar abría a la vez la cuenta y la navegación**, y la navegación tapaba la
  cuenta («Preferencias» y «Cerrar sesión» inalcanzables desde la cabecera). Hamburguesa y
  avatar tienen ahora señales distintas y excluyentes (`navOpen` / `menuOpen`); la hamburguesa
  ya no aparece en escritorio y el desplegable de la cuenta vuelve a su ancho (288 px).
- **Escape devuelve el foco a su botón** en campana, cuenta, navegación móvil, selector de
  reacciones y herramientas de moderación del perfil (antes caía a `<body>`); los diálogos de
  aviso y suspensión abiertos desde ese menú vuelven al botón del menú (WCAG 2.4.3).

### Añadido

- `shared/focus-on-show/restore-focus.ts` (`restoreFocus(selector, capa)`), con pruebas.
- `states.mjs`: medida `covered` (el centro de cada control visible debe recibir el clic),
  congelación con `animation-duration: 0s`, y `SERENITY_STATES_THEMES` para medir calma.

## [2.141.4] — 2026-10-20

### Corregido

- **Pie del mensaje en móvil en dos filas** (U-42): contadores, «Dar las gracias», selector y
  «quién reaccionó» (solo icono, con nombre accesible y título) arriba; puntuación y acciones
  abajo. Antes eran tres filas con «Quién reaccionó» huérfano.
- **Vista de miembro en AA**: el contador de la reacción propia escribía el color por tipo sobre
  el tinte del acento (4.17:1 en oscuro); el hover de los botones fantasma apilaba su tinte sobre
  filas ya tintadas (marcadores, 4.18:1) → `--accent-soft-opaque`; `--text-faint` sube un punto
  en los dos temas para leerse sobre filas tintadas (conversación sin leer, 4.30:1).

### Añadido

- `states.mjs`: pasos `*selector` que prueban cada coincidencia hasta que el siguiente paso
  aparece (la denuncia se abre en el primer mensaje que la permita, sea quien sea quien mira).
- `.a11y-audit.json`: +2 pares (204 en 4 temas).

## [2.141.3] — 2026-10-20

### Corregido

- **El selector de reacciones no se abría con ningún clic**: el `document:click` que cierra los
  menús del hilo solo exceptuaba `.menu-anchor`, así que el clic que abría el selector lo
  cerraba en el mismo tick (ratón o Enter). Ahora exceptúa también `.picker-anchor`; la prueba
  nueva hace el clic real y estaba en rojo antes del arreglo.
- **Placas e insignias en AA** (U-41): las placas de rango (`rank-badge`) eran hexadecimales de
  tema oscuro («Nuevo miembro» 1.83:1 en claro, STAFF 2.97:1 en ambos temas) y pasan a tokens
  por tema en `_badges.scss` (`--rank-*`, `--rank-team-*`, `--role-admin`, `.dark-plate` para la
  portada del perfil); prefijos «Guía» (2.15:1 en oscuro), «Éxito» y «Aviso» (3.1 y 2.9:1);
  «Suspender cuenta…», «Miembro del equipo», «Ahora mismo» y el nombre de administrador con
  hexadecimales fijos (1.8–4.1:1 en claro); pestaña de navegación activa (4.43:1), pestaña activa
  de la ficha de reacciones (4.37:1), puntos del peldaño actual (4.30:1 en oscuro); chips
  «mensaje» y «silenciado» en azul fijo → `--info`/`--info-soft`.
- `tools/a11y-audit`: un token sin resolver en un tema es **fallo**, no aviso (un selector a dos
  líneas dejó 17 tokens del oscuro sin leer y la comprobación seguía en verde). +1 prueba.

### Añadido

- `states.mjs` mide a 1366 y 390 px, abre once capas de un clic (menús de cabecera, ficha de
  reacciones, selector, menú «…», denuncia, aviso, prefijo/etiquetas, herramientas de
  moderación) y pasa por todo el texto estático visible; `SERENITY_STATES_WIDTHS`,
  `SERENITY_STATES_PAGES`. 1 414 controles: 0 hallazgos tras esta versión.
- `.a11y-audit.json`: +28 pares (196 en 4 temas).

## [2.141.2] — 2026-10-20

### Corregido

- **Bordes de campo y pestañas activas en AA** (U-40): todos los `input`, `textarea` y
  `select` dibujaban su límite con `--line-strong` (1.6:1) sobre un fondo igual al del panel;
  nace `--field-border` (≥ 3:1 en los cuatro temas, WCAG 1.4.11) en la regla global y en los
  siete sitios que la sobrescribían (buscador de la cabecera, selector de rol, filtro de
  prefijo, buscador de miembros, notas del equipo, registros). Las pestañas activas de filtros
  (búsqueda, notificaciones, orden de miembros, aviso, moderación del perfil) escriben con
  `--accent` en lugar del verde de CTA (3.95–4.37:1 sobre su tinte); la página actual de la
  paginación usa `--on-accent` (en oscuro era blanco sobre verde claro, 2.72:1); `--accent`
  oscuro sube a `#5ab48b` y `--warn` baja a `#7c6303` / `#bda105` para cumplir en hover sobre
  superficies elevadas y sobre su tinte.

### Añadido

- `tools/ui-audit/states.mjs` (`make ui-states [ROUTE=…]`): mide en Chromium el contraste de
  cada control en reposo, hover y foco, en claro y oscuro, con el fondo real compuesto
  (tintes, degradados, `color-mix`): texto, iconos solitarios, borde de campo e indicador de
  foco. 28 rutas, 670 controles: 131 hallazgos antes de esta versión, 0 después.
- `.a11y-audit.json`: 5 pares nuevos (borde de campo sobre lienzo y panel elevado; acento sobre
  tinte sobre panel elevado; mostaza sobre tinte; acento vivo como texto sobre panel elevado),
  116 pares en 4 temas.

## [2.141.1] — 2026-10-20

### Corregido

- **Contraste en hover y de las reacciones** (U-39): los seis colores de reacción pasan a tokens
  por tema (`--reaction-like … --reaction-angry`) con AA como texto en claro y oscuro (antes
  hexadecimales fijos: en claro el amarillo daba 2.35:1 y solo uno llegaba a 4.5:1); `--accent`
  y `--brand` se ajustan para cumplir también sobre su propio tinte (`--accent-soft`, hover de
  botones fantasma, «Dar las gracias», «Solución»): claro `#1c724e` / `#2a722e`, oscuro
  `--brand #46ad78`, calma `#55675b`. `tools/a11y-audit` admite `under` (superficie opaca bajo un
  tinte) y la política suma 10 pares medidos; la aproximación «tinte ≈ panel» se retira por falsa.

## [2.141.0] — 2026-10-20

### Cambiado

- **La autoridad sobre el contenido ajeno la da la clave `moderation.posts`, no el rol** (B-74,
  cierra S-40, ADR 0040): editar y retirar mensajes de otros, cambiar etiquetas y prefijo de hilos
  ajenos, cerrar, fijar, renombrar, mover, retirar y restaurar hilos y marcar la solución pasan por
  `ContentAuthority` (el autor siempre; cualquier otra cuenta si tiene la clave: administración
  siempre, equipo por defecto, miembros por concesión). Cada negativa queda en la auditoría como
  `permission_denied`. Sin sobrescrituras nada cambia. La etiqueta de la clave pasa a «Moderar
  mensajes e hilos ajenos (editar, retirar, fijar, cerrar, mover, spam)». +3 pruebas
  (`ContentAuthorityTest`).
- La SPA ofrece esas acciones por `AuthStore.canModerateContent()` (hilo, tablón, «Eliminar
  mensaje» de la consola) en lugar de por rol; la API sigue siendo la autoridad. +1 prueba.
- `i18n-check` del servidor reconoce `authority.requireAuthorOrModerator(…, mensaje)` como emisión.

## [2.140.7] — 2026-10-20

### Cambiado

- **Pie de los mensajes del hilo** (U-38): los contadores de reacción miden 30 px como el resto de
  la barra (antes píldoras de 23 px, por debajo del objetivo mínimo de 24 px); «Puntuación: 0»
  ya no se pinta en los mensajes sin reacciones; «Editado · ver historial» alcanza 24 px de
  objetivo sin mover la línea. El auditor de interfaz recorre `/t/4` (hilo con reacciones,
  edición y solución) en lugar de `/t/1`, que no ejercitaba esa barra.

### Seguridad

- Vigésima pasada de la auditoría (S-43): `npm audit` con 0 avisos en producción; los 24 de
  desarrollo (`braces`, `sprintf-js`) no tienen corrección publicada y no se empaquetan.

## [2.140.6] — 2026-10-20

### Añadido

- **Regresión visual** (`tools/ui-audit/snapshots.mjs`, `make ui-snapshots-write` /
  `ui-snapshots-check`): captura a página completa de las 25 pantallas con sesión en 1366 y
  390 px con reloj congelado, sin animaciones, cursor, barras de desplazamiento ni avisos
  efímeros; `check` compara píxel a píxel con la referencia local (umbral de 8 niveles por canal
  para el tramado de los degradados y 4 píxeles sueltos para el antialias), deja un `*.diff.png`
  por pantalla cambiada y termina con 1. Las referencias quedan fuera de git
  (`tools/ui-audit/snapshots/`). Sustituye al guion suelto con el que se verificó la partición
  de la hoja del perfil en 2.140.5.
- Las herramientas de `tools/ui-audit` reutilizan la sesión entre ejecuciones (fichero en el
  directorio temporal, validado con `/api/auth/me`; `SERENITY_SESSION_CACHE=` lo desactiva): el
  limitador de inicios de sesión de la API (8 por cuarto de hora) cortaba una tanda completa.

## [2.140.5] — 2026-10-20

### Cambiado

- **Hoja de estilos del perfil partida en dos** sin cambio visual: `profile.component.scss`
  (maquetación, 724 líneas) y `profile-moderation.scss` (herramientas del equipo, 282), cargadas
  en ese orden por `styleUrls`; los bloques duplicados `.side-stats` y `.side-empty` se fundieron.
  Verificado con capturas a página completa idénticas byte a byte (1366 y 390 px, dos perfiles,
  cuenta de administración con la franja de moderación).

## [2.140.4] — 2026-10-19

### Cambiado

- **Chapas del equipo en móvil** (U-37): `RankBadgeComponent` admite `compact`; por debajo de
  820 px el equipo muestra solo su chapa STAFF/ADMIN en el hilo y en las filas del tablón (el
  título de la escalera sigue en el perfil). Ficha del autor del equipo en móvil 97 → 67 px.

## [2.140.3] — 2026-10-19

### Cambiado

- **Novedades en móvil** (U-36): la puntuación de reacciones deja de ocupar una columna propia
  y baja a la esquina de la línea de metadatos; título y extracto ganan ~50 px de ancho.

## [2.140.2] — 2026-10-19

### Cambiado

- **Hilo** (U-34, U-35): en móvil la ficha del autor es una rejilla compacta (avatar; nombre y
  chapa; presencia debajo) en vez de dos filas; en escritorio los tres contadores del autor van
  en una fila (cifra sobre rótulo), de modo que las respuestas cortas dejan menos hueco bajo
  el texto (hilo de tres mensajes −5 % de alto a 1366).

## [2.140.1] — 2026-10-19

### Cambiado

- **Portada en móvil** (U-33): los enlaces de cada tablón comparten fila con los contadores,
  «Ver hilos» no se pinta (el título ya enlaza), «Marcar leído» queda en su icono con
  `title`/`aria-label` y la descripción va en una línea; la portada con sesión pasa de
  6 505 a 5 934 px a 390 px. En escritorio la rejilla no cambia.

## [2.140.0] — 2026-10-19

### Añadido

- **La barra inferior del móvil se retira al leer** (U-30): al desplazarse hacia abajo más de
  160 px se esconde y vuelve con el primer gesto hacia arriba o cerca del inicio; nunca se
  esconde con el foco del teclado dentro y no anima con `prefers-reduced-motion`.
- `.page-head .head-actions`: regla global para los botones de cabecera (antes repetida en
  «Conectados» y «Recursos»).

### Cambiado

- **Perfil en móvil** (U-28, U-29): la portada muestra el avatar junto al nombre y las chapas
  por debajo de 920 px y la tarjeta grande del avatar se oculta; el pie de cada mensaje del
  muro recupera el hueco del avatar y la fecha sube a la cabecera, de modo que
  «Me gusta · Denunciar · Comentar» caben en una fila (página −10 % de alto).
- Cabecera del tablón (U-31): «Recursos» y «+ Nuevo hilo» van juntos a la derecha.
- Extracto de los resultados de búsqueda a dos líneas (U-32).
- `styles.scss` vuelve por debajo de las 1 000 líneas: la barra inferior y «volver arriba»
  viven en `styles/_dock.scss`.

### Seguridad

- Decimonovena pasada (S-42, `docs/security/AUDITORIA-2026-10.md`): sin hallazgo; el resaltado
  de búsqueda escapa antes de marcar y los extractos siguen siendo texto.

## [2.139.0] — 2026-10-19

### Añadido

- **Vista previa en los listados de hilos** (BACKLOG B-75, U-23): `ThreadListItemDto.excerpt`,
  primeras palabras del mensaje inicial en texto plano (≤ 160 caracteres, corte por palabra),
  con una sola consulta por listado (`findPreviewableOpeningsByThreadIds`). Nulo cuando el
  inicial está en cuarentena, borrado o marcado como contenido sensible, y en «Hilos
  similares». El tablón y las páginas de etiqueta lo pintan en dos líneas.
  `ThreadPreviewFlowTest` (4); presupuestos de consultas +1 (`QueryBudgetTest` búsqueda,
  `ListingQueryBudgetTest` etiqueta). `excerptOf` ya no termina en «8.…».
- **Barra inferior del móvil** (U-22): por debajo de 720 px, Foros · Novedades · Buscar ·
  Avisos · Mensajes (anónimos: Ayuda · Entrar) con contadores y `aria-current`; `--dock-h`
  levanta los elementos fijos al borde (volver arriba, tarjeta de apoyo, aviso de lectura,
  barra de moderación por lote). +2 claves i18n.

### Corregido

- **Modales accesibles** (U-21, WCAG 2.4.3): `FocusOnShowDirective` atrapa Tab/Shift+Tab
  dentro de los hosts con `aria-modal`, bloquea el desplazamiento de la página mientras haya
  un modal abierto y devuelve el foco a quien lo abrió al cerrarse. Los 13 diálogos de la
  SPA lo heredan sin cambios propios. +4 pruebas.
- **Densidad en el móvil** (U-24, U-25, U-26): contadores en línea en portada y tablón
  (portada −8 % de alto), resumen de moderación a dos columnas y actividad del equipo en dos
  líneas en vez de cortada, contadores del perfil de 24 px.
- **`tools/ui-audit`** (U-27): 4 de sus 23 rutas eran 404 desde hace versiones; ahora mide
  las 28 reales, entra en las consolas con `SERENITY_USER=admin` y comparte `PRIVATE`/
  `GUEST_ONLY` entre `audit.mjs` y `shots.mjs`. Resultado tras la ronda: 0 hallazgos.

### Seguridad

- **S-41** (`docs/security/AUDITORIA-2026-10.md`, decimoctava pasada): revisión de los
  sumideros de HTML de la SPA y del camino de la vista previa nueva; sin hallazgo. La vista
  previa nunca enseña un mensaje sensible ni en cuarentena, y se interpola como texto.

## [2.138.0] — 2026-10-19

### Seguridad

- **S-39** (`docs/security/AUDITORIA-2026-10.md`, decimoséptima pasada): `admin.permissions`
  («Asignar roles y permisos») abría también la configuración del sitio, las invitaciones, el
  registro de seguridad con su exportación, la reconstrucción del índice y el envío manual del
  resumen. Dos claves nuevas en el catálogo: **`admin.site`** («Configurar el sitio,
  invitaciones, índice y resumen») y **`admin.audit`** («Consultar el registro de seguridad»),
  solo de ADMIN por defecto; `admin.permissions` pasa a llamarse «Delegar permisos a otros
  miembros» y solo abre el diálogo de permisos. **Cambio de comportamiento**: una cuenta que
  no sea ADMIN y tuviera `admin.permissions` concedido deja de ver sitio, invitaciones y rastro
  hasta que se le concedan las claves nuevas. `AccessFlowTest` (+1), `SanctionAuthorityTest`.
- **S-40** (BAJO, documentado, sin código): revocar `moderation.posts` a un STAFF no retira la
  autoridad de contenido, que es de rol; para retirarla, cambiar el rol. BACKLOG B-74.

## [2.137.0] — 2026-10-19

### Añadido

- **Consola por permiso efectivo** (BACKLOG B-72, ADR 0039): `SelfDto.permissions` lista
  las claves del catálogo que la cuenta tiene de verdad (login, `verify`, `register`,
  `/auth/me`; una sola lectura de `user_permissions` compartida con el diálogo de permisos).
  La SPA pregunta por clave (`AuthStore.can`, `canModerate`): un miembro con un permiso
  `moderation.*` delegado ya puede abrir `/moderacion`, ve el enlace, la barra del equipo
  con las colas de sus claves y solo las pestañas que puede usar (resumen y registro →
  `audit`, denuncias y cuarentena → `reports`, señales → `safety`, apelaciones y sanciones
  → `bans`, aislamientos → `isolation`); aterriza en la primera que tiene y el resumen no
  se pide sin `audit`. Los atajos «Sancionar…» solo con `moderation.bans`. `/admin` sigue
  siendo de ADMIN. `SanctionAuthorityTest`; Jest: `auth-store`, `auth.guard`, `staff-bar`,
  `moderation.component` (+5).

### Corregido

- Referencias erróneas a «ADR 0033» para los permisos delegados en comentarios y
  documentación (ese ADR trata la fecha de nacimiento): ahora apuntan a S-27.

## [2.136.2] — 2026-10-19

### Seguridad

- **S-38** (`docs/security/AUDITORIA-2026-10.md`, decimosexta pasada): tras borrar una
  cuenta, las respuestas a sus hilos antiguos, los «me gusta» y los mensajes en
  conversaciones privadas ya abiertas volvían a crear notificaciones para la lápida (con
  extracto del privado) y las empujaban por SSE a cualquier pestaña aún abierta; además
  `user_settings` y `user_permissions` sobrevivían al borrado. `NotificationService.notify`
  descarta destinatarios borrados, `AccountErasureService` cierra el canal en vivo
  (`SessionRevoker`) y `PersonalDataEraser` borra preferencias y permisos delegados (ADR
  0018, tercera ronda). `SelfServiceDeletionFlowTest` (+1).

### Mantenimiento

- `AppealService.forBan` sin llamadores: eliminado.

## [2.136.1] — 2026-10-19

### Seguridad

- **S-36** (`docs/security/AUDITORIA-2026-10.md`, decimoquinta pasada): los avisos del equipo
  (sanción, veredicto de denuncia, apelación resuelta, hilo moderado, cambio de rol,
  advertencia del filtro, seguridad) llegaban con `actorUsername` y la campana imprimía
  «· por {moderador}» al denunciante y al sancionado; además un «ignorar» sobre un miembro con
  permisos delegados retenía sus sanciones y veredictos. `NotificationType.fromTheTeam()`:
  salen sin nombre y ningún ignorado los frena; `actor_id` sigue en la fila para la auditoría.
  `NotificationFlowTest` (+1), `WordFilterFlowTest`.
- **S-37**: el flujo SSE de la campana seguía entregando avisos tras cambiar la contraseña,
  «cerrar las demás sesiones», restablecer por correo o un reinicio de 2FA por el equipo
  (`tokenVersion` solo se comprueba por petición). `SessionRevoker.revokeAll` sube la versión
  y cierra los emisores abiertos del miembro; `StreamTickets` limita a 8 tickets pendientes
  por cuenta. `AuthFlowTest`, `NotificationStreamCeilingTest` (+1), `StreamTicketsTest` (+1).

## [2.136.0] — 2026-10-19

### Seguridad

- **S-34** (`docs/security/AUDITORIA-2026-10.md`, decimocuarta pasada): la cola de señales de
  bienestar colgaba de `moderation.reports`, delegable a miembros; quien recibía las
  denuncias leía también las señales y el historial de cualquier miembro. Clave nueva
  **`moderation.safety`** («Revisar las señales de apoyo»), del equipo por defecto, exigida en
  cola, resumen, historial y revisión. Un miembro con denuncias delegadas necesita ahora la
  concesión explícita. ADR 0012 actualizado. `SafetySignalFlowTest` (+1).
- **S-35**: un miembro ignorado podía comentar bajo las publicaciones de quien le ignora y en
  el muro de quien le ignora (`ProfilePostService.comment` solo miraba el aislamiento).
  `SettingsService.turnsAway` cierra ambas con el mismo 403 que el aislamiento.
  `IgnoreReachFlowTest` (+4).

### Corregido

- El catálogo de permisos (`GET /api/admin/permissions`) llega traducido según
  `Accept-Language` (`MessageKey` + `ServerMessages`, 9 claves de servidor); el diálogo de
  permisos en inglés ya no mezcla idiomas.

## [2.135.0] — 2026-10-19

### Añadido

- **Panel de moderación** (BACKLOG B-68, `docs/UI-AUDIT-2026-10.md` U-19): cada tarjeta de
  denuncia lleva ahora la categoría («Normas», «Spam» o «Preocupación por la persona», esta
  última en tono sereno) y el tipo de contenido («Mensaje» o «Muro») en la cabecera; el
  resumen incluye «Actividad reciente del equipo» (`TeamActivityComponent`): las ocho últimas
  entradas del registro con acceso al historial completo.

### Corregido

- **Interfaz en inglés con migas de pan en español** (U-20): nueve migas (`Marcadores`,
  `Miembros`, `Notificaciones`, `Conectados`, `Etiquetas`, `Trofeos`, `Vigilados`,
  `Novedades` y la del perfil) y las etiquetas de tipo de las notificaciones
  («Respuesta», «Mención», «Sanción levantada»…) no pasaban por el catálogo; también el
  botón «Iniciar sesión» del aviso de sesión caducada, «Todas las acciones» del filtro
  del historial, el «en» de «Denunciado por X en …» y «N en M avisos» del expediente.
  +23 claves en `en.json`. `ui-shots.mjs` admite `"lang"` por captura para revisar la
  interfaz inglesa.

### Seguridad

- **S-33** (`docs/security/AUDITORIA-2026-10.md`, decimotercera pasada): un alta sin
  confirmar (ADR 0035) aceptaba publicaciones en su muro, seguimientos, conversaciones,
  «ignorar» y sanciones, y una sola de esas filas congelaba la limpieza de **todas** las
  altas caducadas (clave foránea sin `ON DELETE` dentro de una única transacción).
  `UserRepository.findByUsername` exige ahora el correo confirmado —solo el flujo de
  verificación usa `findPendingByUsername`—, así que los 68 llamadores responden 404 como
  a una cuenta eliminada; `EmailVerificationMaintenance.purgeStale` va cuenta por cuenta en
  transacciones propias y una referencia extraviada se registra y se salta.
  `EmailVerificationFlowTest` (+2).

## [2.134.0] — 2026-10-19

### Añadido

- **Herramientas del equipo al estilo de los foros clásicos** (ADR 0038, BACKLOG B-67,
  `docs/UI-AUDIT-2026-10.md` U-15…U-18):
  - **Barra del equipo** bajo la navegación, solo para STAFF/ADMIN: denuncias, cuarentena y
    apelaciones con su número y enlace directo a cada cola, más los accesos a las consolas.
    `GET /api/moderation/pending-count` devuelve ahora el desglose (`reports`, `appeals`,
    `quarantined`) junto al `count` de siempre.
  - **Moderación en línea en el hilo**: casilla en cada mensaje y barra flotante con
    «Marcar spam» y «Eliminar» por lote (una confirmación, una llamada auditada por mensaje;
    si caen todos los mensajes, el hilo se va con ellos como en la eliminación individual).
  - **Moderación en línea en el tablón**: casilla en cada hilo y barra con fijar, quitar
    fijado, cerrar, abrir y eliminar por lote.
  - **Consolas con navegación lateral agrupada**: moderación (Panel · Colas · Miembros ·
    Historial) y administración (Comunidad · Contenido · Protección · Sistema), con
    contador por sección y las colas con trabajo teñidas; en móvil vuelve a ser la tira
    desplazable. Las direcciones `?pestana=` no cambian.

### Seguridad

- Duodécima pasada (`docs/security/AUDITORIA-2026-10.md`): revisión de los endpoints que la
  moderación en línea encadena (`moderate`, `move`, `DELETE /threads/{id}`,
  `DELETE /posts/{id}`, `/posts/{id}/spam`) y del nuevo desglose de `pending-count`; sin
  hallazgos nuevos (todos exigen equipo o permiso delegado en el servidor; el desglose son
  tres cifras bajo el permiso `AUDIT`).

## [2.133.1] — 2026-10-19

### Seguridad

- **Denunciar ya no sirve para leer lo retenido** (S-32, `docs/security/AUDITORIA-2026-10.md`,
  BACKLOG B-66): `POST /reports` devolvía un extracto del mensaje denunciado sin aplicar la
  regla de visibilidad, así que un id numérico bastaba para leer un mensaje en cuarentena o
  de un hilo retirado; ahora responde el mismo 404 que la página del hilo y no crea la
  denuncia. Reaccionar a un mensaje retenido tampoco es posible. Reasignar una apelación ya
  resuelta responde 400.

## [2.133.0] — 2026-10-19

### Seguridad

- **Ignorar cierra el contacto de verdad** (S-31, `docs/security/AUDITORIA-2026-10.md`,
  BACKLOG B-65): hasta ahora la relación solo ocultaba mensajes en hilos; el miembro
  ignorado podía abrirte conversaciones privadas, responder en las abiertas, publicar en
  tu muro y hacerte sonar la campana. Ahora no puede ninguna de las cuatro cosas: las
  conversaciones nuevas y el muro responden «no acepta…» igual que una política de
  privacidad, la respuesta en una conversación abierta es 403 mientras sigas en ella y
  ningún aviso suyo llega a tu campana. Dejar de ignorar lo reabre todo. Ajustes y el
  perfil explican lo que hace.

## [2.132.0] — 2026-10-19

### Seguridad

- **Avisos de seguridad al buzón** (S-30, `docs/security/AUDITORIA-2026-10.md`, BACKLOG
  B-64): cambiar la contraseña, activar o desactivar la verificación en dos pasos y pedir
  la baja envían ahora un correo a la dueña de la cuenta (cuando hay remitente y buzón)
  con lo que pasó, la fecha de baja cuando toca y qué hacer si no fue ella. Un relé que
  rechaza no deshace el cambio; un intento fallido no avisa a nadie. Novena pasada de la
  auditoría: exportación, baja, push, notificaciones y consolas revisados sin más
  hallazgos (un BAJO documentado).

## [2.131.1] — 2026-10-19

### Corregido

- **Las consolas explican por qué** (U-14, `docs/UI-AUDIT-2026-10.md`, BACKLOG B-63): 51
  manejadores de error en moderación y administración descartaban la respuesta de la API y
  decían «No se pudo…» a secas. Ahora muestran el motivo que la API da —permiso que falta,
  «Solo un administrador puede…», denuncia ya cerrada, campo inválido, espera de un 429— y
  el texto genérico solo cuando no hay ninguno.

### Seguridad

- Revisión de la ronda sobre la consola: toda acción irreversible pide confirmación; las
  respuestas de la API bajo `/api/moderation/**` y `/api/admin/**` comprobadas en vivo con
  una cuenta STAFF (404 por id ajeno, 403 nominal al tocar al equipo o rutas de ADMIN, 400
  con el campo). Sin hallazgos nuevos.

## [2.131.0] — 2026-10-19

### Añadido

- **Vuelta para quien pierde la app de autenticación** (ADR 0037, BACKLOG B-62). Hasta ahora
  perder el móvil con el TOTP era perder la cuenta para siempre: el restablecimiento por
  correo no toca el segundo factor a propósito y no existía otra salida.
  `DELETE /api/admin/users/{username}/second-factor` (solo ADMIN, nunca sobre una misma):
  desactiva el factor, cierra todas las sesiones y deja tres rastros —notificación
  `SECURITY` (nueva, no silenciable, abre Ajustes › Cuenta), correo de aviso con remitente y
  `totp_reset` en la auditoría más `RESET_SECOND_FACTOR` en el historial del miembro—. En la
  consola, «Restablecer 2FA…» con un diálogo que recuerda comprobar la identidad por otro
  canal antes de pulsar.
- **Dirección de contacto del equipo** (`contactEmail` en la configuración del sitio,
  pública en `GET /api/site`) y tarjeta «Acceso a tu cuenta» en la ayuda: qué hacer sin
  contraseña y sin app, y cómo escribir al equipo (desde el correo de la cuenta). Sin
  dirección configurada, la tarjeta lo dice en vez de prometer un canal que no existe.
- Ajustes › Verificación en dos pasos: botón «Copiar clave», enlace `otpauth://` para abrirla
  en la app, y aviso de que la clave guardada es la forma de volver a configurarla sin ayuda;
  el paso TOTP del login enlaza a la ayuda para quien ya no tiene la app.

### Seguridad

- Revisión de la ronda: el restablecimiento queda en ADMIN (no STAFF) para que una
  moderadora engañada no baste para abrir media cerradura; la ruta vive bajo `/api/admin/**`
  y `StaffPerimeterTest` la cubre; `MemberCard` sigue sin exponer si una cuenta usa TOTP.

## [2.130.1] — 2026-10-19

### Corregido

- **Alta de cuenta sin respuesta ante un error** (U-13, `docs/UI-AUDIT-2026-10.md`): la pantalla
  de registro guardaba el error del servidor pero no lo mostraba; un nombre o correo ya en uso,
  un código de invitación rechazado o un 429 dejaban el formulario mudo. Ahora aparece como
  alerta bajo las casillas, con las mismas palabras que devuelve la API. La prueba de alta
  consulta el DOM, no solo la señal.
- La pantalla «Revisa tu correo» explica cómo obtener otro enlace de activación (entrar con
  usuario y contraseña lo reenvía).

### Seguridad

- Revisión de la ronda sobre el área de alta y recuperación: todas las rutas públicas de
  `/api/auth` siguen tras `LoginRateGuard` (alta, sondeo de usuario, restablecimiento,
  verificación), el correo se compara sin distinguir mayúsculas y la respuesta al
  restablecimiento es uniforme (ADR 0036). Sin hallazgos nuevos.

## [2.130.0] — 2026-10-19

### Seguridad

- **Sexta pasada de la auditoría** (`docs/security/AUDITORIA-2026-10.md`, BACKLOG B-60): qué
  puede costar una petición y hasta dónde llega una cuenta corriente, medido contra la API
  sin nginx delante.
  - **S-23 (ALTO)**: ningún cuerpo de `/api/**` supera ya **2 MiB**: `RequestBodyLimitFilter`,
    el primero de la cadena, responde `413 application/problem+json` a un `Content-Length`
    mayor sin leer el flujo y corta en el mismo punto un cuerpo troceado (el manejador lo
    traduce a 413, no a «JSON inválido»). Antes un `POST /auth/login` de 20 MB sin sesión se
    materializaba entero en memoria. `serenity.security.max-request-bytes` lo ajusta.
  - **S-24**: la búsqueda admite 200 caracteres y 12 palabras (`400` traducido; `quick`
    responde vacío); `maxlength` en las cuatro cajas de la SPA. El índice compila una cláusula
    por palabra y una URL entera eran ~900.
  - **S-25**: ocho flujos SSE por cuenta; el noveno cierra el más antiguo.
  - **S-26**: `change-password`, `2fa/enable` y `2fa/disable` gastan el presupuesto de login de
    la dirección y la cuenta: una sesión robada no prueba contraseñas ni códigos TOTP más
    deprisa que el formulario de entrada.
  - **S-27**: `/api/admin/**` y `/api/moderation/**` tienen perímetro propio
    (`StaffConsoleInterceptor` sobre `PublicRoutes.STAFF_PREFIXES`): quien no es STAFF/ADMIN ni
    tiene ningún permiso delegado recibe 403 antes de que se enlace o valide el cuerpo —antes,
    un miembro obtenía con `{}` los errores de validación de 17 formularios del equipo— y la
    negativa queda en la auditoría como `permission_denied`. Los permisos granulares siguen
    dentro. `StaffPerimeterTest` recorre todas las rutas mapeadas bajo esos prefijos y exige
    401 sin sesión y 403 a un miembro.
  - Dependencias Maven cruzadas con la GitHub Advisory Database (2026-10-19): sin avisos
    nuevos; `npm audit` solo con los de herramientas de compilación ya aceptados.

### Verificación

- `RequestBodyLimitTest` (4), `NotificationStreamCeilingTest` (1), `StaffPerimeterTest` (1),
  `SearchFilterFlowTest` (+1), `LoginRateLimitBypassTest` (+1); suite H2 completa; checkstyle;
  `i18n-check` con cuatro claves nuevas; typecheck, lint y build de la SPA.

## [2.129.0] — 2026-10-19

### Añadido

- **`GET /api/metrics` cuenta tres subsistemas que hasta ahora operaban a ciegas**
  (BACKLOG B-59, ADR 0015 ampliado): el pool de conexiones HikariCP
  (`serenity_db_pool_connections{state="active|idle|pending"}`, `_max`), el índice de
  búsqueda propio (`serenity_search_index_queries_total`, duración acumulada y máxima,
  reconstrucciones, `rebuild_running`, documentos y duración de la última) y el correo
  saliente (`serenity_mail_{sent,failures}_total`). Siguen siendo números en memoria: la
  exposición no consulta la base de datos. Tres reglas de alerta de ejemplo nuevas en
  `docs/API.md` (pool saturado, relé que rechaza, índice lento).

### Rendimiento

- **El widget de cumpleaños leía los ajustes de cada miembro con fecha visible**, dentro o
  fuera de la ventana (14 sentencias con diez miembros). Filtra la ventana primero y lee
  las fichas con `toCards`: 4 sentencias, constantes.
- `WidgetQueryBudgetTest` fija el presupuesto de las cuatro páginas que no lo tenían:
  clasificación 4, destacados 5, cumpleaños 4, nube de etiquetas 2.

### Verificación

- `MetricsEndpointTest` (+8 familias), `SmtpOutboundMailTest` (+1: aceptados y rechazados a
  través de `MeteredOutboundMail`), `SearchIndexFlowTest` (métricas del índice),
  `WidgetQueryBudgetTest` (nuevo); suite H2 completa; checkstyle.

## [2.128.0] — 2026-10-19

### Rendimiento

- **El arranque de la SPA pesa un 25 % menos** (BACKLOG B-58): de 700 kB crudos / 186 kB
  transferidos a **526 kB / 140 kB**. Dos causas medidas con `--stats-json`:
  - El diccionario inglés (1 964 claves, 138 kB / 40 kB) iba en el chunk inicial de todos
    los visitantes, también los de español. Ahora es un chunk propio que `I18nService`
    carga con `import()` la primera vez que se pide inglés; un `provideAppInitializer`
    espera a `whenReady()` antes del primer pintado, así nadie ve claves en español.
    `set(lang)` devuelve la promesa de los textos en pantalla; si el chunk no llega (sin
    red) la pantalla sigue en español y el siguiente cambio reintenta. ADR 0026 ampliado.
  - `@angular/forms` (54 kB) entraba en el cascarón solo por la caja de apelación de la
    puerta de sanción; la caja usa `[value]`/`(input)` y el formulario `(submit)` nativo.
- `docs/BUNDLE-AUDIT.md` reescrito con las cifras de hoy (la anterior era de v2.4.6).

### Verificación

- `i18n.service.spec` (+1), `sanction-gate.component.spec` (+1), 16 specs pasan a
  `await set('en')`; Jest 744/744; typecheck, lint y build sin avisos.

## [2.127.0] — 2026-10-19

### Añadido

- **`make nginx-check`** (BACKLOG B-57): ensayo de `deploy/nginx/*` sin Docker. Renderiza la
  plantilla como lo hace la imagen oficial (`envsubst` solo de `SERENITY_API_UPSTREAM`),
  comprueba leyendo que los fragmentos incluidos existen, que no queda ninguna variable sin
  sustituir y que la tabla de límites de `deploy/README.md` y la expresión del `location`
  estrecho nombran las mismas rutas, y pasa el resultado por `nginx -t` en un prefijo que
  imita el de la imagen. Con `NGINX_SMOKE_PORT=n` arranca ese nginx delante de la API y la
  SPA locales y verifica cabeceras de endurecimiento, `Server` sin versión, caché de
  `index.html` y bundles, rutas de la SPA, proxy, `429` del límite estrecho tras la ráfaga y
  registro de acceso sin cadena de consulta ni `Referer`. En `make check` y en la CI (que
  instala `nginx-core` y lo exige con `TOOLS_STRICT`); sin nginx avisa y pasa.

### Corregido

- El `log_format serenity` anotaba `$uri`, que tras `try_files` ya es `/index.html`: todas
  las rutas de la SPA se registraban iguales. Ahora la ruta se recorta de `$request_uri` con
  un `map`, sin cadena de consulta (lo descubrió el humo del ensayo).

### Verificación

- `make nginx-check` con nginx 1.31.6: plantilla, 9 rutas estrechas en paridad, `nginx -t`
  OK; `--smoke 18081` contra la API y la SPA locales en verde. `gates-check`, `lint-sh`.

## [2.126.1] — 2026-10-19

### Seguridad

- **Un alta pendiente de confirmar el correo no es miembro todavía** (auditoría S-22,
  BACKLOG B-56): hasta abrir su enlace no aparece en el directorio ni en la búsqueda de
  miembros, no cuenta en el total ni como «último miembro», no sale en el widget de
  cumpleaños ni en la clasificación, y su perfil responde `404`. Antes, durante los 7 días
  de la purga, cualquiera podía confirmar desde fuera que alguien había pedido ese nombre y
  con qué cumpleaños. El nombre sigue reservado (`username-available`), por diseño.

### Verificación

- `EmailVerificationFlowTest` (+1): invisible en directorio, búsqueda, perfil y estadísticas
  antes de activar; miembro corriente —y «último miembro»— después. Suite Java 542/542.

## [2.126.0] — 2026-10-19

### Añadido

- **«¿Olvidaste tu contraseña?» por correo** (BACKLOG B-55, ADR 0036), solo cuando el foro
  tiene remitente (`GET /api/site` → `passwordResetAvailable`; sin él, el enlace del login
  sigue llevando a la ayuda). `POST /api/auth/password-reset {identifier}` responde **siempre
  `202`**, se escriba el usuario, el correo o nada que exista, y el correo sale en un hilo
  aparte para que la respuesta tarde lo mismo. El enlace (`/correo/contrasena?token=`) vale
  una hora y **una sola vez**: el token lleva dentro de lo firmado un resumen del hash de la
  contraseña vigente, así que cambiarla —por el enlace o desde Ajustes— lo mata.
  `POST /api/auth/password-reset/confirm {token, password}` aplica la misma política que el
  alta, cierra todas las sesiones (`tokenVersion`), audita `password_reset` y **no abre
  sesión**: se entra como siempre, segundo factor incluido. Un alta pendiente recibe su
  enlace de activación; una cuenta eliminada, nada. Límites: 10 solicitudes/h por IP
  (presupuesto del alta), 3 correos/h por cuenta, zona estrecha de nginx.
- SPA: páginas `/contrasena/olvidada` y `/correo/contrasena` (un componente), comprobación
  local de la política antes de enviar, token fuera de la barra de direcciones; etiqueta
  `password_reset` en la auditoría; 13 claves i18n nuevas en la SPA y 5 en el servidor.
- `MailTokenService` admite un cuarto segmento firmado (*binding*) y `Claim.boundTo` lo
  compara en tiempo constante; los tokens de tres segmentos siguen valiendo.

### Verificación

- `PasswordResetFlowTest` (3): respuesta idéntica para cuenta y no cuenta; política aplicada;
  sesiones antiguas muertas y contraseña antigua inválida; el enlace no vuelve a servir ni
  tras un cambio desde Ajustes; tokens de otro propósito o sin atado rechazados; tres correos
  por hora y cuenta. Spec de `password-reset` (4). Suite Java 541/541, Jest 742/742.

## [2.125.0] — 2026-10-18

### Seguridad y límites

- **El enlace de activación vale una sola vez** (S-19, BACKLOG B-54, ADR 0035). Hasta ahora
  `POST /api/auth/verify-email` era idempotente y devolvía una sesión nueva en cada uso durante
  las 48 horas del token: una contraseña escrita en una URL. Una cuenta ya activa responde
  `400 «ya está activada: entra con tu contraseña»`; la SPA retira el token de la barra de
  direcciones en cuanto lo envía.
- **nginx deja de escribir cadenas de consulta y `Referer` en el registro de acceso**: formato
  propio `serenity` (método, ruta, protocolo, estado, bytes, agente). Los tokens de los enlaces
  de correo (`/correo/verificar`, `/correo/confirmar`, `/correo/baja`) y las búsquedas (`?q=`)
  ya no quedan en un fichero que se rota y se copia. `verify-email` pasa a la zona estrecha
  `serenity_auth` (20/min).
- La rama uniforme del alta cuesta lo mismo exista o no la dirección: el hash de la contraseña
  se calcula antes de la consulta (S-20).
- El aviso «ya tienes una cuenta» distingue el estado de la cuenta (S-21): a un alta pendiente
  se le reenvía el enlace de activación; a una cuenta eliminada se le dice que la dirección
  estuvo vinculada a una cuenta ya eliminada y cómo volver, sin nombre de usuario.
- Auditoría de seguridad: cuarta pasada documentada (`docs/security/AUDITORIA-2026-10.md`,
  S-19…S-21), con lo revisado que salió bien (tokens HMAC con propósito y caducidad, API sin
  consultas en los registros, `Referrer-Policy`).

### Verificación

- `EmailVerificationFlowTest` (6): el enlace reutilizado responde 400; aviso según el estado
  de la cuenta (pendiente → enlace, eliminada → nota sin usuario). Spec de `email-link` (7):
  el token sale de la dirección al usarse. Suite Java 538/538, Jest 738/738.

## [2.124.0] — 2026-10-18

### Seguridad y límites

- **El alta verifica el correo cuando el foro tiene remitente, y responde igual exista o no
  la dirección** (S-18, BACKLOG B-53, ADR 0035). `POST /api/auth/register` ya no contesta
  `409 «correo ya registrado»` donde hay SMTP: responde `202 {emailVerificationPending: true}`
  sin sesión, byte a byte igual en los dos casos, y es el buzón quien distingue —un enlace de
  activación de 48 horas para la cuenta nueva o un aviso «ya tienes una cuenta (usuario X)»
  para la dirección repetida—. El nuevo `POST /api/auth/verify-email {token}` confirma la
  dirección, lo anota en la auditoría (`email_verified`) y abre la primera sesión. Entrar con
  la contraseña correcta y el correo sin confirmar responde `403` con
  `type: urn:serenity:problem:email-unverified` y reenvía el enlace (3 por hora y cuenta). Si
  el relé rechaza el correo, el alta se deshace entera (`503`). Las altas que no se confirman
  en siete días se eliminan físicamente (`EmailVerificationMaintenance`, `register_expired`) y
  devuelven el nombre de usuario y la invitación que gastaron. **Sin remitente nada cambia**;
  `serenity.mail.verify-registration=false` lo apaga aun con remitente.
- **Migración V56** (H2 y PostgreSQL): `users.email_verified_at`, rellenado con `created_at`
  en las cuentas existentes; la entidad lo rellena por defecto, de modo que la semilla y
  cualquier otra vía de alta producen cuentas utilizables.
- Los problemas de la API pueden llevar `type` (RFC 9457, `urn:serenity:problem:<nombre>`)
  cuando el cliente debe decidir algo a partir de ellos; el texto sigue siendo libre.

### Interfaz

- Tras un alta pendiente la pantalla de registro muestra «Revisa tu correo» con la
  dirección escrita; `/correo/verificar?token=` reutiliza la página de los enlaces del
  resumen y, al activar, deja la sesión abierta; el `403` del login se presenta como aviso
  persistente, no como error. Etiquetas del registro de seguridad para los tres códigos
  nuevos; 15 claves i18n nuevas en la SPA y 10 en el servidor.

### Verificación

- `EmailVerificationFlowTest` (5): alta → 403 con reenvío → activación con sesión → login;
  dirección repetida con respuesta idéntica y aviso al titular sin dejar el correo en la
  auditoría; relé caído sin cuenta residual; token de otro propósito rechazado; purga que
  respeta altas recientes y confirmadas. Specs Jest nuevos en registro, login y
  `email-link`. Suite Java 537/537, Jest 737/737.

## [2.123.0] — 2026-10-17

### Seguridad y límites

- **El historial de la fila de miembro deja de guardar datos personales y secretos**
  (S-17, BACKLOG B-52, ADR 0034). Envers copiaba en cada revisión de `users_aud` el hash de
  la contraseña, el secreto TOTP, el correo, la última IP, la fecha de nacimiento, la
  biografía, la ubicación, el género, la firma y la sección visitada; nada en la aplicación
  leía esos valores y quedaban fuera del alcance de la baja de cuenta y de la retención de
  IPs. Los diez campos pasan a `@NotAudited` y la **migración V55** (H2 y PostgreSQL) elimina
  las diez columnas con lo que contuvieran, por decisión del propietario del foro. La
  cronología quién/cuándo, el usuario, el rol y las sanciones se conservan. Un inicio de
  sesión ya no abre revisión.
- Auditoría de seguridad: tercera pasada documentada (`docs/security/AUDITORIA-2026-10.md`),
  con lo revisado que salió bien y el hallazgo S-18 pendiente (el alta confirma correos ya
  registrados; B-53, depende de verificación de correo con SMTP).

### Herramientas

- `tools/schema-map` entiende `ALTER TABLE … DROP COLUMN` (una columna por sentencia, con
  o sin `IF EXISTS`) y retira los índices que la cubrían; prueba nueva (27 en total). Sin
  ello, `make postgres-migrate` daba por presentes las columnas eliminadas.

### Verificación

- `UserRevisionPrivacyFlowTest` (2): tras alta, perfil completo y cambio de contraseña
  ninguna revisión lleva los campos; la tabla no tiene las columnas; la baja conserva la
  cronología. Suite Java 532/532; `make postgres-migrate` contra PostgreSQL 16 real;
  `schema-check`, `schema-parity`, `audit` (guardián con la excepción anotada en V55).

## [2.122.1] — 2026-10-17

### Cambiado

- **Marca fuera de la página con la hoja del Jardín** (ADR 0032, `docs/DESIGN.md` 4b).
  `assets/brand/mark.svg` adopta la silueta `--radius-leaf` (52 % 14 % 52 % 14 %) que ya
  dibuja `.brand-dot` en la cabecera, el portal y el pie; de ella se regeneran el favicon, los
  iconos de la PWA (192/512 transparentes y `maskable` con margen seguro del 20 %) y la
  imagen social `og-default.png`, ahora con Fraunces e Instrument Sans sobre el fondo oscuro
  del tema en lugar de una sans genérica y el cuadrado redondeado anterior.
- Nuevo guion reproducible `tools/ui-audit/brand.mjs` (`npm run brand`): genera los cinco
  ficheros con el Chromium del ui-audit y las fuentes del repositorio; nada se retoca a mano.
- `sw.js` pasa a 2.122.1 para que la cáscara instalada refresque los iconos.

## [2.122.0] — 2026-10-17

### Seguridad y límites

- **Fecha de nacimiento minimizada** (S-06, BACKLOG B-51, ADR 0033). La fecha completa
  (`birthDate`) solo viaja en el propio perfil; los demás —y los lectores anónimos— reciben
  `birthday` (día-mes ISO `--MM-DD`), `age` (calculada en el servidor) y `birthdayToday`. El
  widget `GET /api/members/birthdays` pierde `birthDate` y gana `birthday`. La SPA ya no
  deriva la edad en el navegador.
- Nuevo ajuste de privacidad **«Mostrar mi cumpleaños y mi edad»** (`showBirthday`,
  `user_settings.show_birthday`, migración V54 en H2 y PostgreSQL, verdadero por defecto):
  apagado, el perfil no muestra día-mes, edad ni «¡hoy!» y el miembro desaparece del widget.
  La política de edad mínima (ADR 0019) no cambia.

### Cambiado

- Etiqueta del campo de fecha en Ajustes: deja de decir «pública» y explica qué ve cada cual.
- `MemberProfileDto.withViewerContext` solo recibe el indicador de ignorado; `birthdayToday`
  se decide al construir el perfil, con la visibilidad en la mano.

### Verificación

- `BirthdayPrivacyFlowTest` +2 (terceros y anónimos sin fecha completa; interruptor que oculta
  y saca del widget; dueño intacto); `profile.component.spec` +1 (día-mes + edad del servidor,
  29 de febrero); `settings.component.spec` +1 (interruptor). `schema-check`, `schema-parity`,
  `api-surface` y `docs/SCHEMA.md` regenerado (55 tablas).

## [2.121.0] — 2026-10-17

### Seguridad y límites

- **Aviso amable sobre la contraseña al entrar** (S-16, BACKLOG B-50; cierra el pendiente del
  ADR 0031). Tras una entrada correcta, `PasswordPolicy.advice` mira la contraseña en el
  único momento en que está en claro y la respuesta de `POST /api/auth/login` y
  `POST /api/auth/login/verify` incluye `passwordAdvice`: `common` (está en la lista de
  13 304 contraseñas comunes, también sin su decoración de dígitos y símbolos), `identity`
  (lleva el nombre de usuario o el correo) o ausente. Con TOTP el consejo viaja dentro del
  desafío y solo sale con la sesión. **Nunca bloquea**, no se guarda, no se registra ni se
  audita.
- La SPA lo muestra una vez por sesión (`AuthStore.passwordAdvice`, `sessionStorage`) como
  aviso en el cascarón, con el motivo en lenguaje llano, enlace a `/ajustes?tab=cuenta` y
  botón «Ahora no»; una sesión nueva sin consejo (cambiar la contraseña) lo retira sola, y
  cerrar sesión lo borra.

### Corregido

- Notificaciones: el botón de descartar vive en su propia celda de acciones; `make ui-audit`
  con una cuenta con avisos sin leer ya no señala la fila abrible y la cruz como «hermanos»
  de alturas distintas (20 hallazgos → 0).

### Verificación

- api-test 528/528; web-test 731/731; build 695.50 kB sin avisos; a11y-check AA; ui-audit 0
  hallazgos (23 rutas × 2 anchos, con una cuenta con notificaciones); i18n-check 0 (1934
  claves); checkstyle y guard limpios.
- `LoginHardeningTest` +3 (lista común, identidad, desafío TOTP); `auth-store.spec` +2;
  `app.component.spec` +2 (texto, enlace, descarte, sin sesión). Capturas en claro/oscuro y
  móvil.

## [2.120.1] — 2026-10-17

Remate de la identidad «Jardín» en las pantallas que quedaban (B-49, seguimiento).

### Cambiado

- Página de miembro: el punto de presencia se apoya en la esquina cerrada de la hoja del
  avatar (antes flotaba en la tarjeta).
- Calendario y recursos: el vacío «aún no hay nada» usa la ilustración `seedling`.
- Icono de cabecera de página (`.page-head h1 > app-icon`) con radio hoja; página 404 con
  la cifra en Fraunces.

### Corregido

- El círculo punteado del icono de los vacíos se aplicaba a cualquier icono anidado
  (botones y enlaces de la 404 salían dentro de un círculo); ahora solo al hijo directo.
- Calendario: «Octubre De 2026» → «Octubre de 2026» (la inicial se pone en mayúscula en
  código, sin `text-transform: capitalize`); con spec.

### Verificación

- web-test 727/727; typecheck, lint y build sin avisos (692.69 kB); a11y-check AA;
  ui-audit 0 hallazgos (23 rutas × 2 anchos); i18n-check 0; guard sin hallazgos.

## [2.120.0] — 2026-10-17

Identidad visual propia, concepto «Jardín» (B-49, ADR 0032, guía en `docs/DESIGN.md`): la
interfaz deja de ser intercambiable sin tocar funcionalidad, API ni datos.

### Añadido

- Tipografía autohospedada: **Instrument Sans** (interfaz) y **Fraunces** (titulares, marca,
  cifras grandes, énfasis), variables, subconjunto latino, SIL OFL 1.1
  (`src/assets/fonts/`, `src/styles/_fonts.scss`); las dos romanas se precargan en
  `index.html` y las cuatro entran en la precaché del service worker.
- Componente `app-illustration` (`shared/illustration/`): tres motivos SVG propios en línea
  (`sprig`, `seedling`, `calm`), `aria-hidden`, color `currentColor`, con spec.
- Tokens `--radius-leaf`, `--radius-leaf-soft`, `--radius-btn`, `--warm`, `--warm-soft`,
  `--font-text`, `--font-display`; utilidades `.display-number` y `.display-em`.
- Fundido de 180 ms entre rutas (`withViewTransitions`, sin transición inicial), con reglas
  explícitas que lo anulan bajo `prefers-reduced-motion` y en modo calma.
- `docs/DESIGN.md`: tipografía, forma, color, ilustración, movimiento, cómo añadir pantallas
  y licencias.

### Cambiado

- Superficies «de papel»: tema claro cálido (`--bg #f3f1ea`, `--panel #fffdf8`), tema oscuro
  verde-gris (`--bg #131815`), degradados suaves y grano fijo en el fondo.
- Portada: hero con rama ilustrada, título `h1` en Fraunces con énfasis itálico
  («…escuchar y *mejorar*.»), cabeceras de grupo con marcador hoja, iconos de tablero y
  botones de ánimo con radio hoja, cifras en serif, posición de tendencias en forma de hoja.
- Cabecera y pie: marca en Fraunces, subtítulo en itálica, línea de acento, selector de
  idioma con `--radius-btn`.
- Portal de acceso (entrar/registro): marca grande con eje óptico 144, dos ramas de marco
  (ocultas < 720 px), tarjeta con radio hoja suave.
- Hilo: cuerpo del mensaje a 1.02 rem / 1.7 / 72 ch de medida.
- Vacíos «aún no hay nada» (marcadores, vigilados, mensajes, miembros, etiquetas,
  notificaciones) con la ilustración `seedling`/`calm` y título en serif; los de error
  conservan su icono. Aviso de crisis de Ayuda con la ilustración `calm`.
- Avatares con radio hoja y iniciales en serif; `.btn`, `.icon-btn` con `--radius-btn`.
- `--warn` del tema claro pasa de `#8f7303` a `#886d03` para mantener AA sobre el nuevo papel.

### Verificación

- web-test 726/726 (112 suites); typecheck y lint limpios; build 692.69 kB inicial sin avisos.
- `make a11y-check` AA en claro/oscuro/calma; `make ui-audit` 0 hallazgos (23 rutas × 2
  anchos); `make i18n-check` 0 (1929 claves); guard sin hallazgos.
- Capturas revisadas a 1366 px (claro, oscuro, calma) y 390 px; el modo calma deja la
  pantalla sin movimiento.

## [2.119.0] — 2026-10-14

Segunda ronda de la auditoría de seguridad (credenciales y perímetro; `docs/security/AUDITORIA-2026-10.md`,
S-10…S-15, ADR 0031) y primera ronda de interfaz medida (`docs/UI-AUDIT-2026-10.md`, U-01…U-12).

### Seguridad y límites

- **Coste BCrypt 12** (`serenity.security.password-cost`; `SERENITY_PASSWORD_COST` en el compose; 4..31; 4 en
  pruebas; 0 = 12). Los hashes con coste menor se recalculan en el siguiente inicio de sesión de su dueño
  (`upgradeEncoding`); el hash señuelo de la mitigación de tiempos se genera al mismo coste. ADR 0031.
- **Lista de contraseñas comunes** (`passwords/common.txt`, 13 304 entradas de SecLists, MIT): registro, cambio y
  restablecimiento rechazan la contraseña, o su raíz sin dígitos ni símbolos (`Password2026!`), con el mensaje
  `TOO_COMMON`, traducido. Las pruebas pasan de `Password123` (ahora rechazada) a `Serenidad123`.
- `SecurityHeadersFilter` añade `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy:
  same-origin`, `X-Permitted-Cross-Domain-Policies: none` y amplía `Permissions-Policy` (pago, USB, sensores,
  *topics*). nginx: las mismas cabeceras en `deploy/nginx/security-headers.conf`, incluido en el `server` y en cada
  `location` con `add_header` propio; `server_tokens off`.
- nginx limita peticiones por dirección: `serenity_api` 30 r/s (ráfaga 60) para `/api/`, `serenity_auth` 20 r/min
  (ráfaga 10) para `login`, `login/verify`, `register`, `change-password`, `logout-sessions` y `2fa/*`; respuesta
  429. `/api/auth/me` y `username-available` quedan en la zona general.
- `deploy/compose.yml`: `no-new-privileges`, `cap_drop: ALL`; la API con `read_only: true` y `tmpfs /tmp`; la web
  recupera solo `CHOWN SETGID SETUID NET_BIND_SERVICE`. `deploy/README.md` explica el ajuste de `limit_req`, el
  `real_ip` tras un CDN y la vuelta atrás de `read_only`.
- `/.well-known/security.txt` (RFC 9116; `Contact`, `Policy`, `Expires` 2027-10-14) servido por la SPA; `.github/SECURITY.md`
  pasa a 2.119.x.

### Añadido

- **Marca**: `assets/brand/mark.svg` (la ficha verde con hoja de la cabecera), iconos PWA 192/512 reales (el 512
  era un marcador de posición), variantes `maskable` con margen seguro, `og-default.png` 1200 × 630, favicon SVG +
  PNG, ficha junto al nombre en el pie; `manifest.webmanifest` con `purpose` separados y entrada SVG.
- **`tools/ui-audit`** (`make ui-audit`, fuera de `make check`): mide la SPA real en Chromium sin cabeza —botones
  hermanos con alturas o radios distintos, objetivos < 24 px, desbordes, botones sin nombre— y captura cada
  pantalla en dos anchos, anónima y con sesión.
- `passwords/README.md` (origen y regeneración de la lista); `docs/UI-AUDIT-2026-10.md`; ADR 0031; BACKLOG B-47 y B-48.

### Cambiado

- Interfaz: cajas de estadísticas de foro/categoría en columnas iguales; acciones del bloque de bienvenida en rejilla
  (una columna ≤ 480 px); `.btn-brand` es alias de `.btn-primary`; barra de acciones de cada mensaje unificada a
  30 px; barra del calendario sin desborde en móvil (botones de icono 28 px, «Suscribirse» a fila completa);
  botones del editor ≥ 28 px; tarjeta «¿Necesitas ayuda urgente?» con cabecera y botón estándar; `.check-label`
  global; enlaces de acción de la portada y chips de etiqueta con objetivo ≥ 24 px (WCAG 2.5.8).
- Nueve plurales de portada, administración y moderación pasan por `t` (6 claves nuevas; 1928 en la SPA).
- `sw.js` versión 2.119.0 (la cáscara cacheada cambia: favicon e iconos nuevos).

### Corregido

- `GenderProfileFlowTest`, `AgePolicyFlowTest` y `SelfServiceDeletionFlowTest` registraban cuentas cuyo nombre
  (`identidad1`, `edad12`…) compartía cinco caracteres con la contraseña de prueba nueva y la regla de identidad las
  rechazaba según el orden de la suite; los prefijos cambian.

### Verificación

- API: 525/525 (H2), Checkstyle. Web: 724/724, lint, typecheck, build sin avisos (`dist` con
  `.well-known/security.txt`). `i18n-check` 0 hallazgos (SPA 1928; servidor 372). `audit` (guard) sin hallazgos;
  `deploy-env-check` 28 variables. nginx: `crossplane parse --strict` sobre la plantilla rellenada y los dos
  fragmentos. `ui-audit`: 0 hallazgos en 23 rutas × 2 anchos.
- **No ejecutado** (sin Docker aquí): `nginx -t` real, `docker compose up` con `read_only` y `limit_req` con tráfico.

## [2.118.1] — 2026-10-14

### Corregido

- **El pom no compilaba con Maven**: `tomcat.version` fijaba 10.1.58, el número que la GitHub Advisory
  Database da como corregido, pero esa etiqueta de Tomcat fue una votación fallida («not released» en su
  `changelog.xml`) y no existe en Maven Central (`Could not find artifact
  org.apache.tomcat.embed:tomcat-embed-core:jar:10.1.58`). Pasa a **10.1.61** (anunciada el 2026-10-12;
  10.1.59 fue la primera publicada con las correcciones). Jackson 2.21.7 y pgjdbc 42.7.14 sí resuelven.
  El fallo no se vio antes porque el entorno sin red compila contra el paquete offline (Boot 3.5.4) y los
  trabajos de la CI con Maven están parados por la facturación de Actions (ADR 0029).
- ADR 0022, `AUDITORIA-2026-10.md`, `BACKLOG.md` (B-37) y `ROADMAP.md` recogen la versión y la regla: la
  propiedad se toma de lo anunciado por el proyecto, no del número del aviso.

## [2.118.0] — 2026-10-14

### Añadido

- **`make postgres-migrate`** (BACKLOG B-46; `scripts-agent-ai/postgres-migrate.sh`, en `make check` y en el
  trabajo `tools` de la CI): aplica las 53 migraciones de `db/migration-postgres` con `psql` en un PostgreSQL 16
  efímero (`pgserver`, de `bootstrap-tools.sh`; o el de `PG_DSN`, vacío), una a una y cada una en su
  transacción como hace Flyway, y coteja `information_schema.columns` con lo que el texto promete. No necesita
  JVM ni driver JDBC: es la mitad de `postgres-smoke` que sigue funcionando cuando el paquete offline no trae
  `postgresql`/`flyway-database-postgresql`. Primera ejecución real de V50–V53 en el motor de producción.
- `tools/schema-map` 1.2.0: orden `live --catalog CSV` (módulo `live.py`): tablas, columnas, tipo (con las
  familias de `compare`) y nulabilidad, también en las sombras `_aud`; códigos 0/1/2; 6 pruebas.
- Las etiquetas de las reacciones de la SPA (`core/reaction-kinds.ts`) son claves `tk()`: los botones del hilo
  y las pestañas de «Quién reaccionó» (que reciben el nombre español de la API) pasan por `t`; 5 claves nuevas
  en el diccionario de la interfaz (1922).

### Cambiado

- `puertas.py` exige `TOOLS_STRICT=1` donde se llame a `postgres-migrate`, como con `postgres-smoke`.
- `.guard`: los diccionarios de traducción (`assets/i18n/**`, `resources/i18n/**`) se apartan de la regla de
  tamaño `oversized-file` con su motivo (el de la SPA pasaba de 1000 líneas desde la fase 2 de B-42 y
  `make audit` avisaba); `i18n-check` sigue vigilándolos.
- `README.md` (puertas y tabla de herramientas), `CONTRIBUTING.md`, `docs/API-STARTUP.md`, `BACKLOG.md`
  (B-46), ADR 0030 (nota de las reacciones), `tools/schema-map/README.md`.

### Seguridad y límites

- `postgres-migrate` se niega a usar una base de `PG_DSN` que no esté vacía y nunca toca la de la aplicación;
  el servidor efímero escucha solo en localhost, sin contraseña, y se destruye al salir. Sin `psql` avisa y se
  salta; con `TOOLS_STRICT=1` falla. Los binarios de pgjdbc de GitHub Releases y el código de Flyway desde
  Lombok se descartaron como vía: el primero sale por un host no permitido y el segundo exigiría un JAR
  compilado a mano con anotaciones expandidas (no es el artefacto que despliega producción).

### Verificación

- `make postgres-migrate`: 53 migraciones aplicadas en PostgreSQL 16.2, catálogo conforme (81 tablas, 1084
  columnas); inyectando una columna ausente, un tipo o una nulabilidad distintos el cotejo los señala.
  `tools-test` (schema-map 26), `tools-lint`, `lint-sh`, `gates-check`, `i18n-check` 0 hallazgos,
  `reactors-dialog` 8/8 (pestañas en inglés), web-typecheck/lint/build, `version-check`.

## [2.117.0] — 2026-10-14

### Añadido

- **Notificaciones en el idioma de quien lee** (BACKLOG B-45, ADR 0030). `notification.Notice`
  (`Notice.of("{0} respondió en «{1}».", usuario, título)`) sustituye al `String` en las dos sobrecargas de
  `NotificationService.notify(...)`: la fila guarda la plantilla española y los argumentos (V53
  `notifications.template`/`args`, también en `_aud`) además del español compuesto en `message`, y la API
  compone el texto al servirlo: `GET /api/notifications` con el `Locale` de `Accept-Language`, el evento SSE
  y el Web Push con el idioma de la cuenta (`lang`, ADR 0028). Los 33 puntos de emisión pasan a plantilla;
  «permanente», las reacciones («Me gusta», «Me encanta»…) y «resuelta»/«descartada» viajan como `MessageKey`.
- Los *feeds* públicos (`/api/feed/rss.xml`, `/api/events/calendar.ics`) traducen sus textos fijos (título
  y descripción del canal, «Abierto por {0} en «{1}».», `<language>`, nombre del calendario, «Enlace de
  reunión») según `Accept-Language` y responden `Vary: Accept-Language`.
- `tools/i18n-map` 1.3.0: el escáner `server-check` conoce `Notice.of(` (41 claves nuevas; 371 en el
  diccionario del servidor).

### Cambiado

- Los avisos anteriores a esta versión y los que no caben en las columnas (un extracto largo) no tienen
  plantilla y se sirven con el español guardado, en cualquier idioma; sin cabecera o con `es` el JSON es el
  mismo de antes.
- Los registros de moderación **se quedan en español a propósito**: son evidencia de auditoría y la SPA ya
  traduce sus códigos (razonamiento en ADR 0030).
- `docs/ARCHITECTURE.md` (i18n, tabla de migraciones V52/V53), `API.md`, `SCHEMA.md` regenerado, `BACKLOG.md`
  (B-45 cerrado), `ROADMAP.md`, `adr/README.md`.

### Seguridad y límites

- Los argumentos se guardan como JSON de cadenas y `{"key": …}`; al leer, un JSON ilegible o que no es una
  lista cae al texto español guardado, nunca a un error. `template` ≤ 300 y `args` ≤ 600 caracteres; el texto
  compuesto se recorta a 300 como antes. Los títulos, extractos y nombres se citan como se escribieron, sin
  pasar por el diccionario.

### Verificación

- `NotificationLanguageFlowTest` (5): reacción en es/en según cabecera con la fila inspeccionada
  (`template`, `args`, `message`), fila heredada sin plantilla servida tal cual en inglés, evento SSE en el
  idioma de la cuenta y campana española con la misma fila, argumentos de 700 caracteres sin plantilla y
  `message` de 300, RSS/ICS en inglés con `Vary`. `NotificationFlowTest` sin cambios (frases españolas byte a
  byte). `CommunityEventIcsServiceTest` con `ServerMessages`. Escáner: `Notice.of` en el servicio de muestra.
  api-test 521/521, checkstyle, `i18n-check` 0 hallazgos, `tools-test`, `tools-lint`, `schema-check`,
  `schema-parity`, `api-surface`, `guard-test`, `version-check`.

## [2.116.0] — 2026-10-14

### Añadido

- **Spring Boot 4, fase 0** (BACKLOG B-38, ADR 0029). `docs/BOOT4-MIGRACION.md`: por qué el salto no se
  hace a ciegas (sin Maven Central ni paquete `ci/deps-cache` 4.x verificable; los `.m2` ajenos de GitHub
  se descartan por cadena de suministro), inventario medido de lo que cambia (0 patrones bloqueantes; 8
  ficheros de `main` con imports de Jackson 2, 2 con SPI de Hibernate, 3 con paquetes de Boot que se
  mueven), pom propuesto con los *starters* nuevos y guion de la fase 1 con criterio de aceptación.
- `make boot4-readiness` (`scripts-agent-ai/boot4-readiness.sh`, en `make check` y en la CI): falla si
  vuelve a entrar un patrón ya retirado en 4.x y con sustituto en 3.5 (`@MockBean`, `javax.annotation`,
  DSL de seguridad sin lambdas, `AntPathRequestMatcher`, beans `HttpMessageConverter`, `HttpHeaders` como
  `MultiValueMap`, `spring.jackson.*`, `@SpringBootTest` con MockMvc sin `@AutoConfigureMockMvc`, `@Mock`
  sin `MockitoExtension`, `spring-security-test`); `--inventory` lista los ficheros del resto.

### Cambiado

- `spring-security-test` sale del pom: ningún test lo usaba (la cadena de seguridad entra por los filtros
  reales de MockMvc) y Boot 4 lo sustituye por `spring-boot-starter-security-test`.
- `docs/BACKLOG.md` (B-38 fase 0), `ROADMAP.md`, `security/AUDITORIA-2026-10.md`, `TECHNICAL-AUDIT.md`,
  `CONTRIBUTING.md`/`README.md` (tabla de puertas).

### Seguridad y límites

- Sin cambio funcional ni de dependencias de ejecución. La línea 3.5 sigue sin parches OSS; S-01 y
  `deps-check-maven` siguen siendo la vigilancia hasta la fase 1.

### Verificación

- `api-test` **516/516** con el JAR de `spring-security-test` fuera del classpath (misma suite que con él);
  `boot4-readiness` 0 bloqueantes, y falla al quitar `@AutoConfigureMockMvc` de `BaseIntegrationTest` o
  `MockitoExtension` de `AvatarStorageServiceTest` (probado y revertido). ShellCheck, `gates-check`,
  `version-check` en verde.

## [2.115.0] — 2026-10-14

### Añadido

- **El idioma vive en la cuenta** (BACKLOG B-43 cerrado, ADR 0028). `user_settings.lang` (migración
  V52, H2 y PostgreSQL; nulo = sin elección) se guarda cuando la persona toca el selector del pie o
  de Ajustes con sesión iniciada (`PUT /api/members/me/settings {"lang":"en"}`), vuelve con la sesión
  (`SelfDto.lang` en `login`, `register` y `GET /api/auth/me`) y la SPA lo aplica al entrar y en cada
  verificación: la cuenta gana al navegador; sin elección guardada todo sigue como antes.
- **Correos en el idioma del miembro**: la confirmación del resumen semanal y el resumen mismo (ADR
  0024) se escriben con `SettingsService.localeOf(user)` y el diccionario del servidor (`i18n/en.json`,
  +22 claves). Las líneas del resumen guardan plantilla y argumentos (`Entry(…, MessageKey note,
  noteArgs)`), así un mismo resumen se lee en cualquier idioma.
- SPA: `core/i18n/language-preference.service.ts` (`choose(lang)`: cambia la pantalla y, con sesión,
  guarda en la cuenta; si el guardado falla la pantalla conserva el idioma nuevo), `isLang()` en
  `I18nService`, `AuthStore.setLang()`.

### Cambiado

- `UserSettingsDto`, `UpdateUserSettingsRequest` y `SelfDto` llevan `lang`; `UpdateUserSettingsRequest`
  lo valida con `@Pattern("es|en")` («idioma no disponible»). `EmailDigestComposer.subject(user)`
  recibe al destinatario. El texto de Ajustes ya no dice que el idioma «se recuerda en este navegador,
  no en tu cuenta».
- `docs/SCHEMA.md` regenerado (52 migraciones, 682 columnas); `docs/API.md`, `ARCHITECTURE.md`,
  `BACKLOG.md` (B-43 cerrado, B-45 nuevo), `ROADMAP.md`.

### Seguridad y límites

- Solo se aceptan los idiomas que el foro habla; `lang` no entra en la tarjeta pública de miembro ni en
  la pista de auditoría (es una preferencia, no identidad), sí en la exportación de datos y se borra
  con la cuenta. Nunca se guarda en silencio a partir de `Accept-Language`: solo cuando la persona elige.
- Notificaciones guardadas, registros de moderación y *feeds* RSS/ICS siguen en español a propósito
  (B-45).

### Verificación

- `SettingsFlowTest.accountLanguageIsOptionalTravelsWithTheSessionAndOnlyAcceptsSpokenOnes` (nulo por
  defecto, `PUT` → `/auth/me` y `login`, `fr`/`en-US` → 400, actualización parcial no lo toca, tarjeta
  pública sin él) y `EmailDigestFlowTest.mailsFollowTheLanguageSavedInTheAccount` (confirmación y resumen
  en inglés, sin restos en español); **api-test 516/516** (H2), Checkstyle en verde. SPA:
  `auth-store.spec` (+1: entrada, verificación con nulo/desconocido/`es`, `setLang`),
  `language-preference.service.spec` (3) → **web-test 723/723**, lint, typecheck y build AOT
  (687 kB iniciales). `make i18n-check` 0 hallazgos (SPA 1917 claves; servidor 322 claves, 11 pasos de
  variable). `schema-check`, `schema-parity`, `api-surface`, `guard-test`, `a11y-check` en verde.

## [2.114.0] — 2026-10-14

### Añadido

- **Textos del servidor en el idioma del cliente** (BACKLOG B-43, ADR 0027). La API responde en el
  idioma de `Accept-Language` —`es` por defecto, `en` con diccionario, cualquier otro en español— en
  toda la cadena: el `detail` de las excepciones de dominio («Thread not found: 42», «You already
  follow ana.»), los errores de enlace de Spring («Missing required parameter 'username'.»), los
  mensajes de validación de los cuerpos (`errors[]`, uno a uno), las credenciales incorrectas y las
  respuestas de los filtros que contestan antes de MVC («Not authenticated.», «This forum is private:
  sign in to enter.»). Mismo contrato que la interfaz: el texto español es la clave y
  `apps/api-java/src/main/resources/i18n/en.json` (300 entradas) da la traducción; lo que no tiene
  entrada sale en español, nunca como clave.
- `ApiException(status, template, args...)`: las excepciones llevan la **plantilla y los argumentos por
  separado** (`getTemplate()`/`getArgs()`), con marcadores posicionales `{0}`; `getMessage()` sigue
  siendo el español relleno. `NotFoundException.of(template, args)` para los 404 con dato; `MessageKey`
  marca un sustantivo traducible («Usuario» → «User») frente a un dato libre que se respeta tal cual.
- `common/i18n/ServerMessages` (diccionario, `translate`, `localeOf(request)` para los filtros),
  `Interpolation` (relleno propio: los datos llegan intactos, sin las trampas de `MessageFormat`) e
  `I18nConfig` (`AcceptHeaderLocaleResolver`, soportados `es`/`en`).
- La SPA envía `Accept-Language` con el idioma elegido en el pie (`core/language.interceptor.ts`, solo a
  URLs relativas), así el error del servidor llega en el idioma de la pantalla que lo muestra.
- `tools/i18n-map` 1.2.0: `server-check`, `server-report` y `server-keys` leen las fuentes Java (llamadas
  que emiten texto, `message = "…"` de anotaciones, constantes plegadas entre ficheros, condicionales) y
  las cruzan con el diccionario de la API. `make i18n-check` ejecuta las dos mitades.

### Cambiado

- Veintidós mensajes que concatenaban el dato en el texto («Ya sigues a » + usuario, «La encuesta
  necesita entre » + MIN + « y » + MAX…) pasan a plantillas con `{n}`: la clave es estable y el dato se
  rellena después de traducir. `PasswordPolicy.require(...)` lanza sus textos donde los declara;
  `EditHistoryService` pasa la acción como `MessageKey`.
- `RestExceptionHandler`, `SecurityRejectionHandler` y `PrivateModeFilter` reciben `ServerMessages`.

### Seguridad y límites

- Sin cabecera `Accept-Language` la respuesta es española aunque la JVM del anfitrión prefiera otro
  idioma: los filtros leen la cabecera y no `request.getLocale()`. No se guarda nada ni se pone *cookie*.
- Un literal concatenado con una variable en un mensaje del servidor es ahora un fallo de la puerta
  (`server-check`); las variables sin literal se listan en `server-report` para revisión.
- Correos, notificaciones guardadas, registros de moderación y *feeds* siguen en español a propósito:
  necesitan `lang` en la cuenta (siguiente paso).

### Verificación

- `ServerMessagesTest` (diccionario, `en-US`, idioma sin diccionario, `MessageKey` frente a dato,
  relleno sin interpretar, plantilla y argumentos de la excepción, `LocaleContextHolder`, `localeOf` sin
  cabecera y con preferencias), `ServerLanguageFlowTest` (dominio, enlace, validación, filtro de
  seguridad, credenciales; sin cabecera español), `UnexpectedErrorHandlingTest` y `PrivateModeFilterTest`
  adaptados; **api-test 514/514** (H2). `language.interceptor.spec` (3) → web-test 719/719, lint,
  typecheck y build AOT (686 kB iniciales) en verde. `tools-test` +10 pruebas del escáner Java;
  `make i18n-check` 0 hallazgos (SPA 1917 claves, servidor 300 claves, 9 pasos de variable listados).
  Checkstyle en verde.

## [2.113.0] — 2026-10-12

### Añadido

- **Internacionalización, fase 2c: las consolas del equipo** (BACKLOG B-44, ADR 0026). Se traducen la
  **consola de administración** (miembros, sanciones y permisos, estructura del foro, etiquetas
  gestionadas, automoderación, léxico de apoyo, acceso y seguridad con invitaciones y registro,
  configuración, auditoría de registros, envío del resumen y reindexado), el **centro de moderación**
  (resumen, denuncias, cuarentena, señales de apoyo, sanciones con alta y ficha, apelaciones,
  aislamientos y registro) y la **puerta de sanción** que ve un miembro suspendido. Con ello la
  interfaz queda **completa: 62 de 62 plantillas y 1917 claves** (+627). Los catálogos compartidos
  (`moderation-actions`, `admin-audit`, `sanction-duration`, resultados de las señales) van con `tk()`
  y el filtro de eventos se ordena por su etiqueta traducida.
- **El navegador elige el idioma la primera vez.** Sin elección guardada manda el primer idioma de
  `navigator.languages` que el foro hable (`en-US` → inglés); el español sigue siendo el repliegue y el
  selector del pie o de Ajustes manda sobre ambos. Era el paso previsto en el ADR al completar la
  cobertura.
- **Contexto en la clave para homónimos**: `'Registro||bitácora'` («Log») frente a `'Registro'`
  («Sign up»). El diccionario indexa la clave completa y en español se muestra solo lo que precede a
  `||` (`sourceText`), de modo que la traducción nunca obliga a cambiar el texto fuente.

### Cambiado

- Frases de las consolas con hueco en lugar de concatenación («Ficha de {name}», «Sancionado hasta
  {when}», «{open} abiertas de {total}», «Posible cuenta relacionada · {n} accesos compartidos»,
  «{n} hilos · {n} mensajes · {n} ms»), y las fechas largas de la ficha de sanción y de la puerta usan
  `i18n.locale()`.
- Los motivos que viajan al servidor como dato («Sin motivo indicado», «Levantada desde el panel de
  sanciones») se dejan a propósito en español: son contenido del registro, no interfaz.

### Verificación

- `make i18n-check` 0 hallazgos (1917 claves, 62/62 plantillas); specs nuevos: servicio (contexto `||`
  y `browserLang` con listas de preferencia), centro de moderación en inglés (pestañas, registro vacío,
  etiqueta de acción, sin colisión con «Sign up»), consola (estado del código de invitación y filtro de
  eventos ordenado en inglés) y puerta de sanción («Account suspended», «under review»).
  `setup-jest.ts` fija el navegador de pruebas en español para que cada spec active el inglés a
  propósito. `web-test` 716/716, `web-lint`, typecheck, build AOT y `tools-test` en verde.
- El *bundle* inicial queda en 686 kB sin comprimir (182 kB transferidos) con el diccionario dentro;
  un tercer idioma deberá cargarse bajo demanda (anotado en ADR 0026).

## [2.112.0] — 2026-10-11

### Añadido

- **Internacionalización, fase 2b: la comunidad** (BACKLOG B-44, ADR 0026). En inglés ya se leen y usan
  el **perfil** completo (cabecera, presencia, seguidores y seguidos, trofeos, actividad, hilos y mensajes,
  información, edición del perfil, herramientas de moderación con silencios, avisos, aislamientos,
  suspensión y rol), el **muro** y sus comentarios, las **notas del equipo**, el **directorio de
  miembros**, **quién está conectado**, las **etiquetas** (nube e hilos por etiqueta, vigilar etiqueta),
  los **mensajes privados** (bandeja, conversación y nueva conversación), el **calendario de eventos**,
  los **recursos** de cada foro, la **clasificación**, los **trofeos y títulos**, el diálogo de aviso y la
  página de los enlaces del correo (confirmación y baja del resumen). 1290 claves (+409) y 50 de 62
  plantillas con texto completas.
- Los *helpers* de formato del perfil (`profile-format.ts`: fecha corta, «Hoy a las 20:15», «A X y a 2
  persona(s) más les gusta esto.») reciben el traductor del componente (`Translate` + `untranslated`
  exportados por `core/i18n`) y los meses se declaran con `tk`; las fechas largas de eventos,
  clasificación y cumpleaños usan `i18n.locale()`. Los catálogos (orden del directorio, duraciones de
  silencio, métricas de trofeos) van con `tk()` y se traducen al pintarse.

### Cambiado

- Recuentos y frases con hueco en lugar de concatenaciones («{n} personas forman la comunidad.»,
  «Te faltan {n} puntos para {title}», «Hay {n} miembros en línea;», «puesto {position} de {total}»).
- El diálogo de aviso traduce su introducción al pintarla, como el de denuncia.

### Corregido

- `likeSummary` encadenaba mal la cola («…les gusta esto. y a 2 persona(s) más.»); ahora: «A ana, bea y
  carla y a 2 persona(s) más les gusta esto.». Errata «Cuéntalgo» en el editor del perfil.

### Verificación

- `make i18n-check` 0 hallazgos (1290 claves, 50/62 plantillas); specs web +3 en inglés (directorio de
  miembros: subtítulo con recuento, pestañas y unidad; bandeja de mensajes: subtítulo, fila vacía y
  «You:»; `profile-format` con traductor: «8 Jun 2020», «Today at», «ana, bea and carla and 2 more like
  this.»); `web-test` 711/711, `web-lint`, typecheck y build AOT en verde (el spec del servicio usaba
  «{a} y {b}» como ejemplo de clave inexistente y ahora es una clave real: se cambió el ejemplo).
- El *bundle* inicial crece 48 kB sin comprimir (13 kB transferidos) por el diccionario; si al completar
  B-44 pasa de ~700 kB, se cargará el `en.json` bajo demanda.

## [2.111.0] — 2026-10-11

### Añadido

- **Internacionalización, fase 2a: leer y participar** (BACKLOG B-44, ADR 0026). En inglés ya se puede
  recorrer un **foro** (listado, orden, filtro por prefijo, estados vacíos), leer y escribir en un
  **hilo** (cabecera, mensajes, presencia, ediciones e historial, reacciones y agradecimientos, cita
  múltiple, menú de acciones, denuncia, cuarentena y revisión, mapa del hilo, encuesta, quién
  reaccionó, herramientas y decoración del equipo, compositor de respuesta), abrir un **hilo nuevo**
  (plantillas guiadas, etiquetas, encuesta, hilos similares) y seguir la actividad propia
  (**notificaciones** agrupadas por día en el idioma elegido, **novedades**, **guardados**, **vigilados**).
  También las piezas compartidas que esas pantallas usan: editor de mensajes, tarjeta de apoyo, pausa
  de lectura, migas, tarjeta flotante de miembro, punto de presencia, iconos de hilo y avisos.
  881 claves (+339) y 34 de 62 plantillas con texto completas.
- Los **toasts y diálogos de confirmación** de esas pantallas (publicar, editar, eliminar, fijar,
  cerrar, mover, restaurar, denunciar, marcar spam, votar, cerrar encuesta, vigilar…) pasan por
  `this.i18n.t(...)`; los catálogos estáticos (orden del foro, motivos de denuncia, plantillas
  guiadas con su texto de arranque) se declaran con `tk('…')` y se traducen al pintarse.
- Claves con marcador para los recuentos («{n} votos», «Editado ({n})», «Tienes {n} sin leer.»,
  «Y {n} más.») en lugar de concatenar número y palabra, para que cada idioma ordene la frase.

### Cambiado

- `tools/i18n-map` 1.1.0: `wrap` ya no confunde un `>` dentro de un atributo (`[class.on]="a > 0"`)
  con el cierre de la etiqueta, salta `@let x = …;` y las entidades (`&ngsp;`), y en un componente
  propio (`<app-…>`) enlaza el atributo como *input* (`[title]="'…' | t"`) y no como `[attr.title]`,
  que nunca llegaría al componente. `check`/`keys` resuelven los escapes de TypeScript en las claves
  (`\n` de las plantillas guiadas), no dejan que una clave ya traducida «abra» un literal falso y
  leen la plantilla en línea entera aunque contenga un acento grave escapado. `report` marca
  `sin texto` las plantillas sin prosa (avatar, icono, salidas de diálogo) y las saca del denominador.
- El diálogo de denuncia traduce su título y su introducción al pintarlos, de modo que el padre puede
  pasar la clave española o el texto ya traducido.

### Verificación

- `make i18n-check` 0 hallazgos (881 claves, 34/62 plantillas); `tools/i18n-map/tests` 19 (+6:
  `>` en atributos, `@let` y entidades, literal tras clave traducida, acento grave escapado,
  escapes de TypeScript, *inputs* de componente, `sin texto` en `report`); specs web +3 en inglés
  (notificaciones: días «Today/Yesterday/2 March 2025» y «You have 2 unread»; diálogo de denuncia:
  catálogo `tk` y título del padre; encuesta: «Poll closed» y «8 votes»); las 20 suites de las
  pantallas tocadas (154 pruebas), typecheck y build AOT en verde.

## [2.110.0] — 2026-10-11

### Añadido

- **Internacionalización de la interfaz, fase 1** (ADR 0026, BACKLOG B-42, ROADMAP «español
  primero, inglés después»). `I18nService` (`core/i18n`) con el **texto español como clave**:
  `{{ 'Iniciar sesión' | t }}` devuelve «Sign in» con el inglés activado y el texto tal cual en
  español; interpolación `{nombre}`, `locale()` para `Intl`, elección recordada en el navegador
  (`serenity.lang`) y reflejada en `<html lang>`. El diccionario `src/assets/i18n/en.json` viaja
  dentro del *bundle*: sin petición ni parpadeo de claves, y lo que aún no está traducido degrada a
  español, nunca a una clave técnica.
- Traducidos al inglés el **cascarón** (cabecera, buscador rápido, campana, menú de cuenta, aviso PWA,
  navegación, pie), **entrada** (login y registro), **portada**, **búsqueda**, **ajustes** (todas las
  pestañas, baja de cuenta y resumen por correo), **ayuda** (normas y el catálogo completo de países y
  líneas), **404**, la **línea de crisis**, la **paginación** y los **tiempos relativos** («hace 5 min»
  → «5 min ago»): 542 claves, 12 de 69 plantillas completas.
- Selector de idioma («Español · English») en el **pie de página** —visible sin sesión— y en
  **Ajustes › Apariencia**; icono `globe` en el catálogo.
- `tools/i18n-map` (Python, librería estándar): `check` cruza las claves `'texto' | t`, `t('…')` y
  `tk('…')` con los diccionarios y falla ante claves sin traducir, entradas huérfanas, `{marcadores}`
  que no coinciden o **pantallas a medias** (una plantilla que usa `t` y deja texto fuera del pipe);
  `report` mide la cobertura por plantilla, `keys` lista lo que falta como JSON y `wrap` envuelve una
  plantilla nueva (nodos de texto y `aria-label`/`placeholder`/`title`/`alt`). Objetivos
  `make i18n-check` (en `make check` y en la CI) y `make i18n-report`; 13 pruebas en `tools-test`.

### Cambiado

- `RelativeTimePipe` (`timeAgo`) y el pipe `t` son impuros: el cambio de idioma repinta las marcas de
  tiempo y los textos ya en pantalla sin recargar; singular y plural son claves distintas.
- Las etiquetas de navegación, las opciones de ajustes (pestañas, portadas, políticas de contacto,
  avisos), los filtros de búsqueda, los estados de ánimo y el catálogo de países (`help-countries.ts`)
  se declaran con `tk('…')` y la plantilla los traduce con `| t`; los toasts y diálogos de esas pantallas
  pasan por `this.i18n.t(...)`. Las fechas largas de la pausa, la baja y el resumen usan `i18n.locale()`.
- `tsconfig.json` activa `resolveJsonModule` (importación estática del diccionario).

### Seguridad y límites

- El idioma es un detalle de comodidad del navegador, no un dato de la cuenta: no viaja a la API ni se
  registra. El español sigue siendo el idioma por defecto y no se detecta el del navegador hasta que la
  cobertura sea completa (una interfaz a medias no se impone a nadie).
- Los textos del servidor (`ProblemDetail`, correos, RSS/ICS) siguen en español (B-43); la SPA antepone
  su propio texto traducido a la mayoría de errores.

### Verificación

- `i18n.service.spec` (4: arranque en español, traducción con degradación, marcadores, persistencia y
  códigos desconocidos), `t.pipe.spec` (cambio en caliente bajo OnPush), `relative-time.pipe.spec`
  (+1 en inglés), `app.component.spec` (+1: el selector del pie traduce cabecera y pie, persiste y marca
  `<html lang>`); `tools/i18n-map/tests` (13: extracción, heurística con bloques de control anidados,
  componentes con plantilla en línea, `wrap`, `check`/`keys`/`report`); `make i18n-check` 0 hallazgos;
  typecheck, lint, build AOT y suite web completa en verde.

## [2.109.0] — 2026-10-10

### Añadido

- **Índice de búsqueda propio** (ADR 0025, BACKLOG B-41, ROADMAP F1 cerrado). Hilos y mensajes se buscan
  en dos tablas invertidas (`search_thread_terms`, `search_post_terms`) sin ninguna dependencia nueva:
  **todas** las palabras deben aparecer, sin distinguir mayúsculas, acentos ni plural («emoción» encuentra
  «Emociones»; «respiracion», «Respiración»), la última palabra vale como prefijo desde tres letras (la
  búsqueda escrita a medias ya responde) y los resultados salen por **relevancia** (peso de título,
  etiqueta y foro sobre el cuerpo; a igualdad, actividad reciente). El hilo indexa título, nombre del
  foro, etiquetas y sinónimos; el mensaje, su texto.
- Paquete `search`: `SearchAnalyzer` (NFD, minúsculas, palabras vacías del castellano, raíz ligera de
  plural, `VERSION`), `SearchIndexWriter` + `SearchSql` (`MERGE … KEY` en H2, `ON CONFLICT` en PostgreSQL),
  `SearchIndexListener` (oyente de Hibernate que anota lo que toca cada transacción —solo si cambió una
  propiedad indexada— y lo reescribe en la misma conexión **antes del commit**: un *rollback* se lleva el
  índice con lo demás; ningún servicio tiene que acordarse), `SearchIndexQuery` (página y total en una
  sentencia con `COUNT(*) OVER ()`; visibilidad —borrado, cuarentena, revisión— y filtros resueltos
  uniendo con las tablas de origen, nunca copiados al índice) y `SearchIndexRebuilder` (lotes de 200 en
  transacciones cortas; corre al arrancar si el índice falta o lo construyó otra versión del analizador).
- `POST /api/admin/search/reindex` (ADMIN; `409` si ya hay una en marcha) con el informe
  `{threads, posts, analyzerVersion, durationMillis, rebuiltAt}`, código de auditoría `search_reindexed`
  y botón «Reconstruir el índice» en Administración › Configuración.
- Migración **V51** (`search_thread_terms`, `search_post_terms`, `search_index_state`; `ON DELETE CASCADE`
  desde su documento, sin `_aud`: el índice se reconstruye, no se audita), espejo PostgreSQL y
  `docs/SCHEMA.md` regenerado (55 tablas).

### Cambiado

- `order=relevance` es el nuevo valor por defecto de `/api/search` y la primera opción del selector de la
  SPA («Relevancia»); `newest`, `oldest` y `replies` siguen igual. Los filtros `category`, `since` e `in`
  y la búsqueda por autor viajan dentro de las mismas dos lecturas del índice.
- `SearchService` reescrito sobre el índice; fuera `SearchSpecifications` y las seis consultas `LIKE`
  de los repositorios (`searchByTitle*`, `searchByCategoryName`, `searchByContent*`,
  `searchThreadsByTagPattern`). Los miembros siguen buscándose por fragmento de nombre.
- Una consulta hecha solo de palabras vacías («para la») devuelve vacío en vez de todo; la subcadena
  dentro de palabra («mandar» → «mandarina») ya no coincide salvo como prefijo del último término.
- `tools/schema-map` 1.1.0: `check` deja fuera de la regla «toda tabla lleva `created_at`» las tablas
  derivadas `search_*` (se reconstruyen desde su fuente, no son dato propio), igual que ya hacía con
  `revinfo`; prueba y README del tool actualizados.

### Corregido

- `QueryBudgetTest` medía una búsqueda **sin resultados**: el `%20` de la plantilla de MockMvc se
  codificaba dos veces y la clave llegaba como `presupuesto%20buscable`. Ahora la clave va como parámetro,
  la prueba exige las seis coincidencias y el presupuesto queda en lo medido (11 sentencias sin sesión, 15
  con sesión y con filtros), constante con 3 y con 9 coincidencias.

### Seguridad y límites

- El índice no guarda ningún estado de visibilidad: lo borrado, lo que espera revisión y lo que está en
  cuarentena desaparecen de la búsqueda en el mismo commit que los oculta, sin que el índice intervenga.
  Las filas de un hilo o mensaje borrados físicamente caen con él (`ON DELETE CASCADE`).
- Los términos son letras y dígitos: ningún `%` ni `_` del usuario llega a un `LIKE`; los parámetros van
  siempre ligados, nunca concatenados.
- El renombrado de una etiqueta o un sinónimo reindexa en la misma transacción todos los hilos que la
  llevan (correcto y acotado para los tamaños de hoy; anotado en el ADR como primer sitio a mover a lotes).
  La primera reconstrucción tras la migración es síncrona al arrancar (milisegundos en el sembrado;
  segundos en una instalación grande, con la API ya respondiendo).

### Verificación

- `SearchAnalyzerTest` (4), `SearchIndexFlowTest` (5: acentos, plural y palabras vacías; todas las palabras,
  prefijo, relevancia y `quick`; edición, renombrado, traslado y borrados; etiqueta, sinónimo y foro;
  reconstrucción ADMIN/403 con estado y auditoría), `PostgresWriteSmokeTest` (+4 pasos: índice,
  reconstrucción y búsqueda sobre PostgreSQL), `search-reindex.component.spec` (2), paridad de etiquetas
  de auditoría; suite H2 completa; typecheck, lint y build de producción; `api-surface`, `schema-check`,
  `schema-parity`, checkstyle.

## [2.108.0] — 2026-10-10

### Añadido

- **Resumen semanal por correo** (ADR 0024, BACKLOG B-40, ROADMAP F4 cerrado). Opt-in con doble
  consentimiento: desde Ajustes › Notificaciones se pide (`POST /digest`, `202`), el foro envía un
  enlace a la dirección de la cuenta y solo ese enlace lo activa (`POST /digest/confirm`, sin sesión,
  caduca a las 48 h). Un correo los lunes a las 9:00 en **texto plano** con titulares y enlaces de los
  hilos vigilados con respuestas nuevas, los hilos nuevos en las etiquetas vigiladas y lo más comentado
  de la semana, más el número de avisos sin leer; **nunca** mensajes privados, señales de apoyo ni
  extractos, y si no hay novedades no se envía nada. Cada resumen lleva una **baja de un clic** que
  funciona sin sesión (`POST /digest/unsubscribe`, idempotente) y las cabeceras `List-Unsubscribe` /
  `List-Unsubscribe-Post`; `DELETE /digest` desde Ajustes; `GET /digest` cuenta el estado
  (`off`/`pending`/`active`, correo enmascarado, último envío) y `available: false` cuando la instalación
  no tiene relé, en cuyo caso la SPA ni muestra la opción.
- Paquete `mail`: puerto `OutboundMail` con tres adaptadores (`SmtpOutboundMail` sobre Jakarta Mail,
  STARTTLS exigido y tiempos de espera cortos; `DisabledOutboundMail` sin `serenity.mail.host`;
  `MailRecorder` en las pruebas), `MailTokenService` (HMAC-SHA256 de `propósito|usuario|caducidad`
  con una clave derivada del secreto JWT: sin tabla de tokens, un enlace de confirmación no sirve
  para la baja ni al revés), `EmailDigestComposer`, `EmailDigestScheduler` (solo con
  `serenity.mail.digest.enabled`, `max-per-run`, hueco de seis días, cada destinatario en su propio
  `try`, `last_sent_at` solo al entregar) y `POST /admin/digest/run` (ADMIN) con su botón «Enviar el
  resumen ahora» en Administración › Configuración para probar el relé.
- Migración **V50** `email_digest_subscriptions` (+ `_aud`), espejo PostgreSQL y `docs/SCHEMA.md`
  regenerado (52 tablas). Páginas `/correo/confirmar?token=` y `/correo/baja?token=` en la SPA.
  Códigos de auditoría `digest_requested`, `digest_confirmed`, `digest_unsubscribed` con etiqueta en la
  consola. Variables `SERENITY_MAIL_HOST/PORT/USERNAME/PASSWORD/STARTTLS/FROM` y
  `SERENITY_MAIL_DIGEST_ENABLED/CRON/MAX_PER_RUN` en `compose.yml`, `.env.example` y el README de despliegue.

### Cambiado

- `spring-boot-starter-mail` entra en el pom (excepción a R27 justificada en el ADR 0024; la versión la
  gobierna el BOM de Boot). Sin `host` no se abre ninguna conexión y la aplicación se comporta como antes.
- La baja de cuenta (ADR 0018) borra también la suscripción al resumen y su historial Envers
  (`PersonalDataEraser`, «resumen por correo» en el resumen de auditoría).
- `PublicRoutes.PUBLIC_ANY` suma `/api/digest/confirm` y `/api/digest/unsubscribe`: las dos rutas de los
  enlaces del correo, protegidas por su propio token firmado.

### Seguridad y límites

- Doble consentimiento: una dirección mal escrita o ajena no recibe nunca un resumen, como mucho un correo
  de confirmación que pide no hacer nada. Petición limitada a 3 por hora y cuenta (`429`); `409` sin relé;
  `503` si el relé rechaza la confirmación (no queda nada pendiente). Tokens de 48 h (confirmar) y
  180 días (baja); `400` ante token caducado, cruzado o malformado, sin distinguir el motivo.
- Solo contenido público y solo títulos: lo que llega a un buzón es lo que vería cualquiera sin sesión.
  Sin HTML, sin imágenes, sin identificadores de seguimiento.

### Verificación

- `EmailDigestFlowTest` (4), `MailTokenServiceTest` (3), `SmtpOutboundMailTest` (2: adaptador real contra un
  relé inexistente → `MailDeliveryException`; valores por defecto y elección del adaptador),
  `PostgresWriteSmokeTest` (+8 pasos: el circuito completo sobre PostgreSQL), `email-digest.component.spec` (5),
  `email-link.component.spec` (4), `digest-run.component.spec` (2), paridad de etiquetas de auditoría;
  suite H2 completa; typecheck, lint y build de producción; `api-surface`, `schema-check`,
  `schema-parity`, `deploy-env-check`, checkstyle.
- **Límite declarado:** el relé SMTP real solo se prueba en un despliegue; aquí el adaptador se compila
  contra Jakarta Mail y el circuito completo se verifica con el grabador. El paquete offline trae
  Jakarta Mail cuando el propietario lance `deps-cache.yml` (se han usado `spring-context-support`
  6.2.9 y Angus Mail 2.0.3 copiados a mano).

## [2.107.0] — 2026-10-10

### Añadido

- **Cobertura del backend con JaCoCo** (ADR 0023, BACKLOG B-39, ROADMAP F0 cerrado). `jacoco-maven-plugin`
  0.8.15 en el pom: `mvn test` deja el informe (XML, CSV, HTML en `target/site/jacoco`) y aplica un
  suelo a nivel de bundle —líneas ≥ 85 %, ramas ≥ 65 % (`jacoco.min-lines`, `jacoco.min-branches`)—
  unos puntos por debajo de lo medido hoy: **líneas 90,8 %, instrucciones 90,3 %, métodos 89,6 %,
  ramas 74,6 %** sobre 481 pruebas. Es un suelo, no un objetivo: no se exige por clase ni por paquete.
- **La misma medida sin Maven**: `scripts-agent-ai/api-coverage.sh` (`make api-coverage`) corre la
  suite con el agente de JaCoCo del paquete offline, genera el informe en la misma ruta que Maven y
  aplica el mismo suelo leído del pom con `.github/scripts/cobertura.py --jacoco` (que gana el lector
  del XML de JaCoCo y los suelos `--minimo-lineas`/`--minimo-ramas`; 6 pruebas nuevas).
  `deps-cache.yml` añade el agente y la CLI (0.8.15) a `tools/`.
- CI: el job `Tests Java` publica la cobertura en el resumen y el informe como artefacto
  `cobertura-api`, como la web con `cobertura-web`.

### Verificación

- Medición offline real (JaCoCo 0.8.11 sobre la suite completa): 481/481, suelo cumplido;
  `cobertura.py` 6/6; `make check` completa.
- **Límite declarado:** el plugin del pom se ejecuta en la CI (`mvn test`), no en este entorno sin
  Maven Central; el paquete offline trae los jars de JaCoCo cuando el propietario lance
  `deps-cache.yml` (aquí se han usado el agente y la CLI 0.8.11 copiados a mano en `tools/`).

## [2.106.0] — 2026-10-10

Auditoría de seguridad completa del proyecto antes de abrir las áreas nuevas de la hoja de ruta
(`docs/security/AUDITORIA-2026-10.md`, BACKLOG B-37, ADR 0022).

### Seguridad y límites

- **Backend al último parche de su línea: Spring Boot 3.5.4 → 3.5.16** (Spring Framework 6.2.19,
  Spring Security 6.5.11, Spring Data 2025.0.13, Hibernate 6.6.53, Logback 1.5.34) y tres propiedades
  adelantadas por aviso concreto, del mismo menor que el BOM: Tomcat 10.1.58, Jackson 2.21.7, pgjdbc
  42.7.14. El cruce de los jars con la GitHub Advisory Database pasa de 73 avisos (9 críticos: cabeceras
  de Spring Security, Tomcat, Jackson DoS sin autenticación…) a 2, los dos de Spring Framework 6.2 sin
  corrección en su línea y que **no aplican** (exigen renderizado de vistas; la API no tiene ninguna):
  aceptados en `.deps-audit.json` con el motivo y revisión el 2027-03-31. La salida de verdad es Spring
  Boot 4 (B-38, ronda propia).
- **Content-Security-Policy en la SPA** (`deploy/nginx/default.conf.template`): `default-src 'self'`,
  scripts solo propios, estilos propios y en línea (Angular), imágenes propias/`data:`/`blob:`,
  conexiones al mismo origen, sin marcos ni objetos; también en `index.html` y `sw.js`, más
  `Permissions-Policy`. Para que `script-src 'self'` sea posible, el build de producción deja de
  insertar el CSS crítico en línea (`inlineCritical: false` en `angular.json`): el inlining añadía un
  `<script>` sin hash. El tamaño inicial no cambia (551,6 kB / 144,2 kB transferidos).
- **Web Push solo hacia nombres públicos**: el endpoint de suscripción rechaza literales IPv4/IPv6,
  `localhost`, nombres sin punto y sufijos `.local`/`.internal`/`.arpa`. La API hacía un POST a lo
  que el miembro registrara (cuerpo cifrado, sin redirecciones): era un sondeo ciego de la red interna.

### Añadido

- **Puerta de avisos para Maven** (`tools/deps-audit check-maven`, ADR 0022): la lista de
  `mvn dependency:list` se cruza con la GitHub Advisory Database —la base que alimenta Dependabot— y
  se juzga con la misma política y las mismas fechas que `npm audit`; cada grupo aceptado declara su
  `ecosystem`. Nuevo job de la CI `Avisos Maven (GitHub Advisory DB)`, `make deps-check-maven`
  (dentro de `deps-check`), `dependencies.txt` en el paquete offline de `deps-cache.yml` para poder
  comprobarlo sin Maven. 12 pruebas nuevas (47 en total).

### Verificación

- `tools/deps-audit` 47/47; consulta real a la API de avisos con la lista actual (36 bloqueantes) y
  con la lista objetivo (0). `WebPushFlowTest` 4/4 con la prueba nueva de hosts internos. Build web sin
  avisos y `index.html` sin scripts en línea. `make check` completa.
- **Límite declarado:** este entorno no alcanza Maven Central, así que el pom con 3.5.16 no se ha
  compilado aquí (la suite local sigue sobre el paquete offline de 3.5.4, que `bootstrap-deps.sh`
  marca como desfasado). La compilación, Checkstyle, las 480 pruebas H2 y el smoke de PostgreSQL con
  las versiones nuevas los hace la CI (`ci.yml`), y el paquete offline se regenera con
  `deps-cache.yml`; ambos los lanza el propietario (`workflow_dispatch`).

## [2.105.0] — 2026-10-10

### Cambiado

- La SPA sube a **Angular 22.2** con **TypeScript 6.0** y `angular-eslint` 22.5 (ADR 0021, la
  ronda que faltaba de ADR 0017). Los diez usos de `?.` que la migración oficial habría envuelto
  en `$safeNavigationMigration(…)` se revisaron uno a uno —todos sus receptores admiten
  `undefined`— y quedan limpios, sin suprimir diagnósticos. `HttpClient` sigue en XHR a propósito
  (`withXhr()` con su motivo en `app.config.ts`); pasar a `fetch` y a zoneless son decisiones
  aparte, en el ROADMAP.

### Seguridad y límites

- `.deps-audit.json` pierde el aviso aceptado de `uuid` (desaparece con el CLI 22) y conserva solo
  el de `braces` (herramienta de compilación, no se despliega).

### Verificación

- `make web-typecheck` (TypeScript 6), Jest 685/685 en 103 suites, `ng lint`, build de producción
  sin avisos (inicial 551,6 kB brutos / 144,2 kB transferidos, en 9 ficheros frente a 28), a11y-check,
  deps-check, gates-check.

## [2.104.12] — 2026-10-10

### Añadido

- Métricas del build de la SPA: `.github/scripts/metricas_web.py` lee la tabla de `ng build` y
  publica el inicial bruto y transferido (recalculado fichero a fichero), los trozos perezosos y
  los mayores, y los segundos de build; una línea en el registro, `dist/metricas-web.json` para
  comparar ejecuciones y un bloque en el resumen del flujo de la CI (artefacto `metricas-web`).
  Sin umbral: los presupuestos siguen en `angular.json`.

### Cambiado

- `make tools-test` ejecuta también las pruebas de `.github/scripts/`.
- ROADMAP F0: métricas del build hechas; cobertura visible hecha en el frontend, la del backend
  queda pendiente de decidir si se añade JaCoCo.

### Verificación

- `make tools-test` (5 pruebas nuevas en `.github/scripts`), `make tools-lint`, `make lint-sh`,
  `make gates-check`, `make web-build` (534 kB iniciales, 15 trozos perezosos).

## [2.104.11] — 2026-10-10

### Añadido

- `PostgresWriteSmokeTest`: las escrituras de la API recorridas sobre PostgreSQL como tres
  historias —un miembro que usa la comunidad entera (47 pasos), el equipo que modera, incluido el
  camino de crisis término → señal → revisión (40 pasos), y la administración que da forma al foro
  (23 pasos)—. Cada paso debe responder 2xx; los fallos se anotan con el cuerpo de la respuesta en
  lugar de lanzarse, para que uno no tape a los siguientes. Hasta ahora las ~105 rutas de escritura
  solo se probaban en H2.

### Cambiado

- `scripts-agent-ai/api-test.sh` acepta varias clases en `API_TEST_SELECT` separadas por comas;
  `postgres-smoke.sh` y el trabajo `postgres` de la CI ejecutan los dos smoke de PostgreSQL.

### Verificación

- `make postgres-smoke`: 8/8 sobre PostgreSQL 16 (110 escrituras, ningún fallo; no apareció
  ningún defecto nuevo del motor), `make api-checkstyle`, `make lint-sh`.

## [2.104.10] — 2026-10-10

### Cambiado

- La pestaña «Registros» de la consola de administración es un componente propio,
  `admin-records`: la consola lo monta al entrar en la pestaña (igual de perezoso que antes) y él
  se carga solo, con su propio estado de fallo y reintento. `admin.component.ts` baja de 905 a
  737 líneas y `AdminSection` deja de conocer `records`.
- El aviso introductorio de esa pestaña toma el mismo tono apagado que el resto de paneles.

### Verificación

- Jest 685 (los tests de registros pasan al componente; el de fallos lo alcanza a través de la
  pestaña renderizada y comprueba que no carga nada hasta entrar), `tsc`, `ng lint`, build de
  producción (534 kB), `make audit --strict`.

## [2.104.9] — 2026-10-10

### Cambiado

- Los dos diálogos de sanción de la consola de moderación son componentes propios:
  `new-ban-dialog` (recibe el usuario inicial, valida, aplica la sanción y avisa con
  `created`/`cancelled`) y `ban-detail-dialog` (recibe la sanción y el reloj de la consola y
  avisa con `lift`/`closed`). La consola solo abre, cierra y recarga.
- La aritmética de la ventana de una sanción (`liveSeconds`, `remainingLabel`,
  `originalDuration`, `banProgress`) pasa a `sanction-duration.ts` como funciones puras con reloj
  explícito; la tabla y la ficha cuentan igual. `moderation.component.ts` baja de 980 a 861 líneas.

### Corregido

- Escribir en los campos de días, horas, minutos o segundos del diálogo «Nueva sanción» lanzaba
  un error (`Cannot read properties of undefined (reading 'valueAsNumber')`) y el valor no se
  guardaba: solo funcionaban los atajos. Los campos leen ahora el número que entrega `ngModel`
  (un campo vacío cuenta como 0).

### Verificación

- Jest 685 (+13: validación y envío del diálogo, regresión del campo numérico, ficha con cuenta
  atrás y sanción levantada, helpers de ventana), `tsc`, `ng lint`, build de producción (534 kB),
  `make audit --strict`.

## [2.104.8] — 2026-10-10

### Cambiado

- El muro público del perfil (composición, «me gusta», edición en línea, denuncia y comentarios
  con su pliegue de «ver anteriores») es un componente propio, `profile-wall`, que recibe el
  nombre del miembro, se carga solo y se recarga cuando ese nombre cambia (B-31). Las fechas en
  tono de foro (`shortDate`, `xenDate`) y la línea «a X le gusta esto» pasan a `profile-format.ts`,
  funciones puras compartidas por la página y el muro. `profile.component.ts` baja de 998 a 704
  líneas. Mismos textos y confirmaciones; el muro se pide ahora cuando llega la ficha del
  miembro (antes en paralelo), y un perfil inexistente ya no pide un muro que no existe.

### Verificación

- Jest 672 (+3: formato de fechas y «me gusta», recarga del muro al cambiar de miembro; las
  pruebas existentes del muro pasan por el componente hijo renderizado dentro del perfil).
  `tsc`, `ng lint`, lint de plantillas, build de producción (534 kB) y `audit --strict` en verde.

## [2.104.7] — 2026-10-10

### Cambiado

- La franja de moderación de la página del hilo (fijar, cerrar, gestionar, eliminar,
  restaurar) y su panel «Herramientas del hilo» (renombrar, mover) son un componente propio,
  `thread-staff-tools`, con su estado, su plantilla y sus estilos (B-30). El hilo solo lo
  renderiza para el equipo y recibe de él el hilo tal y como debe verse (`threadChanged`) o la
  orden de recargar la página (`reloadRequested`). `thread.component.ts` baja de 1000 a 884
  líneas; mismos textos, mismas confirmaciones, Escape sigue cerrando el panel. Único cambio
  visible: el panel se despliega justo debajo de la franja, no debajo de la encuesta.

### Verificación

- Jest 669 (+2: Escape cierra el panel desde el documento; una moderación rechazada por el
  servidor devuelve el hilo a su estado y avisa). Las pruebas del panel pasan por el componente
  hijo renderizado dentro del hilo, así que cubren también el cableado entre ambos. `tsc`,
  `ng lint`, lint de plantillas, build de producción (534 kB) y `audit --strict` en verde.

## [2.104.6] — 2026-10-10

### Añadido

- El smoke de PostgreSQL barre **todas las rutas GET de la API** (B-29): las lee de Spring en
  tiempo de ejecución (`RequestMappingHandlerMapping`, 93 hoy; una ruta nueva entra en el
  barrido por existir), rellena las variables de ruta con un miembro, un hilo y un mensaje
  recién creados y los parámetros obligatorios con valores de muestra, y las pide como admin
  y como miembro: ninguna puede terminar en 5xx. Los 403 y 404 son respuestas legítimas; un
  500 es una consulta que H2 acepta y PostgreSQL no (los dos fallos anteriores, B-26 y B-28,
  estaban en rutas que nadie había listado a mano). El barrido exige además ≥ 90 rutas y
  ≥ 100 respuestas 200 para no pasar en vacío.

### Verificación

- Smoke 5/5 sobre PostgreSQL 16.2 (32 s): 93 rutas, 139 respuestas 200, 35 × 403, 8 × 404,
  2 × 400, ningún 5xx. Checkstyle en verde; la suite H2 no cambia (480).

## [2.104.5] — 2026-10-10

### Corregido

- **El filtro del registro de moderación devolvía 500 en PostgreSQL** (B-28).
  `GET /api/moderation/log?action=…` (o `?moderator=…`) usaba `lower(:moderator)` sobre un
  parámetro que puede llegar nulo; PostgreSQL no sabe tiparlo (`function lower(bytea) does not
  exist`) y H2 sí, así que las pruebas existentes pasaban. Los dos parámetros opcionales van
  ahora con `cast(… as string)` —la técnica que ya usaba la auditoría de accesos— y el
  nombre se pasa en minúsculas desde el servicio. Sin cambio de contrato.

### Cambiado

- El smoke de PostgreSQL (`make postgres-smoke`) recorre también los filtros de la consola:
  `moderation/log?action`, `?moderator`, ambos, y `admin/audit?actor&action`. Fue añadirlos
  y aparecer el fallo.

### Verificación

- Smoke 4/4 sobre PostgreSQL 16.2 (1/4 antes de la corrección); suite H2 480/480;
  Checkstyle. Revisadas las demás consultas JPQL con parámetros opcionales:
  `AuditEntryRepository` ya castea, `SafetySignalRepository` usa consultas separadas y los
  `lower(:pattern)` de la búsqueda nunca reciben nulo (y el smoke los ejecuta).

## [2.104.4] — 2026-10-10

### Añadido

- `tools/doctor` revisa dos cosas que B-26 demostró que nadie miraba: el frente **Paquete
  offline** compara las dependencias directas del `pom.xml` con los JAR de
  `~/.m2/serenity/libs` (o `SERENITY_LIBS`) y falla nombrando los que faltan, con el remedio
  (regenerar `ci/deps-cache`); sin paquete solo informa. Y en **Migraciones Flyway** comprueba
  que `db/migration-postgres` —la carpeta que corre en producción— tiene exactamente los
  mismos ficheros que `db/migration`.
- `scripts-agent-ai/bootstrap-deps.sh` hace la misma comparación al restaurar el paquete o al
  encontrarlo ya restaurado: aviso con los artefactos que faltan, y con `TOOLS_STRICT=1` fallo.
  Antes solo comprobaba que la carpeta existiera, y un paquete anterior al driver de
  PostgreSQL pasaba la suite entera sobre H2 (B-27).

### Cambiado

- Los trabajos `offline` y `escritorio` de `ci.yml` llevan `TOOLS_STRICT=1`, y `puertas.py`
  exige la variable a todo trabajo que ejecute `bootstrap-deps.sh` (al añadir la regla señaló
  `escritorio`, que no la tenía).

### Verificación

- `tools/doctor` 27 pruebas (+4: lectura del pom sin los bloques de plugins, paquete ausente,
  paquete desfasado, espejo PostgreSQL). `bootstrap-deps.sh` probado retirando un JAR: aviso y
  salida 0; con `TOOLS_STRICT=1`, salida 1. `make check` completo en verde, con el smoke de
  PostgreSQL.
- Sigue pendiente de la propietaria regenerar `ci/deps-cache` (`deps-cache.yml`): hasta
  entonces `offline` y `escritorio` fallarán en la CI con ese mensaje. Es el estado real.

## [2.104.3] — 2026-10-10

### Corregido

- **Los despliegues sobre PostgreSQL no podían pasar de la migración V27** (B-26). El dialecto
  PostgreSQL de `V27__record_audit_trail.sql` renombraba una columna con la grafía de H2
  (`ALTER COLUMN … RENAME TO`), que PostgreSQL rechaza: toda instalación nueva sobre el motor
  de producción fallaba al arrancar desde que se publicó esa versión, y ningún estado lo contaba
  porque el único smoke contra PostgreSQL vivía en un flujo que solo se lanzaba a mano (y su
  aserción estaba desfasada: esperaba 45 migraciones con 49 en disco). Se corrige la sentencia
  (`RENAME COLUMN … TO`). PostgreSQL deshace una migración fallida sin dejar fila en
  `flyway_schema_history`, así que no hay checksum aplicado que preservar: actualizar y
  arrancar basta, sin `repair`.
- **La exportación de datos devolvía 500 en PostgreSQL** a quien nunca hubiera abierto Ajustes:
  `MemberExportService` corre en una transacción de solo lectura y pedía los ajustes con el
  método que los crea si no existen (un `INSERT`, que H2 tolera y PostgreSQL rechaza). Nuevo
  `SettingsService.snapshotOf`: devuelve los valores por defecto sin escribir.
- `docs/SCHEMA.md` tenía cuatro columnas mal (`invite_codes.created_by_name`/`created_by`,
  `audit_log.actor VARCHAR(120)`, `reports.post_id` nula): `tools/schema-map` ignoraba los
  renombrados y los cambios de tipo y de nulabilidad. Ahora los lee; el documento se regenera.
- Una aserción de `GovernmentDeletionFlowTest` leía un booleano como entero (H2 lo convierte,
  PostgreSQL no).

### Añadido

- `make postgres-smoke`, dentro de `make check`: arranca la aplicación entera contra PostgreSQL
  16 —las 49 migraciones del dialecto, `ddl-auto: validate`— y recorre por HTTP registro, hilo
  con respuesta, ánimo, búsqueda, ficha de miembro, notificaciones, exportación y las colas de
  la consola (`PostgresSmokeTest`, que ahora extiende `BaseIntegrationTest` y lee el número de
  migraciones esperado del classpath). Sin servidor levanta uno efímero con el PostgreSQL 16
  que `bootstrap-tools.sh` instala desde PyPI (`pgserver`, solo sus binarios: `initdb` en una
  carpeta temporal, puerto libre de localhost, destruido al salir); con `SERENITY_DB_URL` usa
  el que se le indique; sin ninguno avisa y se salta, salvo con `TOOLS_STRICT=1`.
- Estado de CI `PostgreSQL 16 (migraciones y recorrido real)` en `ci.yml`, colgado del
  resumen, con contenedor de servicio y Maven; `postgres-smoke.yml` (manual) se retira.
- `make schema-parity` rechaza grafías de H2 en la carpeta PostgreSQL (`ALTER COLUMN … RENAME
  TO`, `SET NULL`, `AUTO_INCREMENT`, `IDENTITY(…)`): habría señalado V27 en milisegundos.
- `scripts-agent-ai/api-test.sh` acepta `API_TEST_SELECT=<clase>`; `lib.sh` gana
  `require_bundle_jars` (explica que el paquete offline está desfasado respecto al pom en vez
  de dejar una traza de Spring).

### Seguridad y límites

- La exportación no cambia de contrato ni de límites; solo deja de escribir.

### Verificación

- Smoke 4/4 sobre PostgreSQL 16.2 en el sandbox (31 s), y 1/4 con el fallo de la exportación
  reintroducido a propósito. Suite completa de la API ejecutada además sobre PostgreSQL:
  472/482 (los 10 restantes son del arnés —contextos que fijan su propia URL H2 y datos
  compartidos entre contextos—, no del producto). Suite H2 481/481 por la vía offline; Jest
  667; `schema-map` 18 pruebas; `schema-parity` señala la V27 original y acepta la corregida;
  `gates-check`, `tsc`, build de producción, `audit --strict` y `version-check` en verde.
- **Pendiente de la propietaria**: regenerar la rama `ci/deps-cache` (`deps-cache.yml`,
  `workflow_dispatch`), que no incluye `postgresql` ni `flyway-database-postgresql`; hasta
  entonces `make postgres-smoke` lo dice y falla en local.

## [2.104.2] — 2026-10-10

### Corregido

- **Puertas de calidad huecas** (B-25). Una auditoría del cableado de la verificación encontró
  cuatro estados que podían salir en verde sin haber mirado lo que decían mirar:
  - `make audit` terminaba con «Auditoría sin hallazgos» mientras el auditor listaba cuatro
    ficheros por encima del techo de 1.000 líneas de `.guard` (los avisos no bloqueaban). Ahora
    pasa `--strict`: los techos son techos y un aviso rompe la puerta.
  - El trabajo `Aplicación de escritorio de la auditoría` no colgaba del `Resumen de la
    verificación`: podía fallar sin que el veredicto lo contara. Entra en `needs` y en la tabla
    del resumen, junto con el módulo Rust, que tampoco figuraba en ella.
  - `make guard-test` (las pruebas del propio auditor) corría en la CI pero no en `make check`.
  - `make tools-lint` y `make lint-sh` pasaban en verde sin Ruff ni ShellCheck instalados. En
    local siguen avisando y pasando (no todo el mundo tiene el entorno); la CI exporta
    `TOOLS_STRICT=1`, con el que una herramienta ausente es un fallo, igual que
    `AUDIT_RS_STRICT` en el módulo Rust.
- Los cuatro ficheros vuelven bajo el techo sin tocar comportamiento: `api.models.ts` (1.085
  líneas) cede los contratos de moderación/seguridad y de exportación a `moderation.models.ts`
  y `export.models.ts`, reexportados desde la misma ruta (ningún import cambia); `styles.scss`
  (1.113) saca el editor y el social del perfil a `_editor.scss` y `_profile-social.scss`,
  cargados con `meta.load-css` en su posición original (el CSS compilado es byte a byte el
  mismo); la consola de moderación delega duraciones y fechas de sanción en
  `sanction-duration.ts` y la página del hilo lee `?page=` y `#post-` con dos ayudas puras de
  `thread-page.ts`.

### Añadido

- `make gates-check` (`.github/scripts/puertas.py`, también en la CI): comprueba que todo
  trabajo de `ci.yml` cuelga del resumen, que todo `make` que ejecuta la CI es requisito de
  `make check`, que toda herramienta de `tools/` con `tests/` está en `make tools-test` y que
  los lints opcionales corren con `TOOLS_STRICT=1`. Sobre el árbol anterior señala los tres
  defectos corregidos; sobre el actual, ninguno.
- El build de producción entra en `make check` (`make web-build`, ~1 min): es el único paso
  que compila las plantillas con AOT y tipos estrictos, cosa que ni Jest ni `web-typecheck`
  hacen. Un solo script, `scripts-agent-ai/web-build.sh`, aplica la regla «sin avisos» en
  local y en la CI (antes vivía duplicada en el flujo).
- `scripts-agent-ai/api-test.sh` pasa `--fail-if-no-tests` a la consola de JUnit: un classpath
  mal montado que no descubra ninguna clase sale con código 2, no en verde con «0 tests».

### Verificación

- Jest 667/667 (100 suites; +5 `sanction-duration.spec`, +2 `thread-page.spec`); `tsc` y
  build de producción sin avisos; `make audit --strict` 0 hallazgos; `gates-check` OK; suite
  de la API 480/480 por la vía offline; `make version-check` OK. Las cifras del README
  (pruebas de la API, de Jest y del módulo Rust) se ponen al día.

## [2.104.1] — 2026-10-10

### Corregido

- **Accesibilidad por teclado en siete diálogos** (B-24): nueva sanción y detalle de sanción
  (moderación), seguidores/siguiendo y suspender (perfil), prefijo y etiquetas, denunciar y
  avisar. El fondo cierra con `dismiss($event)` solo cuando el clic cae fuera de la tarjeta y
  con Escape desde cualquier campo; desaparece el `(click)="$event.stopPropagation()"` de
  las tarjetas.
- Buscador global: el `combobox` declara `aria-controls` hacia la lista de sugerencias.
- Sin `autofocus` (login 2FA y buscador móvil): `appFocusOnShow`, el mismo mecanismo que
  usan los diálogos.
- Moderación › Nueva sanción: «Duración» es ahora un grupo etiquetado y los campos d/h/min/s
  llevan nombre accesible (Días, Horas, Minutos, Segundos).
- Hilo: el anclaje del menú «…» ya no es un `span` con clic; el cierre por clic en el
  documento ignora los clics dentro del anclaje.

### Cambiado

- `ng lint` (y con él `make web-lint` y la CI) **lee por fin las plantillas externas**:
  `lintFilePatterns` solo listaba `src/**/*.ts`, así que el set `templateAccessibility`
  declarado para `src/**/*.html` nunca se aplicaba a ellas. Los 13 hallazgos que destapó
  son los de arriba; CONTRIBUTING recoge el patrón de diálogo para no volver a romperlos.

- **El build de producción de la SPA estaba roto desde 2.103.0** y Jest no lo veía: dos
  literales de `SiteConfig` (configuración sin conexión de `app.component` y el formulario de
  administración) no llevaban el nuevo `minimumAge`. Corregido: la primera lo toma de
  `core/age-policy.ts`; la segunda envía `SiteConfigChanges` (`Omit<SiteConfig, 'minimumAge'>`),
  porque la edad mínima no se edita desde la consola (ADR 0019).

### Añadido

- `make web-typecheck` (`tsc -p tsconfig.app.json --noEmit`, tres segundos) dentro de
  `make check`, para que esa clase de error no vuelva a depender de lanzar el build entero.

### Verificación

- `report-dialog.component.spec` (+1), `thread-actions.spec` (+1); `ng lint` en verde sobre
  TypeScript y las 42 plantillas externas; `ng build --configuration production` en verde;
  Jest y el resto de `make check` sin cambios.

## [2.104.0] — 2026-10-10

### Añadido

- **«Mis datos», edición 2** (`serenity-member-export/2`, ADR 0013 segunda ronda, B-23). El
  bloque `activity` añade lo que la persona hizo además de lo que escribió: hilos y etiquetas
  que sigue, miembros que ignora, votos en encuestas, reacciones, «gracias», apelaciones y
  denuncias propias (solo su texto, estado y fechas) y trofeos. Mismo tope de 5000 filas y
  misma bandera `truncated` por sección; la SPA avisa del recorte en cualquiera de ellas.

### Cambiado

- La baja de cuenta (ADR 0018 segunda ronda) elimina también las direcciones de acceso
  (`user_login_ips`, que la retención de 90 días habría dejado bajo el nombre reservado), las
  notificaciones recibidas con su historial, la lista de ignorados en ambos sentidos, los
  trofeos y las marcas de visita por foro. Votos, reacciones y «gracias» permanecen, como los
  mensajes. El rastro `personal_data_erased` recoge los nuevos recuentos.

### Seguridad y límites

- Direcciones de acceso y suscripciones push siguen **fuera** de la exportación a propósito:
  son datos de seguridad de la plataforma y un fichero que viaja no debe llevarlos.

### Verificación

- `MemberExportFlowTest` (+1: cada sección nueva con una fila propia y ninguna ajena; la otra
  persona no descubre quién la ignoró o denunció); `SelfServiceDeletionFlowTest` (+1: accesos,
  notificaciones y su `_aud`, ignorados, trofeos y visitas a cero; el hilo ajeno sobrevive);
  `settings.component.spec` cubre el recorte dentro de `activity`.

## [2.103.0] — 2026-10-10

### Añadido

- **Edad mínima de la comunidad: dieciséis años** (ADR 0019, B-22). `POST /api/auth/register`
  exige `ageConfirmed: true` (ausente o falso → `400` con el motivo); el formulario de alta lo
  pide en una casilla propia, nunca premarcada, que explica dónde acudir si la persona no
  cumple la edad. `GET /api/site` publica `minimumAge` y la SPA muestra ese número.
- `AgePolicy` (API) y `core/age-policy.ts` (SPA): un único sitio para el número y para la
  última fecha de nacimiento admitida.
- Página de ayuda, España: Fundación ANAR (900 20 20 10, menores de 18, gratuita y 24 h) y
  Confederación SALUD MENTAL ESPAÑA (asociaciones por comunidad) sustituyen a una entrada que
  no se pudo contrastar («Fundación ARED»). Nueva norma 6 en las normas sembradas y en la ayuda.

### Cambiado

- `PUT /api/members/me` rechaza con `400` una `birthDate` que indique menos de dieciséis años,
  con un mensaje que remite a la ayuda; el selector de Ajustes se limita a la última fecha
  admitida. La fecha sigue siendo opcional. Las cuentas existentes no se tocan.

### Verificación

- `AgePolicyFlowTest` (+3: declaración obligatoria, borde exacto de la fecha, campo opcional,
  `minimumAge` público); `age-policy.spec` (+3); pruebas de registro, `auth-store` y ayuda
  actualizadas.

## [2.102.0] — 2026-10-09

### Añadido

- **Baja de cuenta pedida por la propia persona** (ADR 0018, B-21). `POST /api/members/me/deletion`
  con la contraseña actual —y el código de segundo factor si la cuenta lo usa— anota la
  petición (`users.deletion_requested_at`, V49) y devuelve `SelfDto.deletionScheduledFor`,
  catorce días después. La cuenta sigue funcionando con normalidad hasta entonces;
  `DELETE /api/members/me/deletion` la cancela. La tarea nocturna (04:45) aplica la baja a las
  peticiones cuyo plazo venció. Cuentas del equipo: `403` (otra persona administradora debe
  retirarlas del equipo antes).
- Ajustes › Privacidad › «Eliminar mi cuenta» (`app-account-deletion`): explica qué se borra y
  qué permanece, recuerda «Mis datos» para descargar antes, enlaza la página de ayuda sin
  presuponer nada, pide la contraseña (y el 2FA) y, mientras la baja está pendiente, muestra
  la fecha con «Cancelar la baja y quedarme».

### Cambiado

- `AccountErasureService` es el único camino de salida de una cuenta, para la administración
  y para la propia persona: tumba V15 más limpieza de bio, ubicación, firma, fecha de
  nacimiento, género, última IP y segundo factor, borrado de señales de apoyo y, nuevo,
  `PersonalDataEraser`: diario de ánimo **con su historial** (`mood_entries_aud`),
  suscripciones push, marcadores, vigilancias de hilos y etiquetas y seguimientos en ambos
  sentidos; el fichero del avatar se elimina. Los mensajes permanecen con el nombre de
  usuario y el correo se conserva en la tumba, como hasta ahora (decisiones anotadas en el ADR).
- `SelfDto` gana `deletionScheduledFor` (nulo sin petición); clientes antiguos lo ignoran.

### Seguridad y límites

- La petición de baja cuenta contra el muro de login de la IP y la cuenta
  (`LoginRateGuard.checkLogin`, `429` con `Retry-After`): una sesión abierta en un dispositivo
  ajeno no sirve ni para borrar la cuenta ni como oráculo de la contraseña.
- Nuevos códigos de `audit_log`: `account_deletion_requested`, `account_deletion_cancelled`,
  `personal_data_erased` (con recuentos por tabla), etiquetados en la consola.

### Verificación

- `SelfServiceDeletionFlowTest` (+3: contraseña obligatoria, fecha a 14 días, cuenta en uso,
  tarea que no actúa antes de plazo, cancelación, borrado completo contado tabla a tabla con
  `_aud` incluido, equipo rechazado); `AccountDeletionFlowTest` sigue en verde sobre el camino
  compartido. SPA: `account-deletion.component.spec` (+4), `admin-sanctions.spec` (paridad de
  etiquetas de auditoría). `docs/SCHEMA.md` regenerado (49 migraciones); `schema-check` y
  `schema-parity` en verde.

## [2.101.0] — 2026-10-09

### Seguridad y límites

- **Angular 20.3 → 21.2.25 LTS** (ADR 0017, segunda ronda), con CLI/devkit 21.2.26,
  `jest-preset-angular` 16.2 y `angular-eslint` 21.4. Soporte LTS hasta mayo de 2027;
  `npm audit` baja de 4 a 3 avisos distintos (desaparece `webpack-dev-middleware` con el CLI
  21.2) y `.deps-audit.json` queda con dos avisos aceptados de herramientas (`braces`, `uuid`).

### Cambiado

- `app.config.ts` declara `provideZoneChangeDetection()`: Angular 21 arranca sin zona por
  defecto y la SPA sigue con `zone.js` a propósito, en el mismo sitio que el resto de
  proveedores (el esquema proponía envolver `main.ts`). Pasar a zoneless queda como decisión
  aparte.
- `tsconfig.json` deja de fijar `lib` (migración del CLI; ES2022 + DOM siguen siendo el
  valor efectivo). Ningún componente, servicio ni plantilla cambia.

### Verificación

- Nueva `app.config.spec.ts` (+2): resuelve el conjunto real de proveedores de producción
  en `TestBed` (`ApplicationRef`, rutas con `ayuda`, `HttpClient`), que Jest no ejercitaba.
  Jest 651 / 97 suites, ESLint (`angular-eslint` 21) limpio, `ng build` sin avisos (initial
  533,18 kB), `make deps-check`, `tools-test`, `version-check`, arranque de `ng serve` y
  proxy a la API comprobados por HTTP.

## [2.100.0] — 2026-10-09

### Seguridad y límites

- **Angular 19.2.25 → 20.3.33 LTS** (ADR 0017), con CLI/devkit 20.3.39, TypeScript 5.9.3,
  angular-eslint 20.7 y typescript-eslint 8.33 (`ng update`, un solo salto mayor). La línea
  19 ya no recibe correcciones y arrastraba nueve avisos de runtime del framework (saneado
  bidireccional y de atributos de evento en i18n —XSS—, DoS por formato de fechas, caché de
  transferencia HTTP) que solo se cierran subiendo de versión mayor; con 20.3 desaparecen
  todos del informe de `npm audit` (47 avisos distintos → 4, los cuatro de herramientas de
  compilación). `rxjs`, `zone.js`, Jest 30 y `jest-preset-angular` 15 no cambian; Node 22
  sigue siendo el requisito.
- `.deps-audit.json` podado: desaparece el grupo de Angular 19 (caducaba el 2026-12-31) y el
  de herramientas de compilación se queda con los tres avisos que siguen apareciendo
  (`webpack-dev-middleware`, `braces`, `uuid` dentro de `@angular-devkit/build-angular` 20.3).

### Cambiado

- Migración automática del esquema de Angular: `DOCUMENT` se importa de `@angular/core`
  (`app.component`, `calm.service`, `theme.service`, `reading-nudge.service`). Las opcionales
  no aplicaban: la SPA ya usa `@if/@for`, el builder `application` y no llama a
  `getCurrentNavigation`.
- `AuthStore` y `NotificationStore` inyectan con `inject()` en lugar de parámetros de
  constructor (regla `prefer-inject` de angular-eslint 20); sus specs construyen la
  instancia con `TestBed`. Ningún otro fichero de la SPA cambia.
- `angular.json` fija por esquema los sufijos `.component`/`.service`/… para los ficheros que
  se generen en el futuro, de modo que la convención actual del repositorio se mantiene.
- ROADMAP: filas de OpenAPI (hecho en 2.91.0), copias de seguridad (2.99.0) y Angular 20
  (esta versión) al día; Angular 21 y 22 quedan como siguiente, una por ronda.

### Verificación

- Jest 649 / 96 suites, ESLint (`angular-eslint` 20) limpio, `ng build` sin avisos con el
  mismo initial (524,81 kB), `make deps-check` (4 avisos: 2 high aceptados, 2 moderate bajo
  el umbral), `tools-test`, `version-check`. Comprobación manual del arranque con `ng serve`
  contra la API.

## [2.99.0] — 2026-10-09

### Añadido

- `deploy/data-backup.sh`: copia verificada del volumen de datos del despliegue por defecto
  (H2 en fichero + avatares). Detiene la API el tiempo justo para que la copia sea coherente
  (H2 no admite copia en caliente), empaqueta `/app/data` con la propia imagen de la API —sin
  descargar ninguna otra—, comprueba que el archivo se lee, escribe SHA-256, aplica retención
  por días y rearranca la API en un `trap` aunque la copia falle. `deploy/README.md` describe
  la restauración paso a paso y qué significa que Flyway acepte o rechace la copia al arrancar.

### Cambiado

- Las respuestas 429 llevan `Retry-After` (RFC 6585): `RateLimiter.retryAfter` calcula cuándo
  la ventana deslizante libera un hueco (redondeado hacia arriba, mínimo 1 s) y las tres
  excepciones de ritmo (`TooManyAttemptsException`, `FloodingException`, exportación de datos)
  heredan de una `RateLimitedException` común que `RestExceptionHandler` convierte en cabecera.
  La SPA (`problemMessage`) añade «Podrás volver a intentarlo en 45 segundos / un minuto / unas
  2 horas / mañana» a cualquier 429 que la traiga, sin tocar las dieciséis pantallas que ya
  usan esa función.
- CORS expone `Retry-After` y `ETag`: en el despliegue recomendado (un solo origen) no cambia
  nada; un cliente en otro origen deja de ver un 429 mudo y una lectura pública sin validador.
- ShellCheck (`make lint-sh`) revisa también `deploy/*.sh`.
- Documentación: los recuentos de migraciones Flyway que seguían diciendo 45 o `V47`
  (`README.md`, `docs/API.md`, `docs/API-STARTUP.md`, `deploy/README.md`) dicen 48 / `V48`,
  como `docs/SCHEMA.md`, que se genera.

### Verificación

- `RateLimiterTest` (+1: espera exacta, redondeo, mínimo y clave desconocida),
  `LoginRateLimitBypassTest` y `MemberExportFlowTest` comprueban la cabecera en el 429 real;
  `problem-detail.spec` (+1) cubre las escalas y los casos sin cabecera, con fecha o con otro
  estado. `bash -n` y ShellCheck limpios sobre el script nuevo.

## [2.98.1] — 2026-10-09

### Seguridad y límites

- `handlebars` 4.7.9 → 4.7.10 en el `package-lock.json` de la SPA (dependencia transitiva
  de `ts-jest`, solo en pruebas): cierra GHSA-8r5x-fm3f-whwj y GHSA-p8wg-vrv2-v86f
  (inyección de JavaScript al compilar plantillas), publicados después de la última
  revisión y detectados por `make deps-check`. Sin dependencias nuevas ni cambios de código.

### Verificación

- Comprobación completa del proyecto: `version-check`, API (build, checkstyle, 471
  pruebas), SPA (Jest 648 / 96 suites, eslint, `ng build`), `tools-test` (7 paquetes),
  Ruff, ShellCheck, `audit` (guard: 0 errores, 2 avisos de tamaño ya conocidos),
  `api-surface`, `schema-check`, `schema-parity`, `a11y-check`, `deploy-env-check`,
  `deps-check` y la aplicación de escritorio del módulo técnico (checkstyle + 28
  pruebas). Arranque real de API y SPA con humo HTTP sobre los flujos principales.

## [2.98.0] — 2026-10-09

Pedir ayuda sin hablar: la vía escrita de cada país en la tarjeta de apoyo y en la página
de ayuda, y los textos de arranque dejan de suponer España (B-19).

### Añadido

- `HelpCountry.write` en `core/help-countries.ts`: el canal por chat, SMS o mensajería de
  la línea de cada país, solo donde lo ofrece un servicio oficial o de larga trayectoria
  (España: chat y lengua de signos del 024; Estados Unidos: SMS al 988 con AYUDA para
  español y chat de 988lifeline.org; Colombia: WhatsApp de la Línea 106; México: WhatsApp
  del Consejo Ciudadano; Perú: WhatsApp de Infosalud; Chile: Saludablemente; otro país:
  el filtro por texto de Find a Helpline). Argentina sigue solo con teléfonos: no hay
  canal escrito oficial que citar.
- La tarjeta de apoyo tras un mensaje difícil añade la línea «si prefieres escribir» con
  ese canal (SMS abre `sms:`, la web abre en pestaña nueva con `rel="noopener"`); la
  página de ayuda la muestra como fila propia bajo las líneas del país. `smsHref` y
  `writeHref` viven junto a `telHref` en `help-country.service.ts`.

### Cambiado

- Los hilos fijados que siembra un foro vacío (`DataSeeder`): las normas remiten a la
  página de ayuda —líneas del país, también por chat o mensaje— en lugar de «llama al
  112», y el hilo de recursos presenta primero la página por países y después las líneas
  de España, con el chat y la lengua de signos del 024. Solo afecta a instalaciones
  nuevas: el seeder no toca una base con datos.

### Verificación

- `support-card.component.spec` (+1 y ampliado: vía escrita de España, SMS de EE. UU.,
  silencio en Argentina), `help.component.spec` (+2: fila escrita por país y
  catálogo con SMS o `https://` en toda vía), `crisis-line.component.spec` sin cambios.
- API 471 pruebas, Jest 648 (96 suites), checkstyle y eslint limpios, `ng build`.

## [2.97.0] — 2026-10-09

Diez listados que crecían en consultas con cada fila cuestan ahora lo mismo tengan tres
filas o cincuenta (B-18).

### Cambiado

- Bandeja de mensajes privados (`GET /conversations`): los destinatarios, el último
  mensaje y los no leídos de toda la página se leen una vez cada uno (`findActiveByConversationIdIn`,
  `findLatestByConversationIdIn`, `countUnreadByConversation`) y las fichas de miembro
  salen de un solo `toCards`; con nueve conversaciones pasó de 88 consultas a 8. El detalle
  de una conversación trae los autores con la ventana (`findWindowNewestFirst`): de 23 a 8.
- Campana (`GET /notifications`): la página trae a quien actúa (`left join fetch`) y las
  claves públicas de hilos, mensajes y conversaciones enlazadas se resuelven por lotes
  (`NotificationService.toDtos`); con 36 avisos pasó de 45 consultas a 7.
- Calendario, recursos, cola de señales de apoyo, avisos formales, página de etiqueta,
  seguidores y RSS: las fichas de miembro se leen con `toCards` y las relaciones que cada
  fila cargaba sola (hilo y autor del enlace de etiqueta, miembro y emisor del aviso,
  seguidor, autor y foro del hilo del feed, mensaje de apertura) viajan con la consulta
  principal (`join fetch`) o en una lectura por lotes (`PostRepository.findOpeningPosts`).
  Medidos con nueve filas: calendario y recursos 15 → 4, cola 18 → 7, avisos 18 → 5,
  etiqueta 19 → 7, seguidores 27 → 4, RSS 48 → 3.
- Repositorios: retirados `findFirstByThreadIdOrderByCreatedAtAsc`,
  `findTop20ByDeletedFalseAndAwaitingReviewFalseOrderByLastPostAtDesc` y tres lectores de
  `ConversationMessageRepository` que ya no tenían quien los llamara.

### Verificación

- `ListingQueryBudgetTest` (5 pruebas): fija por listado el número de sentencias medido
  tras el cambio, como ya hacía `QueryBudgetTest` con el hilo, el índice y las consolas;
  una vuelta a «una consulta por fila» falla aquí antes que en producción.
- API 471 pruebas, Jest 645 (96 suites), checkstyle y eslint limpios.

## [2.96.0] — 2026-10-09

Pausa de bienestar: unos días sin campana ni contadores, sin perder nada (B-17, ADR 0016).

### Añadido

- **Pausa de bienestar** en Ajustes › Notificaciones: 3, 7, 14 o 30 días. Mientras
  dura, las respuestas, menciones, reacciones, mensajes, muro, seguidores,
  soluciones y etiquetas vigiladas se guardan sin avisar en directo (ni SSE ni Web
  Push) y la cabecera esconde la campana con número, el contador de mensajes y la
  racha de ánimo; la campana lo dice con una línea. Sanciones, avisos formales,
  cambios de rol, denuncias y apelaciones llegan siempre. Se puede terminar antes
  y, al terminar, todo lo acumulado está en la campana con su recuento.
- API: `PUT /members/me/settings` acepta `pauseDays` (1–30 empieza o reajusta, 0
  termina); `UserSettingsDto` y `SelfDto` (`/auth/me`) llevan `quietUntil`.
  `NotificationType.isSocial()` separa lo que la pausa retiene de lo que no.
- Migración V48 (`user_settings.quiet_until`), H2 y PostgreSQL.

### Verificación

- `WellbeingPauseFlowTest` (espías sobre `NotificationStreamService` y
  `PushDeliveryService`: nada empujado durante la pausa salvo el aviso formal; todo
  de vuelta al terminar), `SettingsFlowTest`; `settings.component.spec` (+3),
  `auth-store.spec` (+2); `schema-check` y `schema-parity`.
- API 466 pruebas, Jest 645 (96 suites), checkstyle y eslint limpios, `ng build`.

## [2.95.0] — 2026-10-09

El país elegido en la ayuda manda en todos los avisos de crisis (B-16).

### Añadido

- `core/help-country.service.ts`: la elección de país de la página de ayuda
  (detección por zona horaria, selector recordado en `localStorage`) pasa a ser
  una señal compartida por toda la SPA. Sigue sin salir del navegador.
- `shared/crisis-line` (`app-crisis-line`): el aviso «¿Necesitas ayuda urgente?
  Llama al …» con la línea de crisis y el número de emergencias del país
  elegido; variantes con enlace a la ayuda y «solo el número» para terminar
  una frase. Con «Otro país» ofrece el 112 y remite al directorio internacional.

### Cambiado

- Pie de página, inicio de sesión, registro, portada, tarjeta de apoyo tras un
  mensaje difícil, puerta de sanción y la pista de «sé amable» al responder
  usan `app-crisis-line`: antes decían «024 / 112» siempre, también a quien
  había elegido México o Colombia en la ayuda. La página de ayuda delega en el
  servicio sin cambiar su comportamiento.

### Verificación

- `crisis-line.component.spec` (+4); `help.component.spec` reabre el módulo de
  pruebas para simular una sesión nueva; Jest 640 (96 suites), eslint, `ng build`.

## [2.94.0] — 2026-10-09

Operación: lo que el despliegue documentaba y no hacía, y lo que la API ofrecía y
la consola no enseñaba (B-14, B-15).

### Añadido

- `make deploy-env-check` (también en `make check` y en la CI): cada variable de
  `deploy/.env.example` tiene que llegar al contenedor a través de `compose.yml`
  o de su override de PostgreSQL; si no, falla con la lista de las que se quedan
  por el camino.
- `deploy/README.md`, sección «Monitorización»: `scrape_config` de Prometheus
  por la red interna (`api:8080`) y enlace a las familias y alertas de ejemplo.
- Consola de administración, «Sinónimos y fusiones»: botón **Renombrar** por
  etiqueta. Cambia el título visible; el slug, los enlaces y las vigilancias no
  se tocan (`PUT /api/tags/{slug}`, que ya existía y quedaba auditado).
- Consola de moderación, pestaña Sanciones: el panel «Últimos avisos» se rellena
  de verdad con `GET /api/moderation/warnings`; llevaba desde su creación leyendo
  una señal vacía. Sin el permiso de avisos el panel simplemente no aparece.

### Corregido

- `deploy/compose.yml` no reenviaba `SERENITY_METRICS_TOKEN`, `SERENITY_AI_ENABLED`,
  `SERENITY_AI_ALLOW_EXTERNAL` ni `SERENITY_AI_TIMEOUT_MILLIS` al servicio `api`,
  aunque `.env.example` y el README las documentaban: definirlas en `deploy/.env`
  no hacía nada y `/api/metrics` seguía en 404.
- `application.yml` fijaba `serenity.ai.timeout-millis: 250` sin placeholder; el
  perfil por defecto ignoraba `SERENITY_AI_TIMEOUT_MILLIS` (el perfil `prod` ya lo
  leía).
- `api-surface` daba por sin consumidor `DELETE /api/admin/users/{u}` y
  `DELETE /api/moderation/users/{u}/isolate/{t}`: la SPA sí los usa, pero con
  la URL concatenada; ahora son literales completos y el cruce los ve.

### Verificación

- `make deploy-env-check` (18 variables); api-surface rotas 0 · sin consumidor
  9 (todas de consumo no HTTP o documentadas como redundantes) · fantasmas 0.
- API 464 pruebas, Jest 636 (95 suites), checkstyle y eslint limpios, `ng build`.

## [2.93.0] — 2026-10-09

Barrido de límites tras B-11: el editor aplica en el cliente los techos que la API
ya imponía, y los rechazos por ritmo pasan a verse en las métricas (B-12, B-13).

### Añadido

- `app-post-editor` acepta `maxLength`: el textarea deja de admitir caracteres en
  el tope y un contador aparece a partir del 80 % (en rojo si se pega texto por
  encima, porque la barra de formato puede saltarse el `maxlength`). Lo usan el
  muro (1000), la firma (300), los mensajes privados (5000) y el cuerpo de hilos,
  respuestas y ediciones (20000), con los mismos valores que `@Size` en la API.
- `GET /api/metrics` expone `serenity_rate_limited_total{scope}`: rechazos de los
  límites de ritmo desde el arranque por ámbito (`login`, `register`, `post`,
  `report`…). Un pico en `login` es fuerza bruta; uno sostenido en `post` o
  `wall` con pocas cuentas es un límite demasiado estrecho para personas reales.

### Cambiado

- El contador de caracteres de la respuesta del hilo, del mensaje nuevo y del
  mensaje en una conversación lo dibuja ahora el editor; las páginas dejan de
  repetirlo (la conversación solo añade «demasiado largo» cuando procede).

### Seguridad y límites

- Revisados todos los `maxlength` del SPA frente a los `@Size` de la API: tras el
  ajuste de 400→300 del aviso en 2.92.0 no quedaba ningún otro desajuste; faltaban
  solo los topes del editor enriquecido, que ahora se aplican.
- Los contadores de rechazo están acotados a 32 ámbitos (los literales de las
  guardas son nueve) con un cajón `other`, así que una forma de clave extraña no
  puede convertirlos en una fuga de memoria.

### Verificación

- `RateLimiterTest` (+2), `MetricsEndpointTest`; `post-editor.component.spec` (+3).
- API 464 pruebas, Jest 633 (95 suites), checkstyle y eslint limpios, `ng build`.

## [2.92.0] — 2026-10-09

Las dos páginas más largas del frontend bajan del techo de tamaño repartiendo lo
que no es la página en piezas con dueño, y por el camino los diálogos que estaban
duplicados dejan de divergir (cierre de B-11).

### Añadido

- `shared/report-dialog`: el diálogo de denuncia, uno para el hilo y el muro.
  Motivos, validación y mensaje de error junto al campo (`role="alert"`,
  `aria-invalid`) viven dentro; la página solo decide qué llamada envía.
- `shared/warn-dialog`: el aviso formal del equipo, uno para el hilo y el
  perfil, con la escalera de puntos de la consola (1, 2, 3, 5) y el tope de
  300 caracteres de `WarnRequest`.
- `features/thread/thread-decorate-dialog`: el editor de prefijo y etiquetas,
  que carga el catálogo de prefijos solo cuando se abre.
- `features/profile/staff-notes`: las notas privadas del equipo se cargan y
  se gestionan a sí mismas.
- `features/thread/thread-page.ts`: la aritmética de la página (añadir,
  quitar o sustituir un mensaje, reacción optimista, cita sin anidar,
  medallas) como funciones puras con su spec.
- `shared/menu-keys`: directiva `appMenuKeys` con el teclado de un
  `role="menu"` (flechas en bucle, Inicio/Fin).

### Cambiado

- `thread.component.ts` pasa de 1169 a 996 líneas y `profile.component.ts`
  de 1038 a 980; ninguna ruta al servidor cambia.
- El aviso formal desde un mensaje del hilo usa ahora la misma escalera de
  puntos que la consola y el perfil (antes 1–10 en un desplegable) y respeta
  el tope de 300 caracteres de la API (antes el cuadro admitía 400 y el
  servidor rechazaba el exceso).
- La denuncia y el aviso avisan del motivo demasiado corto junto al campo en
  lugar de con un *toast*.
- Un hilo ya no pide `/api/prefixes` a cada lector: solo quien abre el editor
  de prefijo y etiquetas. Las notas del equipo no se vuelven a pedir tras
  cada acción de moderación (ninguna acción las crea).

### Verificación

- Specs nuevos: `report-dialog` (3), `warn-dialog` (3), `staff-notes` (3),
  `thread-page` (7), `menu-keys` (2). Jest: 95 suites, 630 pruebas; `ng
  lint`, `ng build`, `a11y-check` y `api-surface` sin cambios.

## [2.91.0] — 2026-10-09

El proceso se deja leer: un Prometheus corriente puede rasparlo y un generador
de clientes puede pedirle su contrato, sin añadir una dependencia y sin que
nadie escriba el contrato a mano (ADR 0015; cierre de B-10).

### Añadido

- **`GET /api/metrics`**: exposición Prometheus (texto 0.0.4) escrita a mano
  (`PrometheusText`) con contadores de vida del proceso —peticiones, errores
  por clase 4xx/5xx, duración acumulada y máxima—, montículo e hilos de la
  JVM, tiempo de proceso, estado por proveedor de la pasarela de IA
  (llamadas, fallos, respaldos, cortacircuitos), cola hacia el servicio de
  auditoría cuando está configurado y `serenity_build_info{version}`. Sin
  consulta a la base de datos y con `Cache-Control: no-store`.
- **`GET /api/openapi.json`**: documento OpenAPI 3.0.3 construido en la
  primera petición desde `RequestMappingHandlerMapping`
  (`openapi.OpenApiDocumentBuilder`, `SchemaRegistry`): rutas, parámetros de
  ruta/consulta/cabecera con obligatoriedad y valor por defecto, cuerpos JSON
  y `multipart/form-data`, código de éxito de `@ResponseStatus`, tipo de
  respuesta (`produces`, SSE, binario, texto), esquemas con nombre para cada
  `record` —genéricos incluidos, `PageResponseThreadListItemDto`— con las
  restricciones de Bean Validation, propiedades calculadas con
  `@JsonProperty`, `security: []` en las rutas públicas y `default` →
  `application/problem+json`. Público, `Cache-Control: max-age=300`.
- `config.PublicRoutes`: la lista de rutas anónimas (`PUBLIC_GET`,
  `PUBLIC_ANY`, `ALWAYS_AUTHENTICATED`) que `SecurityConfig` aplica y el
  generador consulta, para que el documento no pueda llamar pública a una
  ruta que no lo es.
- `common.ApplicationVersion`: una sola lectura de la versión
  (`BuildProperties`, manifiesto o `dev`) compartida por `/health`,
  `/metrics` y el contrato.
- Configuración: `SERENITY_METRICS_TOKEN` (`serenity.metrics.token`) en
  `application.yml`, `application-prod.yml`, `deploy/.env.example` y
  `deploy/README.md`.

### Cambiado

- `TechMetricCollector` lleva **totales de vida** aparte de la ventana que
  publica al servicio de auditoría, y los lleva aunque ese servicio no esté
  configurado; antes `record()` no contaba nada sin emisor.
- `HealthController` toma la versión de `ApplicationVersion`.

### Seguridad y límites

- `/api/metrics` es una **puerta de operador**: `Authorization: Bearer
  <SERENITY_METRICS_TOKEN>` comparado en tiempo constante
  (`MessageDigest.isEqual`). Sin token configurado la ruta responde **404**;
  con token ausente o incorrecto, **403**; un JWT de ADMIN también recibe
  403, porque administrar el foro no es operar el proceso (ADR 0007).
  `JwtAuthenticationFilter` ignora los *bearer* que no son JWT, así que el
  token de operador nunca se convierte en sesión.
- La exposición no contiene contenido de miembros ni identificadores; solo
  contadores y etiquetas fijas (`class`, `provider`, `version`).
- `docs/API.md` documenta las dos rutas; `api-surface-map` las ve en el
  código y en el manual.

### Verificación

- `MetricsEndpointTest` (3): 403 sin cabecera, con token incorrecto y con JWT
  de ADMIN; 200 con `text/plain; version=0.0.4; charset=utf-8` y
  `no-store`; familias presentes y cada muestra con valor numérico;
  `NotFoundException` con token en blanco.
- `TechMetricCollectorTest`: los totales de vida se acumulan sin emisor.
- `OpenApiDocumentTest` (3): el conjunto `método ruta` del documento coincide
  exactamente con el mapeo de Spring, `operationId` únicos y respuesta
  `default` RFC 7807 en todas; parámetros, cuerpos (`LoginRequest` con
  `required` y `maxLength: 120`), `multipart/form-data`, `text/event-stream`;
  204 sin cuerpo, `security: []` solo donde `PublicRoutes` lo dice, esquema
  genérico de página, propiedad `pending` de `ModerationOverviewDto`, ningún
  `$ref` colgante.
- `HealthControllerTest` adaptado a `ApplicationVersion`; Checkstyle limpio.

## [2.90.0] — 2026-10-09

Toda inteligencia automática entra por una puerta, y la primera que entra es
local, de reglas y solo sabe rebajar: «no quiero morirme, es broma» deja de
paginar al equipo sin dejar de abrir una señal (ADR 0014; B-09 y segunda mitad
de B-08).

### Añadido

- **Puerto de IA** (`com.serenity.forum.ai`): `AiProvider` (id, `AiLocality`
  LOCAL/EXTERNAL, capacidades) y `AiGateway`, la única forma de llamarlo:
  presupuesto de tiempo por llamada (`serenity.ai.timeout-millis`, 250 ms),
  hilos acotados, cortacircuitos por proveedor (`circuit-failures`,
  `circuit-open-seconds`), *fallback* obligatorio y contadores sin contenido.
  Con `serenity.ai.allow-external=false` —por defecto y explícito en `prod`—
  la aplicación se niega a arrancar si hay un proveedor `EXTERNAL`.
- **`safety.RiskClassifier`**, primer puerto de dominio, y
  **`LocalRiskClassifier`** (`local-rules`): lee el léxico curado por la
  administración y mira las palabras alrededor de cada coincidencia
  (`RiskCues`: negación en las tres palabras anteriores dentro de la cláusula;
  tono de broma en la misma frase o la siguiente). Solo cuando todas las
  coincidencias están atenuadas rebaja HIGH → MEDIUM; nunca inventa
  vocabulario, nunca sube severidad, nunca bloquea; el autor sigue recibiendo
  la tarjeta de recursos. `SafetyScreener` pasa por la pasarela y, si el
  clasificador no responde a tiempo, contesta el léxico.
- **V47**: `safety_signals.assessed_by` (`lexicon`, `local-rules` o nulo) y
  `assessment_note` (≤ 200). `GET /api/moderation/safety` los devuelve y la
  cola enseña «Nota del clasificador local» solo cuando existe.
- Configuración: `SERENITY_AI_ENABLED`, `SERENITY_AI_ALLOW_EXTERNAL`,
  `SERENITY_AI_TIMEOUT_MILLIS` (`deploy/.env.example`, `deploy/README.md`).

### Seguridad y límites

- Ningún texto sale del servidor: el único proveedor es local y el externo
  está vetado en el arranque hasta decisión escrita del propietario.
- Un clasificador lento o roto cuesta al miembro 250 ms como mucho y al
  equipo nada: el léxico responde y la señal se abre igual.
- `serenity.ai.enabled=false` devuelve el comportamiento exacto de v2.89.0.

### Verificación

- `AiGatewayTest` (5): veto y admisión de lo externo, preferencia local,
  pasarela desactivada, lentitud y excepciones → *fallback*, apertura,
  bloqueo, sonda y reapertura del cortacircuitos.
- `RiskCuesTest` (8) y `LocalRiskClassifierTest` (6): las pistas sobre las
  frases del léxico sembrado; toda duda resuelve hacia «no atenuar».
- `SafetySignalFlowTest` (+1): de extremo a extremo, señal MEDIUM firmada y
  con nota, recursos ofrecidos, sin página; la misma frase en serio sigue HIGH.
- `safety-queue.component.spec` (+1). `make schema-check` y `schema-parity`
  con V47; `docs/SCHEMA.md` regenerado (21 columnas en `safety_signals`).

## [2.89.0] — 2026-10-09

Reparto interno del frontend: la consola del equipo tiene su propia fachada
HTTP y la administración reparte dos pestañas en componentes propios. Ninguna
ruta al servidor cambia; es mantenibilidad (B-11).

### Cambiado

- **`ModerationApi`** (`core/moderation-api.service.ts`): los 32 métodos de la
  consola del equipo (denuncias y su resolución, avisos, expulsiones,
  silencios, aislamientos, notas, permisos, cambio de rol, fijar y marcar
  spam, registro y resumen de moderación) salen de `ForumApi` (1014 → 856
  líneas). Lo que hace un miembro hacia el equipo —denunciar, apelar, ver su
  sanción— sigue en `ForumApi`. Moderación, administración, perfil e hilo
  inyectan ambas fachadas.
- **`features/admin`**: las reglas de automoderación (`word-filters`) y el
  vocabulario de etiquetas (`managed-tags`) son componentes hijos que cargan
  lo suyo al mostrarse, con sus estilos y su estado de fallo; el componente
  principal baja de 1112 a 905 líneas y ya no sabe de esas dos pestañas.
  Las pestañas se ven igual; el bloque de reglas gana el borde de tarjeta
  que el resto de bloques de configuración ya tenía.
- `docs/ARCHITECTURE.md` explica el reparto por fachadas (`ForumApi`,
  `ModerationApi`, `SafetyApi`) y la convención `useExisting` para las
  pruebas con API simulada.

### Verificación

- `moderation-api.service.spec` (nuevo, 4): parámetros de denuncias y lote,
  nombres codificados en expulsión, aislamiento y rol, filtros del registro,
  permisos.
- `word-filters.component.spec` (7) y `managed-tags.component.spec` (6)
  sustituyen a las pruebas que pasaban por `AdminComponent`, con los casos de
  fallo de carga que vivían en `admin-failures.spec`.
- Jest completo, `ng lint` y `ng build` en verde; `make api-surface` sin
  cambios (rotas 0 · sin documentar 0 · fantasmas 0).

## [2.88.0] — 2026-10-09

El manual de la API se verifica contra el código: `make api-surface` falla si
una ruta existe y el manual la calla, o si el manual promete una ruta que
nadie sirve.

### Añadido

- **`api-surface-map` lee `docs/API.md`** (`--docs`, por defecto cuando el
  fichero está): entiende las abreviaturas del manual (`/move` tras
  `/threads/{id}/rename`, `…/unread-count`, verbos propios por tramo, pistas
  de cuerpo) y añade `SIN DOCUMENTAR` y `FANTASMA` a la salida y al JSON. Sin
  dependencias nuevas; 18 pruebas.
- El mapa ya ve los controladores sin `@RequestMapping` de clase cuando sus
  métodos llevan la ruta absoluta (`/api/feed/rss.xml` era invisible).

### Corregido

- `docs/API.md` traía 19 rutas sin documentar (segundo factor y
  `login/verify`, `logout-sessions`, `POST /categories`, diario de ánimo,
  `search/quick`, notas del equipo, aislamientos, avisos, veredictos de
  cuarentena y de recursos) y dos bloques retirados hace versiones
  (`/leaderboard`, `/system/**`). Las filas con `|` dentro de la celda, que
  rompían la tabla, van ahora una ruta por fila.

### Verificación

- `tools/api-surface-map`: 18 pruebas (lectura de abreviaturas, pistas de
  cuerpo, verbos propios, fantasma y sin documentar, códigos de salida).
- `make api-surface` sobre el repositorio: rotas 0 · sin documentar 0 ·
  fantasmas 0 (11 sin consumidor, deliberadas o ya listadas).

## [2.87.0] — 2026-10-09

El léxico de apoyo enseña cómo le va a cada expresión, para afinarlo con datos.

### Añadido

- **Métricas por expresión** en Administración › Automoderación › Léxico de
  apoyo: columnas «Señales» (cuántas señales conservadas nombraron la
  expresión) y «Falsos positivos» («3 de 12 (25 %)»). Por encima del 50 % con
  al menos cuatro señales la fila se marca como ruidosa, con una pista para
  pausarla o afinarla. `GET /api/admin/safety-terms` devuelve `signals` y
  `falsePositives`; una sola consulta de proyección sobre las señales
  conservadas, repartida en memoria (los términos van en una cadena).
- Como las señales revisadas caducan a los 180 días, una expresión que
  disparó de más se «limpia» sola con el tiempo: la métrica mide el presente.

### Verificación

- `SafetySignalFlowTest` (+1): dos señales de una expresión, una cerrada como
  falso positivo ⇒ `2` / `1`; una expresión sin señales lee `0`, no nulo.
- `safety-terms.component.spec` (+1): etiqueta, marca de ruidosa, umbral
  mínimo y guion cuando nada disparó.

## [2.86.0] — 2026-10-08

Los filtros de palabras ya leen todo lo que un miembro publica: el título de
un hilo nuevo y el muro del perfil con sus comentarios y ediciones.

### Seguridad y límites

- **Título y apertura se criban juntos** al crear un hilo. Una expresión
  `BLOCK` en el título rechaza el hilo sin dejar rastro; una `QUARANTINE`
  retiene la apertura y el hilo espera con ella, como cualquier otro mensaje.
- **El muro rechaza lo que no puede retener.** Publicar, comentar y editar en
  el muro pasan por los filtros con `WordFilterService.refuseIfMatched`:
  `BLOCK` responde como siempre y `QUARANTINE`, al no existir cuarentena en el
  muro, pide reformular (400) en lugar de publicar. Sin estado nuevo ni
  migración; el equipo sigue exento.
- Renombrar un hilo es una acción del equipo (`STAFF`), exento por diseño; se
  documenta así en `docs/API.md`.

### Corregido

- Al editar una publicación del muro, la SPA se tragaba el motivo del servidor
  («No se pudo guardar la edición»); ahora muestra el `detail`, que con los
  filtros nuevos es lo que explica qué reformular.
- El mensaje del veredicto `BLOCK` vive en una sola constante
  (`WordFilterService.BLOCKED_MESSAGE`) en vez de repetirse en tres sitios.

### Verificación

- `WordFilterFlowTest` (+2): título bloqueado, título retenido (hilo invisible
  para terceros) y título limpio; muro, comentario y edición rechazados con el
  motivo, mensaje limpio publicado, equipo exento.
- `profile.component.spec` (+1): la edición rechazada enseña el motivo y deja
  el borrador abierto.

## [2.85.0] — 2026-10-08

Mis datos: cada miembro puede llevarse lo que escribió sin pedírselo a nadie
(ADR 0013). Es la otra mitad de la baja de cuenta que ya existía.

### Añadido

- **`GET /api/members/me/export`** (paquete `export`): un JSON descargable
  (`attachment`, `no-store`, `format: serenity-member-export/1`) con el perfil
  —correo incluido—, los ajustes y, en secciones `{items, count, truncated}`,
  los hilos abiertos, las respuestas (también las retenidas y las de hilos
  retirados), lo escrito en muros, los comentarios del muro, **solo los propios
  mensajes** de cada conversación privada, el diario de ánimo, los marcadores y
  a quién sigue. Una consulta por sección, con las uniones que el DTO necesita.
- **«Descargar mis datos»** en Ajustes › Privacidad: guarda
  `serenity-<usuario>-<día>.json` y avisa si alguna sección se recortó.
- Etiqueta «Datos propios descargados» (`data_exported`) en la consola de
  auditoría.

### Seguridad y límites

- Lo que escribieron otras personas, las notas del equipo, las denuncias, las
  señales de apoyo, las IP y los secretos (contraseña, TOTP, claves de
  almacenamiento) **no** salen en el fichero; el ADR explica cada exclusión.
- **Tres descargas por día y cuenta** (`429` con el motivo) y tope de 5000
  filas por sección: acotan el daño de una sesión robada y el coste de una
  cuenta masiva.
- Cada descarga queda en `audit_log` como `data_exported`.

### Corregido

- El inventario de paquetes del `README` y de `ARCHITECTURE.md` no listaba
  `event`, `resource` ni `safety`; ahora refleja los 36 paquetes reales.

### Verificación

- `MemberExportFlowTest` (3): contenido propio y nada ajeno en ambos sentidos,
  cabeceras, límite diario con rastro, y 401 sin sesión.
- `settings.component.spec` (+2): nombre y tipo del fichero, aviso de recorte,
  motivo del `429`. `admin-audit` conserva la paridad de etiquetas.

## [2.84.0] — 2026-10-08

Señales de apoyo: el foro acompaña a quien escribe en un mal momento y avisa al
equipo sin bloquear a nadie (ADR 0012). De paso, la rama vuelve a compilar y a
pasar su propia puerta de calidad.

### Añadido

- **Léxico de apoyo** (`safety_terms`, V46): 30 expresiones en español e inglés
  con gravedad `HIGH`/`MEDIUM`, curadas desde Administración › Automoderación
  (`/api/admin/safety-terms`). Se guardan normalizadas y se comparan como los
  filtros de palabras.
- **Detección sin bloqueo.** Al publicar o editar un mensaje de hilo (la
  apertura con su título), una publicación del muro o un comentario del muro,
  el texto se compara con el léxico. Si coincide, el mensaje se publica íntegro,
  se abre una señal (`safety_signals`) y la respuesta a quien escribe trae
  `supportOffered: true`. Las lecturas y los demás nunca lo ven. El equipo está
  exento, como en los filtros.
- **Tarjeta de apoyo** en la SPA: agradece, ofrece la línea 024, el 112 y
  `/ayuda`, y recuerda que el foro no sustituye la atención profesional. No
  menciona detección alguna; se muestra como mucho una vez cada 45 minutos.
- **Cola «Señales»** en Moderación (`/moderacion?pestana=senales`,
  `/api/moderation/safety`): abiertas primero, urgentes después; extracto leído
  en vivo, enlace al contexto, nota del denunciante, señales anteriores del
  miembro y revisión con resultado (`SUPPORT_OFFERED`, `ESCALATED`,
  `NO_ACTION`, `FALSE_POSITIVE`) y nota. Las `HIGH` avisan al equipo por la
  campana (`SAFETY_SIGNAL`, que abre la cola); las `MEDIUM` solo cuentan.
- **«Me preocupa esta persona»**: nueva categoría de denuncia `CONCERN` que,
  además de la denuncia, abre una señal `MEMBER_REPORT` de gravedad alta.
- `docs/BACKLOG.md`: lista viva de deuda y mejoras con prioridad, riesgo y
  estado.

### Corregido

- La API no compilaba: `AvatarStorageService` importaba
  `javax.imageio.ImageInputStream` desde el paquete equivocado.
- Tres pruebas fallaban en aislamiento (`TagAliasFlowTest`,
  `CommunityEventFlowTest`, `ConditionalReadsTest`): choque de sobrecarga con
  `BaseIntegrationTest.createThread` y aserciones sobre un orden no
  garantizado.
- Checkstyle: `NotificationService` incumplía `ParameterNumber`.
- **Las ediciones esquivaban la automoderación.** `PUT /posts/{id}` aplica ahora
  los filtros de palabras: `BLOCK` rechaza la edición sin tocar el mensaje;
  `QUARANTINE` retiene una respuesta editada como si fuera nueva (y devuelve
  sus contadores hasta la aprobación) y, en la apertura de un hilo, pide
  reformular en vez de ocultar la conversación de todos.

### Seguridad y límites

- La señal no copia el texto: guarda ids, términos y revisión; el extracto se
  lee en vivo y desaparece con el mensaje. El registro de seguridad anota la
  señal sin los términos.
- Retención: las señales revisadas se borran a los 180 días (tarea nocturna
  auditada); eliminar una cuenta borra todas sus señales.
- Las conversaciones privadas no se leen. Nada decide nada sobre una persona:
  cada señal la cierra alguien del equipo y queda en `moderation_log`
  (`SAFETY_REVIEWED`, `SAFETY_TERM_*`) y en `audit_log`.
- La cola exige el permiso de denuncias; el léxico, el de automoderación. Un
  miembro recibe 403 en ambos.

### Verificación

- `SafetySignalFlowTest` (7 pruebas): publicación íntegra con tarjeta, cola y
  campana, revisión única con rastro, señal media silenciosa y edición
  re-cribada, muro y comentarios, exención del equipo, denuncia `CONCERN`,
  léxico (normalización, duplicados, pausa, revivir) y retención/borrado con
  la cuenta.
- `WordFilterFlowTest.anEditGoesThroughTheSameScreeningAsANewMessage`.
- Jest: `SupportNudgeService`, `SupportCardComponent` (no menciona detección),
  `SafetyQueueComponent`, `SafetyTermsComponent`, enlace de la campana y tablas
  de etiquetas contrastadas con los enums de la API. 598 pruebas en 89 suites.
- API: 426/427 pruebas (1 omitida), checkstyle limpio, `schema-check` y
  `schema-parity` sin anomalías, `api-surface` sin rutas rotas.

## [2.83.0] — 2026-10-04

Suscripción iCalendar del calendario comunitario

### Añadido

- **Feed RFC 5545.** `GET /api/events/calendar.ics` permite suscribir el
  calendario de Serenity desde clientes compatibles. Incluye los eventos en
  curso y los próximos doce meses, con horas UTC, lugar, enlace de reunión y
  estado de cancelación.
- **Cancelaciones sincronizables.** Los eventos cancelados siguen presentes en
  el horizonte del feed con `STATUS:CANCELLED`, para que una aplicación de
  calendario pueda retirar o actualizar la cita en la siguiente sincronización.
- **Acceso desde la agenda.** La pantalla `/calendario` ofrece el enlace «Añadir
  a mi calendario» y mantiene la lectura pública sin introducir dependencias.

### Seguridad y límites

- El feed solo expone eventos que ya son públicos y queda acotado a 500 entradas
  y a un año de horizonte; no hay endpoint autenticado ni datos privados.
- Los textos iCalendar escapan comas, punto y coma, saltos de línea y barras
  invertidas, y las líneas largas se pliegan respetando los límites UTF-8 de
  RFC 5545.

### Verificación

- `CommunityEventFlowTest` cubre el `Content-Type`, el formato iCalendar, el
  escape de texto y el estado confirmado.
- La prueba del calendario web comprueba que la agenda ofrece el enlace de
  suscripción.

## [2.82.0] — 2026-10-04

Perfil PostgreSQL opcional

### Añadido

- **Base de datos PostgreSQL opcional.** H2 sigue siendo la configuración por
  defecto para desarrollo y despliegues sencillos; el perfil `postgres` usa el
  driver oficial, el módulo de base de datos de Flyway y `ddl-auto: validate`.
- **Historial Flyway para PostgreSQL.** `db/migration-postgres` conserva las
  versiones V1–V45 y adapta únicamente el dialecto incompatible: intervalos,
  UUID, tipos de auditoría y eliminación de `NOT NULL`. Las migraciones H2
  originales permanecen inmutables.
- **Despliegue documentado.** `deploy/compose.postgres.yml` añade PostgreSQL 16
  como override opt-in, espera a `pg_isready` y conserva el volumen separado de
  avatares y datos del foro.

### Operación y seguridad

- Las credenciales PostgreSQL llegan por `SERENITY_DB_URL`,
  `SERENITY_DB_USERNAME` y `SERENITY_DB_PASSWORD`; no hay credenciales en Git.
- La combinación recomendada para producción es `SPRING_PROFILES_ACTIVE=prod,postgres`:
  desactiva la semilla de demostración y mantiene los secretos obligatorios del
  perfil de producción.

### Verificación

- La suite Java H2 queda en 421 pruebas y la suite web mantiene 85 suites y
  586 pruebas, con build y lint correctos; el smoke PostgreSQL se ejecuta aparte.
- `PostgresMigrationProfileTest` comprueba que las 45 migraciones paralelas
  conservan versiones y orden, que no arrastran sintaxis H2 conocida y que la
  configuración H2 permanece intacta.
- `PostgresSmokeTest` y `.github/workflows/postgres-smoke.yml` dejan preparada
  una validación real del contexto Spring, Flyway y `ddl-auto: validate` contra
  PostgreSQL 16; el workflow es manual mientras Actions siga desactivado.
- El esquema H2 por defecto continúa reproduciendo 49 tablas y 69 relaciones;
  la ejecución real del smoke test requiere JDK, Maven y PostgreSQL disponibles.

## [2.81.0] — 2026-10-04

Wiki ligera de recursos por foro

### Añadido

- **Páginas de recursos fijadas a cada foro.** `GET /api/categories/{slug}/resources`
  ofrece una lista paginada de guías, referencias y fuentes mantenidas por la
  comunidad del foro. Cada página tiene título, resumen, contenido de texto
  plano, fuente externa opcional y referencia pública estable.
- **Edición para el equipo.** STAFF y ADMIN pueden publicar, editar y retirar
  recursos con `POST`, `PUT` y `DELETE` bajo el foro correspondiente. El orden
  de publicación se conserva y las páginas se pueden abrir con un enlace propio.
- **Pantalla integrada.** La ruta `/c/:slug/recursos` añade una biblioteca
  serena al lado de los hilos, con detalle individual en
  `/c/:slug/recursos/:id`, editor inline, paginación, estados de carga/error y
  enlaces al autor y a fuentes externas.
- **Persistencia y auditoría.** Flyway V45 crea `forum_resources` y su historial
  Envers, con relación al foro y a la cuenta que publica. El borrado es lógico
  y el contenido no admite HTML, reduciendo la superficie de edición.

### Seguridad

- La lectura respeta el acceso público/privado del foro; crear, editar y retirar
  exige STAFF o ADMIN en el servidor, aunque se oculte el editor en la interfaz.
- Los enlaces externos solo aceptan `http://` y `https://`, y un recurso solo
  puede modificarse desde el foro al que pertenece.

### Verificación

- `ForumResourceFlowTest` cubre lectura pública, permisos, edición, aislamiento
  entre foros, validación de enlaces y retirada lógica.
- `ResourcesComponent` y `ForumApi` cubren carga, estado de error, formulario,
  visibilidad de controles y contrato HTTP; el build y lint de Angular pasan.

## [2.80.0] — 2026-10-04

Calendario de eventos de la comunidad

### Añadido

- **Agenda pública mensual.** `GET /api/events?year=&month=` lista quedadas y
  charlas por mes, con hora local en la pantalla, descripción, lugar, enlace de
  reunión y ficha pública de quien organiza. Los eventos que atraviesan el mes
  también aparecen para que nadie pierda una actividad en curso.
- **Gestión para el equipo.** STAFF y ADMIN pueden publicar, editar, marcar como
  cancelado y retirar eventos con `POST`, `PUT` y `DELETE /api/events/{ref}`.
  La referencia pública es aleatoria y la retirada es un borrado lógico
  auditable.
- **Pantalla serena y adaptable.** La nueva ruta `/calendario` ofrece navegación
  mensual, estado vacío/error con reintento, agenda de eventos y editor de
  personal sin dependencias CSS nuevas. Se integra en la navegación opcional y
  conserva la accesibilidad de teclado y los enlaces a organizadores.
- **Persistencia y contrato.** Flyway V44 crea `community_events` y su historial
  Envers, con fechas `TIMESTAMP WITH TIME ZONE`, índices de consulta y relación
  con la cuenta organizadora. La API valida el orden de las horas y solo acepta
  enlaces `http` o `https`.

### Seguridad

- La lectura es pública cuando el foro lo permite; cualquier alta, edición o
  retirada exige una cuenta STAFF o ADMIN en el servidor, no solo en la UI.
- El contenido retirado queda fuera de las consultas públicas mediante la
  restricción de borrado lógico y conserva su pista de auditoría.

### Verificación

- `CommunityEventFlowTest` cubre lectura por visitantes, permisos, edición,
  cancelación, validación de fechas/enlaces y retirada lógica.
- `EventsComponent` y `ForumApi` cubren carga, estado de error, visibilidad de
  los controles del equipo y el contrato HTTP tipado; `build` y `lint` se
  ejecutan junto al resto de la SPA.

## [2.79.0] — 2026-10-04

Agradecimientos independientes de las reacciones

### Añadido

- **Agradecer sin sustituir la reacción.** `POST /api/posts/{id}/thank` alterna
  el agradecimiento del miembro y responde con `thanksCount` y `thankedByMe`.
  Cada mensaje expone ambos campos junto a `reactionScore` y `myReaction`, por
  lo que dar las gracias no cambia el tono ni la puntuación de la reacción.
- **Contador persistente por mensaje.** La migración Flyway V43 añade
  `posts.thanks_count` y la tabla auditada `post_thanks`, única por mensaje y
  miembro. El estado se conserva si el contenido se oculta lógicamente y se
  restaura después.
- **Interfaz optimista.** El hilo muestra el control «Dar las gracias» separado
  del selector de reacciones, con contador propio, estado pulsado y rollback si
  falla la petición. Los invitados pueden leer el contador y son enviados al
  inicio de sesión al intentar usarlo.
- **Notificación al autor.** Un agradecimiento crea el tipo `THANK` y respeta la
  preferencia existente de avisos de reacciones; retirarlo no genera un aviso.

### Seguridad

- El servicio aplica la misma visibilidad del mensaje, regla contra el propio
  contenido y aislamiento entre miembros que las interacciones existentes.
- La restricción única `(post_id, user_id)` impide duplicados incluso si dos
  peticiones intentan agradecer el mismo mensaje.

### Verificación

- `ThanksFlowTest` cubre convivencia con `LOVE`, alternancia, contador y la
  prohibición de agradecer el propio mensaje.
- La suite Angular cubre la actualización optimista, la respuesta del servidor
  y que la reacción se conserva intacta; el build y lint de la SPA pasan.

## [2.78.0] — 2026-10-04

Avatares de perfil

### Añadido

- **Almacenamiento seguro de avatares.** `PUT /api/members/me/avatar` acepta
  imágenes de hasta 1 MiB, inspecciona sus dimensiones con ImageIO, elimina el
  formato original al re-encodear a JPEG y guarda el resultado con una clave
  aleatoria fuera del classpath. `DELETE /api/members/me/avatar` lo retira de
  forma idempotente.
- **Lectura pública con control de acceso separado.**
  `GET /api/members/{username}/avatar` sirve únicamente el JPEG normalizado;
  las lecturas son públicas como los perfiles, pero la subida y el borrado
  requieren sesión. `MemberCard` y `SelfUser` exponen solo la URL pública, nunca
  la clave interna.
- **Gestión en Ajustes.** El perfil permite seleccionar, reemplazar y eliminar
  la imagen, mientras todos los avatares que ya reciben una ficha de miembro
  muestran la imagen y vuelven a las iniciales si falta o falla el recurso.

### Seguridad y operación

- La imagen se limita a 4,194,304 píxeles y 512 px en su dimensión mayor; el
  API y nginx reservan 2 MiB para el multipart sin ampliar el límite de imagen.
- Los archivos viven bajo el volumen persistente `/app/data/avatars` en Docker.
  La migración Flyway V42 añade únicamente `users.avatar_key`, no copia bytes a
  la base ni modifica el historial de Envers.

### Verificación

- Tests unitarios cubren la inspección de formato real, el presupuesto de
  píxeles, la re-encoding y la eliminación; el flujo HTTP cubre 401, 404,
  subida pública, respuesta JPEG y borrado.
- La suite Angular conserva los DTO compatibles con respuestas antiguas y el
  componente tiene fallback visual para imágenes ausentes o corruptas.

## [2.77.1] — 2026-10-04

Destacados por foro

### Añadido

- **Ámbito por foro hijo.** `GET /api/members/highlights` acepta `category=`
  para recalcular el mismo reconocimiento sobre un foro concreto; los grupos
  de navegación y los slugs inexistentes se rechazan explícitamente.
- **Selector en la clasificación.** La SPA carga el árbol de foros y permite
  cambiar entre todo Serenity y cada foro hijo sin mezclar el filtro con el
  ranking histórico de trofeos.

### Verificación

- La prueba de flujo cubre el cálculo global, el cálculo por foro, grupos no
  publicables, slugs inexistentes y el límite máximo.
- La suite de la clasificación cubre la selección del foro y mantiene el
  ranking principal independiente si el widget falla.

## [2.77.0] — 2026-10-04

Miembros destacados del mes

### Añadido

- **Reconocimiento mensual transparente.** `GET /api/members/highlights` calcula
  los miembros con actividad visible del mes UTC actual sin contadores que haya
  que reiniciar ni tareas de mantenimiento. Un mensaje vale tres puntos y cada
  reacción recibida durante el periodo suma uno.
- **Protección de la lectura pública.** El agregado excluye mensajes borrados,
  hilos ocultos, cuarentenas y cuentas eliminadas; el límite solicitado se
  acota a doce resultados y un mes sin actividad devuelve una lista vacía.
- **Lectura en la clasificación.** La SPA muestra los destacados junto al
  ranking histórico de trofeos, con sus mensajes y reacciones separados para
  que la actividad reciente no se confunda con la reputación acumulada.

### Verificación

- La prueba de flujo crea actividad del mes, comprueba el desglose y verifica
  que un límite excesivo no puede ampliar la agregación pública.
- La suite de la clasificación cubre el contrato del widget, el periodo UTC y
  el estado independiente del ranking vitalicio.

## [2.76.0] — 2026-10-04

Salud operativa con versión de build

### Añadido

- **Versión observable sin consultar datos.** `GET /api/health` conserva su
  liveness público y ahora devuelve también la versión empaquetada mediante
  `build-info`. En IDE y tests sin artefacto empaquetado responde `dev`, sin
  inventar una versión de despliegue.
- **Readiness real para el despliegue.** `GET /api/health/ready` comprueba una
  conexión de base de datos con respuesta `READY` o `DOWN`, sin exponer URLs,
  mensajes del driver ni credenciales. Compose y la imagen Docker esperan esta
  sonda antes de poner nginx delante de la API.
- **Contrato explícito y prueba de fallback.** La respuesta deja de ser un
  `Map` implícito y pasa a un DTO estable (`status`, `version`), con cobertura
  tanto del jar versionado como del classpath de desarrollo y de los dos estados
  de readiness.

### Cambiado

- Maven genera `META-INF/build-info.properties` durante el empaquetado para
  que los monitores puedan distinguir qué release está viva después de un
  despliegue gradual.
- Las dos sondas llevan `Cache-Control: no-store`, evitando que un proxy
  convierta una respuesta de readiness antigua en una falsa señal de salud.

### Verificación

- `make version-check`, `make schema-check`, `make deps-check` y la suite web
  permanecen en verde. La suite Java queda pendiente de ejecución local por la
  ausencia de JDK/Maven en este sandbox.

## [2.75.0] — 2026-10-03

Sinónimos y fusiones de etiquetas

### Añadido

- **Vocabulario controlado para etiquetas.** El equipo puede asociar sinónimos
  normalizados a una etiqueta canónica. Las altas de hilos, las páginas, las
  búsquedas por URL y las vigilancias resuelven el alias sin duplicar contadores.
- **Fusiones seguras desde Administración.** Una fusión mueve enlaces de hilos y
  vigilancias, colapsa duplicados y conserva el slug antiguo como alias. La
  operación queda registrada en la auditoría de seguridad y solo está disponible
  para el equipo.
- **Consola de etiquetas.** Administración incorpora catálogo filtrable, alta y
  retirada de sinónimos y una confirmación explícita antes de fusionar etiquetas.

### Verificación

- La API añade V41 sin modificar migraciones históricas, y la prueba de flujo
  cubre alias, autorización, rutas antiguas, vigilancia y fusión con enlaces
  duplicados.
- La SPA mantiene 83 suites y 571 pruebas; el build queda sin warnings de
  presupuesto y la pestaña nueva usa
  la misma política de iconos y confirmaciones que el resto de la consola.
- La validación de Web Push comprueba que la clave pública VAPID corresponde
  realmente al escalar privado y limita endpoints antes de tocar la base; la
  política de dependencias se actualizó para los avisos publicados desde la
  revisión anterior sin ocultar el estado de las herramientas de build.

## [2.74.0] — 2026-10-03

Web Push y shell offline resistente

### Añadido

- **Web Push opt-in y privado.** La API guarda endpoints por cuenta en
  `push_subscriptions`, con borrado lógico, índices de entrega y una sombra
  Envers que audita propiedad y ciclo de vida sin retener las claves del
  navegador en la historia. Los endpoints autenticados de configuración,
  alta/rotación y baja no se mezclan con la caché pública.
- **Entrega estándar sin SDK externo.** VAPID ES256 y cifrado `aes128gcm`
  RFC 8291 se implementan con la criptografía del JDK. La entrega ocurre en
  una cola acotada después del commit de la notificación; un endpoint 404/410
  se revoca y un proveedor caído nunca hace fallar una respuesta del foro. La
  salida bloquea loopback y redes privadas para que una suscripción maliciosa
  no convierta la entrega en SSRF.
- **Activación desde Ajustes.** El navegador solo pide permiso después de una
  acción explícita, convierte la suscripción Push API al DTO validado y ofrece
  desactivar el dispositivo. El estado se comprueba contra el endpoint exacto
  del navegador, no contra un contador de otros dispositivos. SSE y la campana
  siguen siendo el canal de respaldo cuando Push no está configurado o el
  navegador no lo admite.
- **Service worker con avisos fuera de la pestaña.** Los eventos `push` y
  `notificationclick` muestran el aviso con destino same-origin y enfocan una
  pestaña existente o abren una nueva, sin ampliar la caché ni almacenar
  respuestas autenticadas. Si el navegador rota el endpoint, el worker lo
  reenvía al cliente autenticado para actualizarlo sin pedir permiso otra vez.

### Cambiado

- El arranque de la SPA conserva la última configuración pública conocida si
  `/api/site` no responde sin conexión; en una primera visita desconocida
  falla cerrado a modo privado y muestra el shell informativo en vez de dejar
  una pantalla vacía. La configuración se persiste solo como metadato público.
- Las variables de despliegue `SERENITY_PUSH_*` permiten habilitar VAPID sin
  escribir claves en Git; sin ellas Web Push permanece desactivado.

### Verificación

- `npm run build`, `npm test -- --runInBand` (82 suites, 567 pruebas) y
  `npm run lint` pasan en la SPA.
- La migración Flyway V40, los DTOs y las validaciones mantienen el endpoint,
  las claves P-256 y el secreto de autenticación fuera de cualquier ruta
  pública. La compilación Java queda pendiente de ejecutar en un entorno con
  JDK 21/Maven, ausente en este sandbox.

## [2.73.0] — 2026-10-03

PWA instalable y lectura pública sin conexión

### Añadido

- **Aplicación instalable.** La SPA publica un manifiesto completo, iconos
  PNG en tamaños de 192 y 512 píxeles, metadatos para iOS/Android y una
  franja de instalación que usa el prompt nativo del navegador sin añadir
  dependencias al bundle.
- **Lectura sin conexión.** Un service worker versionado conserva el shell,
  los bundles y las lecturas públicas que ya se visitaron. Las navegaciones
  y los JSON públicos usan estrategia network-first para que lo fresco gane
  siempre y vuelven a la última respuesta disponible cuando no hay red.
- **Privacidad de la caché.** Las peticiones con `Authorization` y las rutas
  privadas nunca entran en Cache Storage; notificaciones, conversaciones,
  ajustes y datos de sesión no pueden reaparecer para otra cuenta del mismo
  dispositivo. `ng serve` tampoco registra el worker para no contaminar el
  desarrollo.
- **Estado operativo visible.** La cabecera informa de desconexión, ofrece
  seguir leyendo lo ya visitado y avisa cuando hay una versión nueva lista
  para recargar. El estado de red es accesible con `aria-live` y funciona
  también en navegadores que no soportan PWA.

### Verificación

- `node --check src/sw.js` y validación JSON del manifiesto y de `angular.json`
  en verde.
- Pruebas Jest añadidas para la instalación nativa y las transiciones
  online/offline; el catálogo de iconos sigue cubriendo todas las referencias
  de las plantillas.
- Nginx sirve `sw.js` y el manifiesto con `Cache-Control: no-cache`, mientras
  los bundles con hash conservan caché inmutable.

## [2.72.0] — 2026-09-26

Recorrido estético por pantallas: conversaciones, podio, pie del mensaje, tablas de consola y móvil

Cuarto lote del recorrido pantalla a pantalla. Se vuelven a capturar las
33 vistas (todas las rutas en claro, las principales en oscuro) y 16 a
390 px con la semilla de demostración, y se corrige lo que aún desentona.

### Cambiado

- **Conversación privada (`/mensajes/:id`).** El título deja de ser una
  cabecera de tarjeta en versalitas y pasa a ser la cabecera de página que
  tienen las demás pantallas: ficha de icono, título grande y, debajo,
  quién participa con su cara; «Abandonar» a la derecha con su icono. Las
  burbujas en móvil ocupan el 88 % del ancho, la hora no se parte en tres
  líneas (`white-space: nowrap`) y el rango del autor se oculta por debajo
  de 560 px.
- **Nueva conversación (`/mensajes/nueva`).** Cabecera de página propia
  («Nueva conversación», con la nota de privacidad como subtítulo) en
  lugar de una tarjeta suelta sin título de página.
- **Clasificación.** El podio es un podio: medalla numerada 1/2/3 en
  degradado oro/plata/bronce sobre el borde superior de la ficha, franja
  del color de la medalla, el oro en el centro y algo más alto en
  escritorio (el DOM sigue en orden 1, 2, 3), avatar de 72 px para el
  primero y elevación al pasar el ratón. Antes la medalla era un icono
  gris de 24 px medio oculto tras el borde.
- **Hilo.** El pie de cada mensaje (reacciones, puntuación, «quién
  reaccionó» y acciones) se apoya en el borde inferior de la tarjeta con
  una línea de separación, como en XenForo: si la ficha del autor es más
  alta que el texto, el hueco queda entre el texto y las acciones, no
  debajo de ellas. En móvil las reacciones y su selector van en una fila,
  puntuación y «quién reaccionó» después y las acciones a la derecha en su
  propia fila.
- **Consolas.** `.table-wrap`, que la administración ya usaba en filtros e
  invitaciones sin que tuviera estilos, se define de una vez: la tabla se
  desplaza en horizontal por dentro (mínimo 40 rem) y la página no se
  ensancha; por debajo de 900 px las celdas no se apilan (una fila de
  miembro pasaba de 160 px de alto en un teléfono). Las tablas de miembros
  y de estructura del foro también van dentro. Las insignias de rango ya
  no se parten en dos líneas.

### Corregido

- **Marcadores y vigilados.** «último de piano_y_lluviahace 1 min»: entre
  el enlace al autor y la hora solo había un salto de línea, que Angular
  elimina; ahora hay un espacio (`&ngsp;`).

### Verificación

- 33 capturas de escritorio (claro y oscuro) y 16 de 390 px revisadas en
  hojas de contacto antes y después; sin errores de consola ni
  `OVERFLOW`. Re-capturadas tras los cambios: hilo (claro/oscuro/móvil),
  conversación (escritorio/móvil), nueva conversación, clasificación
  (claro/oscuro/móvil), marcadores, administración (miembros, estructura
  y automoderación en escritorio y móvil).
- `jest` completo (80 suites, 559 pruebas), `tsc` y `eslint` de los
  ficheros tocados en verde; `make check` completo antes del commit.

## [2.71.0] — 2026-09-25

Recorrido estético por pantallas: cabeceras coherentes, pie al fondo, entrada de página, ánimo, foro y perfil

Tercer lote del recorrido pantalla a pantalla. Se vuelve a capturar las 24
rutas en claro y en oscuro con la semilla de demostración, se comparan
entre sí y se corrige lo que rompe la coherencia entre páginas o deja una
pantalla a medio hacer.

### Cambiado

- **Cabeceras de página.** Novedades, Búsqueda («Contenido de …» incluido),
  Ayuda, el foro (`/c/:slug`) y el editor de hilo nuevo llevan ahora el
  icono en ficha de acento que ya tenían Miembros, Trofeos, Ajustes o
  Notificaciones; el del foro es el mismo que muestra la portada, que sale
  de `core/board-icons.ts` (compartido en vez de duplicado en la portada).
- **Pie de página.** La aplicación es una columna de la altura de la
  ventana y el contenido crece: en las páginas cortas (una bandeja con una
  conversación, una lista vacía, la nube de etiquetas) el pie queda abajo
  en vez de flotar a media pantalla con el lienzo a la vista.
- **Entrada de página.** Cada pantalla aparece con un fundido breve y un
  leve ascenso (280 ms, curva del tema); con `prefers-reduced-motion` cae al
  interruptor global.
- **Portada · «¿Cómo estás hoy?».** La escala 1–5 crece a 34 px, cada
  número lleva ya su color en el borde, se llena y se eleva con sombra
  tintada al elegirlo, y dos rótulos discretos («Muy bajo» / «Genial»)
  dicen hacia dónde va la escala.
- **Foro (`/c/:slug`).** La columna «último mensaje» muestra la cara de
  quien escribió junto a su nombre y la hora, como la portada y XenForo;
  la columna se ensancha a 158 px para que un nombre de 14 caracteres no
  se recorte.
- **Perfil.** El bloque «Información» solo lista los datos que el miembro
  comparte (género, cumpleaños, ubicación) y, si no comparte ninguno, lo
  dice en una línea en vez de mostrar tres rayas.
- **Hilo.** Aire entre «Hilos similares» y la caja de respuesta, que se
  tocaban.

### Herramientas

- **`scripts-agent-ai/ui-shots.mjs`** guarda las sesiones en el directorio
  temporal y las reutiliza entre planes mientras `GET /api/auth/me` las
  acepte: la API limita los inicios de sesión a 8 por usuario cada 15
  minutos y una tarde de capturas los agotaba (429). `CONTRIBUTING.md` lo
  recoge.

### Verificación

- 24 rutas capturadas en claro y en oscuro a 1280 px (hoja de contacto),
  más foro, portada y vigilados a 390 px, la escala de ánimo pulsada, el
  perfil sin datos, la conversación privada en claro y oscuro y el pie de
  las páginas cortas. Sin errores de consola ni `OVERFLOW`.
- `jest` completo (80 suites, 559 pruebas), `tsc` y `eslint` de los
  ficheros tocados en verde; `make check` completo antes del commit.

## [2.70.0] — 2026-09-25

Recorrido estético por pantallas: trofeos, búsqueda, foros, desplegables y móvil sin desbordes

Segundo lote del recorrido pantalla a pantalla. Tras el refresco global de
2.69.0 se entra en cada página con capturas reales en claro, oscuro y a
390 px de ancho; además de los retoques de detalle, la pasada móvil
destapó dos defectos de maquetación que la versión de escritorio ocultaba
y el capturador aprende a denunciar los desbordes por sí mismo.

### Cambiado

- **Trofeos.** Cada logro lleva una ficha de 40 px con el icono: apagada
  (fondo elevado y borde discontinuo) mientras no se ha conseguido y en
  blanco sobre degradado del acento, con sombra, cuando sí; la fila
  resalta al pasar el ratón.
- **Búsqueda.** Los resultados ganan aire (padding 0,8/1 rem), un
  degradado suave del acento al pasar el ratón, título en `--text-strong`
  y extracto en `--text-soft`, de modo que título y contexto se
  distinguen de un vistazo.
- **Foro.** El título de cada hilo del listado pasa a `--text-strong` con
  peso 650 y 1,02 rem.
- **Desplegables y casillas.** Los `select` de toda la aplicación dejan la
  flecha del sistema por un chevron propio (SVG en línea, `appearance:
  none`, hueco a la derecha) que sigue el tema; casillas y botones de
  radio toman el acento con `accent-color`. Los `select` con fondo propio
  (foro, búsqueda, `.role-select` de administración) pasan de la
  abreviatura `background` a `background-color` para no perder la flecha.
- **Menú móvil.** Los enlaces del menú desplegado usan `--text` (activo
  en acento sobre `--accent-soft`) a 1 rem: heredaban el gris claro de la
  tira oscura de escritorio y sobre el panel blanco apenas se leían.
- **Botones en móvil.** Por debajo de 640 px un rótulo largo puede
  partirse en dos líneas (`white-space: normal`, `max-width: 100%`) en
  vez de empujar la página más allá del borde.

### Corregido

- **Listado del foro a 390 px.** Contadores y último mensaje caían en la
  banda de 40 px del avatar y se pisaban entre sí; ahora se colocan
  explícitamente bajo el título, cada uno en su fila, y en escritorio
  vuelven a sus columnas.
- **Ajustes a 390 px.** El panel desbordaba 31 px la pantalla (la
  columna `1fr` tomaba el ancho mínimo de un botón largo); la rejilla pasa
  a `minmax(0, 1fr)` y la lista de secciones se convierte en una fila de
  pestañas desplazable en lugar de una columna que empujaba el formulario
  una pantalla hacia abajo.

### Herramientas

- **`scripts-agent-ai/ui-shots.mjs`** comprueba tras cada captura si el
  documento es más ancho que la ventana y, si lo es, lista los elementos
  que sobresalen (`OVERFLOW …`), contando como fallo igual que un error de
  consola. `CONTRIBUTING.md` lo recoge.

### Verificación

- 25 rutas capturadas a 390 × 844 con sesión de miembro, moderador,
  administrador y anónimo: ninguna denuncia `OVERFLOW` ni errores de
  consola; revisadas en hoja de contacto. Escritorio: trofeos, búsqueda,
  foro, administración, nuevo hilo (oscuro) y ajustes con los chevrons y
  las medallas nuevas.
- `jest` de trofeos, búsqueda, foro, administración, ajustes y el
  componente raíz (14 suites, 106 pruebas) y `eslint` de los ficheros
  tocados en verde; `make check` completo antes del commit.

## [2.69.0] — 2026-09-25

Refresco visual global: tokens, cabecera, marca, tipografía y ancho de lectura

Primer lote del recorrido estético pantalla a pantalla: lo que comparten
todas las páginas —tokens del tema, cabecera, tira de navegación, marca,
tipografía, tarjetas, botones, formularios, diálogos y pie— sube un
escalón, de modo que las 26 rutas mejoran a la vez antes de entrar en cada
una.

### Cambiado

- **Tokens.** Cuerpo de 13 px a 14 px con interlineado 1.5 y títulos más
  contundentes (h1 1.5 rem, `.page-head h1` 1.7 rem, peso 700, tracking
  negativo); `--text-strong` pasa a ser un negro-verde real (`#161c18`,
  `#e4eae6` en oscuro) en vez de un alias de `--text`. Radios 10/6/14 px,
  sombras con más aire, líneas y fondos un punto más suaves en claro y en
  oscuro; el lienzo lleva un velo verde muy tenue que cae desde la
  cabecera. Los pares de contraste de `.a11y-audit.json` no cambian de
  color, así que la auditoría AA sigue valiendo.
- **Ancho de lectura.** `--page-max: 1440px` y `--page-inline`: por
  encima de ese ancho el contenido se centra y cabecera, tira, buscador
  móvil y pie mantienen su fondo a sangre (antes solo se centraba a partir
  de 2200 px).
- **Cabecera y marca.** Fila de 60 px; la marca es una ficha verde con
  brillo y una hoja blanca (`.brand-dot` global, compartida por cabecera y
  portal de acceso) y el nombre gana cuerpo; buscador en píldora sobre
  fondo elevado que se aclara al enfocar; pestañas de la tira más legibles
  (texto claro sobre el verde oscuro, blanco al pasar) y la activa
  redondeada arriba y unida al lienzo.
- **Componentes compartidos.** Cabeceras de tarjeta más altas con el título
  en versalitas espaciadas y el icono en acento; cuerpo de tarjeta con más
  relleno; botones con radio suave, el primario se eleva al pasar con
  sombra tintada; campos con más altura; diálogos con más margen; los
  iconos de `.page-head h1` van en una ficha de acento. Pie con columnas
  más aireadas, nombre de la marca destacado y línea de crisis separada.
- **Portada.** Secciones con una pastilla verde delante del título,
  iconos de foro en acento sobre tinte (blanco sobre verde al pasar),
  filas con más aire y contadores más grandes.
- **Hilo.** Texto del mensaje a 0.98 rem con interlineado 1.65 y color
  fuerte; ficha del autor con degradado suave y nombre mayor; cabecera de
  cada mensaje separada por una línea y con el **número del mensaje
  (`#N`)** como enlace permanente al ancla `#post-<clave>`, calculado
  desde la página y el tamaño (XenForo/phpBB).
- **404.** Tarjeta centrada con el «404» en degradado verde, título fuerte
  y buscador alineado.

### Verificación

- Capturas de las 26 rutas antes y después con `ui-shots.sh` (1280 px),
  más portada, hilo, acceso y ajustes en oscuro y portada e hilo en móvil de
  390 px. Sin errores de consola.
- `make check` verde (382 tests Java, 559 Jest, auditoría 0 errores).

## [2.68.0] — 2026-09-24

Quién reaccionó: la lista de miembros detrás de cada reacción de un mensaje

Cuarta funcionalidad del ciclo «más foro», el *members who reacted* de
XenForo: los contadores de reacción de un mensaje dejan de ser cifras
mudas y se abren en una lista de quién reaccionó, con qué y cuándo.

### Añadido

- **API.** `GET /api/posts/{id}/reactions` (por clave pública o id):
  `{total, groups[{type, label, count, members[{member, reactedAt}]}]}`,
  un grupo por tipo con al menos una reacción en el orden fijo de los
  tipos y, dentro, los miembros del más reciente al más antiguo (hasta 200;
  `total` sigue diciendo cuántas hay). Público, misma visibilidad y mismo
  404 que la página del hilo (hilo oculto o mensaje en revisión); esa regla
  vive ahora en `PostVisibility`, que `locate` y esta lista comparten en
  lugar de repetirla. `PostReactorsService` carga las reacciones con sus
  miembros en una consulta (`join fetch`) y las tarjetas en lote.
  `ReactorsFlowTest` cubre el recuento por tipo, el orden, el cambio y la
  retirada de una reacción, la lista vacía y el 404; `QueryBudgetTest`
  acota la lista de doce reacciones a 6 sentencias como visitante y 8 como
  miembro (medidas: 5 y 7). `docs/API.md` actualizado.
- **Página del hilo (`/t/:id`).** Junto a la puntuación de cada mensaje con
  reacciones, un enlace discreto «Quién reaccionó» abre un diálogo
  (`app-reactors-dialog`, `role="dialog"`, foco al abrir, cierre con la
  cruz, el fondo o Escape) con pestañas «Todas (N)» y una por tipo con su
  icono y color, y una lista de filas con avatar y tarjeta de miembro al
  pasar, nombre enlazado al perfil, título, «hace…» y el icono de la
  reacción elegida; esqueleto mientras carga, texto propio si no hay nadie
  o si falla, y «Y N más» cuando la lista está recortada. El diálogo se
  carga solo al abrirse, así que la página del hilo no pide nada más.
  Iconos y etiquetas de las reacciones pasan de la página del hilo a
  `core/reaction-kinds.ts` para compartirlos. `ForumApi.postReactors` y
  el modelo `Reactors`; `reactors-dialog.component.spec.ts` (7) y un spec
  de apertura/cierre en `thread-actions.spec.ts`.

### Verificación

- API en marcha: `GET /api/posts/12/reactions` (primer mensaje del hilo 8
  de la semilla) ⇒ `total` 3, grupos «Me gusta» (2) y «Me encanta» (1) con
  sus miembros y fechas; `GET /api/posts/999/reactions` ⇒ 404.
- Capturas con `ui-shots.sh`: `/t/8` con el botón junto a la puntuación,
  el diálogo abierto en claro y en oscuro, la pestaña «Me encanta»
  filtrando y el móvil de 390 px (pulsaciones reales de `.reactors-btn` y
  `.reactors-tab`). Sin errores de consola.
- `make check` verde (382 tests Java, 559 Jest, auditoría 0 errores); `make api-surface`
  sin llamadas rotas.

## [2.67.0] — 2026-09-24

Mapa del hilo: participantes, tamaño y mensajes destacados bajo el primer mensaje

Tercera funcionalidad del ciclo «más foro», el *topic map* de Discourse:
una tira bajo el mensaje de apertura que resume la conversación de un
vistazo y se despliega en quién participa y qué mensajes destacaron, para
que un hilo largo se pueda recorrer sin leerlo entero.

### Añadido

- **API.** `GET /api/threads/{id}/summary` (por clave pública o id):
  respuestas, participantes, vistas, reacciones, apertura y última
  actividad, los seis participantes más activos con su número de mensajes
  y los tres mensajes con más reacciones con un extracto de texto plano
  (marcas de formato y HTML fuera, corte por palabra a 160 caracteres).
  Misma visibilidad y mismo 404 que la página del hilo (oculto o en
  revisión); la cuarentena no cuenta. `ThreadSummaryService` agrega en la
  base (recuento por autor, suma de reacciones, más reaccionados con su
  autor) y `ThreadSummaryController` lo sirve aparte del hilo, para que no
  cueste nada a quien no lo despliega. `ThreadSummaryFlowTest` cubre el
  recuento, el orden, el extracto y el 404; `QueryBudgetTest` acota el mapa
  de un hilo de trece autores a 8 sentencias como visitante y 10 como
  miembro (medidas: 7 y 9). `docs/API.md` actualizado.
- **Página del hilo (`/t/:id`).** Nuevo componente `app-thread-map` bajo
  el primer mensaje de la primera página, solo en hilos con dos o más
  respuestas (los cortos no piden el mapa). Tira con las cifras en
  mayúsculas pequeñas, las caras apiladas de los participantes y el botón
  «Mapa del hilo»/«Cerrar mapa» (`aria-expanded`); desplegada, dos
  columnas: «Quién participa» (avatar con tarjeta al pasar, enlace al
  perfil, mensajes, «y N más», «Abierto hace…») y «Mensajes destacados»
  (extracto en dos líneas, autor, fecha y reacciones). Pulsar un destacado
  salta al mensaje: desplazamiento y resalte si está en la página, y si no
  `GET /api/posts/{key}/location` decide la página, se carga y se resalta;
  la barra de direcciones nombra el mensaje (`#post-<clave>`) y la página
  como haría un permalink. Móvil: una columna. Si el mapa falla, el hilo
  sigue sin él. `ForumApi.threadSummary` y el modelo `ThreadSummary`;
  `thread-map.component.spec.ts` (4) y un spec de `jumpToPost` en
  `thread.component.spec.ts`.

### Verificación

- API en marcha: `GET /api/threads/8/summary` de la semilla ⇒ 3
  respuestas, 4 participantes, 3 reacciones, un destacado con 3
  reacciones; `GET /api/threads/999/summary` ⇒ 404.
- Capturas con `ui-shots.sh`: `/t/8` con la tira plegada, desplegada en
  claro y en oscuro, y en móvil de 390 px (pulsación real de `.map-strip`).
  Sin errores de consola.
- `make check` verde (381 tests Java, 551 Jest, auditoría 0 errores); `make api-surface`
  sin llamadas rotas.

## [2.66.0] — 2026-09-24

Filtros de búsqueda: foro, fecha, solo títulos y orden en la página de búsqueda y en la API

Segunda funcionalidad del ciclo «más foro»: la fila de «búsqueda avanzada»
que ofrecen XenForo y Discourse. Hasta ahora una palabra devolvía todo el
foro mezclado y por fecha; ahora se puede acotar a un foro, a un periodo y
a los títulos, y ordenar por actividad, antigüedad o respuestas.

### Añadido

- **API.** `GET /api/search?q=` acepta `category` (slug del foro), `since`
  (`day|week|month|year`), `in` (`all|titles`) y `order`
  (`newest|oldest|replies`). Un valor desconocido responde 400 con el
  motivo y un foro inexistente 404: la búsqueda nunca se ensancha en
  silencio. `SearchFilters` parsea los parámetros; `SearchSpecifications`
  construye con Criteria una sola consulta por sección (hilos por título,
  etiqueta o nombre del foro con `exists`; mensajes visibles fuera de la
  cuarentena), con los `fetch` que necesitan los mapeadores y sin ellos en
  el `count`. `ForumThreadRepository` y `PostRepository` pasan a exponer
  `JpaSpecificationExecutor`. «Solo títulos» deja vacías las secciones de
  mensajes y miembros; un filtro de foro omite la de miembros, que no
  pertenecen a ningún foro. `SearchFilterFlowTest` cubre cada filtro, su
  combinación, los rechazos y la reacción propia en resultados filtrados;
  `QueryBudgetTest` acota la búsqueda filtrada a 9 sentencias (medidas: 7).
  La búsqueda sin filtros conserva su camino y su presupuesto.
- **Página de búsqueda (`/busqueda`).** Fila de filtros bajo la caja:
  conmutador «Todo | Solo títulos», selectores de foro (agrupados como en
  la portada), fecha y orden, y «Quitar filtros» cuando hay alguno. Los
  filtros viajan en la URL (`?q=&category=&since=&in=&order=`), de modo que
  una búsqueda acotada se comparte y se rehace; cambiar un filtro repite
  la búsqueda y actualiza la dirección sin apilar historial, y el eco de
  la URL no dispara una segunda llamada. El subtítulo describe la
  búsqueda en curso («Solo en los títulos de los hilos de «Estudios y
  trabajo», último mes»). Los valores desconocidos en la URL se descartan
  en el cliente antes de enviarse. En móvil los selectores ocupan el ancho
  disponible. `ForumApi.search(query, filters)` y los tipos
  `SearchFilters`, `SearchWindow` y `SearchOrder` en los modelos; +3 specs.
  `docs/API.md` actualizado.

### Verificación

- API en marcha con la semilla: `category=estudios`, `in=titles`
  (mensajes y miembros a 0), `order=replies` (el hilo con tres respuestas
  pasa a primero), `since=week&order=oldest`, `since=decade` ⇒ 400 con
  mensaje, `category=nada` ⇒ 404.
- Capturas con `ui-shots.sh`: `/busqueda?q=estudio` en claro, la misma con
  los cuatro filtros en oscuro y la versión móvil de 390 px. Sin errores
  de consola.
- `make check` verde (379 tests Java, 546 Jest, auditoría 0 errores); `make api-surface`
  sin llamadas rotas.

## [2.65.0] — 2026-09-24

Vigilar etiquetas: aviso de cada hilo nuevo con una etiqueta seguida, botón en su ficha y lista en «Vigilados»

Primera funcionalidad nueva del ciclo «más foro», tomada de lo que ofrecen
XenForo (*watched tags*) y Discourse (*tag tracking*): además de vigilar
hilos sueltos, un miembro puede seguir una etiqueta y enterarse de cada
conversación nueva que la lleve, sin tener que volver a mirar su ficha.

### Añadido

- **Backend.** `tag_watches` (V38; miembro + etiqueta únicos, borrado en
  cascada al podar una etiqueta sin uso) con `TagWatch`, `TagWatchRepository`
  y `TagWatchService`. Endpoints: `GET /api/tags/watched` (lista del miembro
  con `useCount` y `since`), `GET|POST|DELETE /api/tags/{slug}/watch`
  (`{watching, watchers}`; el `GET` es público y responde `watching:false`
  sin sesión; `POST`/`DELETE` idempotentes, 401 sin token, 404 con etiqueta
  desconocida). Nuevo tipo de notificación `TAG_THREAD`: «*actor* abrió
  «*título*» con la etiqueta «*slug*»», una por vigilante y hilo (si el hilo
  lleva dos etiquetas vigiladas por la misma persona, avisa una sola vez),
  nunca al propio autor, tope de 200 destinatarios por hilo. Se emite al
  publicar el hilo y también al **añadir etiquetas** a un hilo ya visible;
  los hilos retenidos por la cuarentena anti-spam avisan cuando el equipo
  los aprueba (`ReplyPublisher`), nunca antes. V39 ensancha
  `notifications_aud.type` a `VARCHAR(30)`: el `ENUM` cerrado que dejó V28
  rechazaba cualquier tipo nuevo en la tabla de auditoría de Envers.
  `PublicReadEtagFilter` excluye ambas rutas del `ETag` público, porque su
  respuesta depende de quién pregunta. `TagWatchFlowTest` cubre el ciclo
  completo (vigilar, contar, notificar, retag, cuarentena, 401/404,
  idempotencia y poda). `docs/API.md` y `docs/SCHEMA.md` actualizados.
- **Ficha de etiqueta (`/etiquetas/:slug`).** Botón «Vigilar etiqueta» /
  «Vigilando» en la cabecera con cambio optimista y vuelta atrás si la API
  falla; el subtítulo cuenta a quienes la vigilan («Una persona la vigila»,
  «N personas la vigilan»). Un visitante que pulsa el botón va al inicio de
  sesión con retorno a la ficha. En móvil las filas de hilos ya no aprietan
  el título contra las cifras: las estadísticas bajan a una línea propia.
- **Vigilados (`/vigilados`).** La página pasa a llamarse «Vigilados» (menú,
  miga y título de pestaña) y estrena la tarjeta «Etiquetas vigiladas»: chips
  con el número de hilos y una «×» para dejar de vigilar sin salir de la
  página; la lista de hilos se mantiene debajo. `notification-kinds.ts`
  reconoce `TAG_THREAD` con icono de etiqueta y rótulo «Etiqueta vigilada».
- **`scripts-agent-ai/semilla-demo.py`.** Enriquece la semilla de una API en
  marcha usando solo la API pública (Python 3 estándar): conversación,
  respuestas con reacciones, cuarentena aprobada, muro, seguimiento y una
  etiqueta vigilada con su hilo nuevo. Sustituye al script volátil que vivía
  fuera del repositorio; documentado en README y CONTRIBUTING.

### Verificación

- API en marcha: `POST /api/tags/concentración/watch` ⇒
  `{"watching":true,"watchers":1}`; hilo nuevo de otro miembro con la
  etiqueta ⇒ retenido en cuarentena, sin aviso; tras
  `POST /api/moderation/quarantine/{postId}/approve` (204) la bandeja del
  vigilante muestra `TAG_THREAD` con el texto esperado;
  `GET /api/tags/watched` devuelve la etiqueta con `useCount` y `since`.
- Capturas con `ui-shots.sh`: ficha de etiqueta como vigilante, como no
  vigilante y como visitante; `/vigilados` claro y oscuro móvil;
  `/notificaciones` con los avisos nuevos; ficha en 390 px tras el arreglo
  de filas. Sin errores de consola.
- `make check` verde (378 tests Java, 543 Jest); `make api-surface` sin
  llamadas rotas.

## [2.64.0] — 2026-09-24

Bandeja de mensajes con convención de extracto, avisos de reacción legibles y pestañas de perfil con pista de desplazamiento

Cuarta parada del recorrido pantalla a pantalla: portada de escritorio,
`/etiquetas`, `/busqueda` con resultados, `/notificaciones`, `/mensajes`,
`/mensajes/:id` (existente y no encontrada), perfil propio, ajeno y como
visitante anónimo, más búsqueda, notificaciones, perfil, ajustes e hilo a
390 px (claro y oscuro).

### Corregido

- **La bandeja de mensajes nombraba dos veces a la misma persona.** Cada fila
  mostraba «piano_y_lluvia» bajo el título y de nuevo «piano_y_lluvia: …» en
  el extracto. `previewOf` sigue ahora la convención de cualquier bandeja: si
  el último mensaje es tuyo, «Tú: …»; a solas con otra persona, el extracto
  sin prefijo (ya está nombrada en la fila); solo en grupo se antepone el
  autor. Test ampliado en `ConversationsListComponent`.
- **«apuntes_y_cafe reaccionó Me gusta a tu mensaje…»** se leía a trompicones.
  `PostReactionService` compone ahora «reaccionó con «Me encanta» a tu
  mensaje en «…»» y la etiqueta de la campana pasa de «Me gusta» a
  «Reacción» (hay seis tipos). Aserción nueva sobre el texto en
  `NotificationFlowTest`.
- **La conversación no encontrada quedaba fuera de sitio**: sin migas ni
  tarjeta, con un texto que no explicaba el caso más habitual (ya no eres
  participante). Ahora conserva las migas hasta la bandeja y lo explica.

### Mejorado

- **Pestañas del perfil en móvil.** La tira desplazable cortaba justo en el
  borde de «Actividad reciente» sin indicio de que hubiera dos secciones
  más; a ≤ 600 px lleva un degradado en el borde derecho y ajuste de
  desplazamiento por pestaña (`scroll-snap`).

### Verificación

- `make check` verde. Capturas reales antes y después: bandeja de
  `paso_a_paso` (extracto sin prefijo) y de `piano_y_lluvia` («Tú: …»),
  campana de `apuntes_y_cafe` con la nueva frase, conversación inexistente
  con migas y perfil a 390 px con el degradado de las pestañas.

## [2.63.0] — 2026-09-24

Clasificación coherente con la lista, modo calma en Ajustes, migas en todas las páginas

Tercera parada del recorrido pantalla a pantalla: `/clasificacion`, `/trofeos`,
`/etiquetas/:slug`, `/conectados`, `/vigilados`, `/marcadores`, `/miembros`,
`/mensajes/nueva`, `/login`, `/register`, las cinco pestañas de `/ajustes`,
`/ayuda` a 390 px y la portada en oscuro a 390 px.

### Corregido

- **La posición anunciada en la clasificación no coincidía con la fila.** La
  franja «#3 · puesto 3 de 6» de `paso_a_paso` convivía con su fila en el
  sexto lugar de la lista: `rankOf` contaba solo a quienes tenían *más*
  puntos (ranking de competición) mientras la lista deshacía los empates «por
  orden de llegada», como promete el subtítulo. Ahora `UserRepository.
  countRankedAbove(points, id)` cuenta a los activos con más puntos **o los
  mismos puntos y un `id` menor**, y `listMembers` fija `ORDER BY prop DESC,
  id ASC` para que la lista y la posición sean la misma verdad. Test nuevo
  `BookmarkFlowTest.announcedPositionMatchesTheRowInTheLeaderboard`.
- **«Nueva conversación» te sugería a ti mismo como destinatario.** Los chips
  y el `datalist` se alimentaban del directorio de miembros sin filtrar; el
  remitente queda fuera (`NewConversationComponent`, test nuevo).
- **Reglas dobles en Ajustes.** Una fila de preferencia seguida de un bloque
  dibujaba dos líneas pegadas (su `border-bottom` y el `border-top` del
  bloque); lo mismo con la última fila dentro de un bloque. Dos reglas de
  adyacencia en `settings.component.scss` lo resuelven en claro y en oscuro.

### Añadido

- **Modo calma en Ajustes → Apariencia.** El interruptor de la hoja de la
  cabecera era la única vía para descubrirlo; ahora también vive junto al
  tema, con la misma fuente de verdad (`CalmService`) y una nota de que se
  recuerda en el navegador y no en la cuenta. Test en `SettingsComponent`.
- **Migas de pan en todas las páginas de nivel superior.** `Hilos vigilados`,
  `Marcadores`, `Clasificación`, `Trofeos`, `Novedades` y `Ayuda` carecían de
  ellas mientras `Conectados`, `Miembros` o `Etiquetas` sí las tenían; la
  cabecera de página es ahora la misma en las 26 rutas.

### Verificación

- `make check` verde (Java, Jest, ESLint, `tsc`, Rust, auditor). Capturas
  reales con `scripts-agent-ai/ui-shots.sh` antes y después de cada cambio:
  la franja de la clasificación coincide con el podio/lista; el propio
  usuario no aparece entre las sugerencias; Ajustes sin reglas dobles.

## [2.62.0] — 2026-09-24

Segunda parada del recorrido con navegador: pantallas **con datos** (hilo con respuestas y
reacciones, notificaciones de siete tipos, conversación, muro del perfil, resultados de
búsqueda y colas de moderación), en claro, oscuro y a 390 px. Dos defectos de fondo salieron
a la luz junto a los retoques visuales.

### Corregido

- **El estado del perfil mostraba palabras ajenas.** La frase entrecomillada bajo el nombre
  del miembro era el último mensaje de su muro, lo hubiera escrito quien lo hubiera escrito:
  el saludo de una visita («Me alegró leerte hoy. Un abrazo grande») se leía como si fuera
  del propio miembro. Ahora solo cuenta lo que el miembro escribe en su propio muro
  (`ProfilePostRepository.findLatestOwnStatus`, autor = dueño). `ProfilePostFlowTest`
  gana una prueba: el saludo de una visita deja el estado vacío, las palabras propias lo
  fijan y una visita posterior no lo sustituye.
- **La insignia «Mensajes» no bajaba al abrir la conversación.** Se marcaba leída en la API
  pero la cabecera seguía en «2» hasta el siguiente sondeo. `NotificationStore` gana
  `refreshConversations()` y la conversación lo llama en cuanto la marca leída (también al
  llegar un mensaje en vivo); `conversation-detail.component.spec.ts` lo comprueba.
- **Resultados de búsqueda sin foro.** El modelo del cliente prometía `categoryName` en cada
  mensaje encontrado y la API no lo enviaba, así que la línea de contexto empezaba por «·».
  `PostWithThreadDto` lleva ahora `categorySlug` y `categoryName`; las tres consultas de
  mensajes (`searchByContent`, `searchByContentAndAuthor` y la nueva `findVisibleByAuthorId`,
  antes derivada) traen hilo y foro en la misma sentencia, y los presupuestos de
  `QueryBudgetTest` (búsqueda ≤ 8/≤ 11) siguen verdes. `CategoryFlowTest` comprueba el foro
  en el resultado por palabra y en el «todo el contenido» de un miembro.
- **Menciones**: `@nombre` era un `span` decorativo. Ahora es un enlace al perfil que el
  cascarón intercepta para navegar dentro de la aplicación (clic izquierdo sin
  modificadores; Ctrl/⌘/botón central quedan para el navegador). El correo
  `ayuda@serenity.local` ya no convierte «serenity» en mención (se exige separador antes de
  la arroba). La pastilla pierde el hueco que dejaba antes del punto («@paso_a_paso .»).
- **Migas de pan**: el título del hilo se repetía entero encima del `h1` (dos líneas en
  móvil). El último tramo va en una sola línea con puntos suspensivos (`display: block`;
  `text-overflow` no recorta el texto de un `inline-flex`) y el componente ocupa su bloque.
- **Notificaciones**: la cruz de eliminar flotaba fuera de la tarjeta; ahora el `<li>` es la
  tarjeta y los dos botones comparten marco (foco visible dentro). El nombre del miembro
  va en negrita y desaparece el redundante «· por nombre» de la línea inferior
  (`splitActor`, con pruebas), salvo en los mensajes de sistema que no empiezan por él.
- **Hilo en móvil**: «Guardar» a la derecha y «Vigilar hilo» a la izquierda en la línea
  siguiente; los botones viajan juntos en `.thread-actions` y a ≤ 560 px se reparten el
  ancho.
- **Perfil**: los botones de la portada formaban una columna de anchos desiguales; ahora
  son una fila anclada a la esquina inferior derecha que salta a una segunda fila alineada
  si no caben. «No te sigue» desaparece; «Te sigue» queda como chip solo cuando es cierto.

### Añadido

- **Búsqueda con resaltado**: las palabras buscadas van en `<mark>` en títulos de hilo,
  nombres de miembro y extractos (`highlightTerms`, escapando antes de marcar; el patrón se
  construye literal). El extracto se abre poco antes de la primera coincidencia cuando esta
  cae lejos del principio (`excerptAround`), y cada mensaje encontrado muestra foro, autor
  y fecha. Migas de pan como el resto de páginas. Los resaltados corresponden a la búsqueda
  enviada, no a lo que se está tecleando.

### Verificación

- `make check` verde: API Java (dos pruebas nuevas), Jest (nueve pruebas nuevas: `splitActor`,
  `mentionNavigation`, `highlightTerms`, `excerptAround`, la insignia de mensajes, el clic
  en una mención desde el cascarón y el resaltado en la página de búsqueda), Rust, guard.
- Capturas con `scripts-agent-ai/ui-shots.sh` antes y después, con datos creados por la API
  (conversación, respuestas, reacciones, muro, denuncia, cuarentena aprobada): hilo con
  cuatro mensajes en 1280 px y 390 px, notificaciones en claro y oscuro, conversación,
  perfil propio y ajeno, búsqueda «semana» en claro y oscuro, colas de denuncias y
  cuarentena. Ninguna pantalla registró errores de consola.

## [2.61.0] — 2026-09-24

Primera parada del recorrido **con navegador de verdad**. Hasta ahora la interfaz solo se
verificaba con pruebas de componente sobre jsdom; el entorno no tenía navegador ni permiso
para instalarlo. Un Chromium sin cabeza empaquetado en npm (`@sparticuz/chromium` +
`puppeteer-core`, fuera del proyecto y de su `package.json`) lo resuelve, y la primera ronda
de capturas de las 26 rutas destapó un defecto que ninguna prueba veía.

### Corregido

- **Nadie podía abrir un hilo desde la interfaz.** En `/c/:slug/nuevo` la plantilla
  lanzaba `Cannot read properties of undefined (reading 'length')` quince veces y el
  editor no se pintaba (solo la barra «Vista previa»). Causa: la aplicación enruta con
  `withComponentInputBinding()`, que asigna a cada *entrada* del componente el parámetro
  de ruta homónimo —`undefined` si no existe—, y `content` era un `model('')`, que es una
  entrada. Ahora es un `signal('')`. `new-thread.component.spec.ts` gana una prueba que
  navega con `RouterTestingHarness` y el mismo enlace de entradas que la aplicación: falla
  con el código anterior y comprueba que el `textarea` existe y que no hay errores.
- **Tendencias de la semana** (portada): los títulos se cortaban con puntos suspensivos a
  las diez letras y el autor se montaba sobre el número de respuestas
  («EquipoSerenidad2 respuestas»). El título tiene ahora dos líneas completas y los
  números van debajo, con el autor y la hora.
- **Pie «Tu cuenta»** ofrecía «Iniciar sesión» y «Crear cuenta» con la sesión iniciada.
  Con sesión: tu perfil, ajustes, notificaciones y mensajes; sin ella: entrar, crear cuenta
  y «¿Problemas para entrar?».
- **Navegación principal** con las trece pestañas del equipo (Moderación y Admin) cortaba
  «Mensajes» a 1280 px. Entre 1180 y 1439 px las pestañas se acercan un poco y, como red,
  la tira se desplaza en horizontal sin barra en vez de recortar.
- **«¿Te apetece hablar?»** afirmaba «Alguien del foro está conectado ahora mismo» sin
  mirar. Ahora es una tarjeta como sus vecinas (cabecera con icono) y dice cuántas personas
  hay conectadas, o invita a escribir a cualquier hora si no hay nadie.
- **Cabecera de bienvenida en móvil**: los tres botones caían en una columna de anchos
  desiguales; ahora ocupan el ancho a partes iguales.
- **Franja vacía bajo las listas** (categoría, hilo, novedades, etiqueta): la barra de
  paginación se pintaba aunque hubiera una sola página. Solo aparece con dos o más, como
  ya hacían marcadores, miembros y vigilados.
- Consola de administración: «Suspender…» lleva los puntos suspensivos de las acciones
  que abren un formulario, como «Silenciar…» y «Advertir…».

### Añadido

- `scripts-agent-ai/bootstrap-browser.sh` prepara el navegador en `~/tools/ui-shots`
  (extrae él mismo las librerías NSS que el paquete solo desempaqueta en Amazon Linux) y
  `scripts-agent-ai/ui-shots.sh plan.json` captura las pantallas del plan con la sesión
  del miembro indicado (iniciada por la API y dejada en `sessionStorage` como hace la
  aplicación), el tema, el tamaño de ventana y clics previos; sale con 1 si alguna pantalla
  registró errores de consola o de página. `CONTRIBUTING.md` §Flujo de trabajo lo recoge
  como la vía de verificación visual sin navegador de escritorio.

### Verificación

- 26 rutas capturadas a 1280×900 en claro y oscuro, portada e hilo también a 390×844,
  con sesión de miembro, equipo y administración; la única con errores de JavaScript era
  el editor de hilo nuevo, y tras el arreglo ninguna. Capturas de portada, hilo, perfil,
  miembros, novedades, conectados, moderación, administración y acceso revisadas una a una;
  el resto en hoja de contactos.
- `make check` en verde: 375 pruebas Java, 524 Jest.

## [2.60.0] — 2026-09-24

Segunda pasada del recorrido por la **consola de administración** (`/admin`), la otra
prioridad de esta fase. Sus seis pestañas medidas con el contador de sentencias de Hibernate
sobre seis invitaciones, seis reglas, seis hilos borrados y seis miembros amonestados, y sus
flujos ejercitados en vivo contra la API (invitación creada, listada y retirada; regla que
bloquea, pausada y eliminada; configuración; pista de registros; permisos; exportación).

### Corregido

- **La regla de automoderación recién creada volvía sin autor.** `WordFilter` lee a quien la
  creó desde la columna de auditoría `created_by`, que Hibernate rellena al cargar, no al
  guardar, así que `POST /api/admin/word-filters` respondía `createdByUsername: null` aunque
  la lista lo mostrara bien después. El constructor conserva ahora la referencia;
  `WordFilterFlowTest` comprueba la respuesta inmediata.
- **Una lista que no llegaba se presentaba como vacía.** Si fallaba la carga de miembros,
  estructura, reglas, invitaciones, registro de seguridad o pista de registros, la consola
  enseñaba el vacío de esa tabla («Ningún miembro coincide», «No hay reglas. Mientras no
  añadas ninguna, la automoderación no revisa nada», «Todavía no hay invitaciones») tras un
  aviso fugaz. Cada sección recuerda ahora si su última carga falló y lo dice en su sitio,
  con el motivo y un «Reintentar» que repite solo esa carga (la pista de registros reanuda
  desde donde se quedó: el catálogo o las filas). El recuento de eventos del registro es una
  comodidad y, si falla, no arrastra al registro.
- **El diálogo de permisos no se cerraba con el teclado.** Escape lo cierra desde cualquier
  campo y la sombra solo lo cierra cuando se pulsa fuera de la ficha (comprobación
  `target === currentTarget` en vez de detener la propagación en la ficha, que era lo que
  marcaba `click-events-have-key-events`).

### Añadido

- **Exportar el registro de seguridad.** Botón «Exportar» en la pestaña Acceso y seguridad:
  descarga hasta 1000 eventos con los filtros vigentes (actor, tipo) como
  `serenity-audit-AAAA-MM-DD.ndjson`, el formato que la consola de auditoría técnica lee sin
  conexión. `GET /api/admin/audit/export` existía en la API desde 2.14 y no lo usaba ninguna
  pantalla. La sesión viaja en cabecera, así que el fichero se pide con `HttpClient` y se
  entrega al navegador como descarga; el botón se desactiva sin eventos y mientras exporta.
- **El filtro de eventos dice cuántos hay de cada uno.** `GET /api/admin/audit/actions`
  (también sin uso hasta ahora) alimenta el desplegable: cada tipo etiquetado muestra su
  recuento, y un código presente en el rastro sin etiqueta aparece tal cual en vez de
  quedar oculto. Ambas rutas documentadas en `docs/API.md`.
- Icono `download` en el set compartido; `shared/download.ts` (entregar un texto como
  descarga) y `features/admin/admin-audit.ts` (vocabulario del registro de seguridad y
  constructor de las opciones del filtro), extraídos del componente para que la consola no
  cruce el tope de mil líneas del auditor y la lógica pura se pruebe sin fixture.

### Pruebas

- Java: `QueryBudgetTest.theAdminConsoleCostsTheSameWhateverItsTables`: con seis filas de
  cada cosa, miembros 4, registro de seguridad 4, invitaciones 4, reglas 5, hilos borrados 3,
  ventana de cambios 3 e historial de moderación 6 sentencias; ninguna crece con la página.
  Presupuestos fijados con una de holgura (≤ 5/5/5/6/4/4/7). 375 pruebas Java.
- Jest: `admin-failures.spec.ts` (nueve pruebas: cada sección fallida se distingue de la
  vacía, reintenta solo lo suyo y la exportación descarga con los filtros y cuenta las
  líneas); `admin-members.spec.ts` gana el cierre por Escape y por sombra;
  `admin-sanctions.spec.ts` comprueba el desplegable con recuentos y códigos sin etiqueta.
  523 pruebas Jest. `ng lint` sobre la plantilla del admin queda sin avisos.

### Verificación

- API en vivo con la semilla: invitación creada (201) → listada → retirada (`revoked: true`);
  regla `casino` con `BLOCK` rechaza el mensaje con 400 y texto para el autor, pausada deja
  pasar el mensaje (que cae en la cuarentena de recién llegados, como corresponde a una
  cuenta con dos mensajes), eliminada (204); `PUT /api/admin/site` cambia y restaura el lema;
  `records/entities`, `deleted`, `changes`, ficha e historial responden; permisos efectivos
  del equipo; `audit/export` devuelve 12 líneas NDJSON; el equipo sin rol de administrador
  recibe 403 en invitaciones, reglas y registros.
- Hueco conocido: quedan 16 avisos de accesibilidad en plantillas de otras pantallas
  (`click-events-have-key-events` en diálogos de moderación, perfil e hilo; `autofocus` en
  login y buscador; `role="combobox"` sin `aria-controls`) fuera de la puerta de `ng lint`,
  que solo analiza `src/**/*.ts`. Siguiente parada.

## [2.59.0] — 2026-09-23

Segunda pasada del recorrido por el **Centro de moderación** (`/moderacion`), la prioridad
marcada para esta fase. Sus siete pestañas medidas con el contador de sentencias de Hibernate
sobre seis denuncias, seis sanciones con apelación y seis mensajes retenidos, y sus flujos
ejercitados en vivo contra la API (denuncia de mensaje, de muro y de contenido borrado
después; sanción, apelación, resolución, levantamiento e historial).

### Corregido

- **La respuesta a una denuncia recién presentada decía «contenido eliminado».** `Report`
  guarda el identificador del mensaje en una columna de solo lectura que Hibernate rellena al
  cargar, no al guardar, así que el DTO devuelto por `POST /api/reports` salía con
  `postId: 0`, sin hilo y con `contextType: ELIMINADO`, aunque la cola lo mostrara bien un
  segundo después. Los setters de la asociación mantienen ahora el identificador al día.
  `ReportQueueFlowTest` comprueba la respuesta inmediata y falla con el código anterior.
- **Cuatro colas de la consola costaban varias sentencias por fila.** Medido con seis
  elementos: denuncias 23 (denunciante, mensaje y autor por fila), apelaciones 17,
  cuarentena 17 y sanciones 11. Ahora **5, 4, 5 y 4**, sea cual sea la longitud de la
  página: las consultas de página traen con `join fetch` los miembros que cada fila nombra
  (denunciante y gestor; sancionado, emisor y levantador; apelante, asignado y sanción;
  autor e hilo del mensaje retenido) y la cola de denuncias resuelve los mensajes y las
  publicaciones de muro de toda la página en dos lecturas (`findWithRelationsByIdIn`) en vez
  de una por fila. Las fichas de autor de la cuarentena salen de una sola lectura de ajustes
  (`UserMapper.toCards`). El registro de acciones también trae a su moderador en la misma
  lectura (una por moderador distinto antes). El resumen (11 contadores, 14 sentencias) no
  cambia.

### Cambiado

- **El resumen de la consola se recupera solo.** Si los contadores no llegan al abrir la
  consola, el panel entra en estado de error con «Reintentar» (antes: un aviso fugaz y un
  hueco). Si falla un refresco posterior, conserva las últimas cifras buenas y lo dice. La
  cabecera gana un botón «Actualizar» con la hora del último dato, como en Conectados.

### Pruebas

- Java: `QueryBudgetTest.theModerationConsoleCostsTheSameWhateverItsQueues` (denuncias ≤ 7,
  registro ≤ 7, resumen ≤ 15, sanciones ≤ 6, apelaciones ≤ 6),
  `NewcomerQuarantineFlowTest.theQuarantineQueueCostsTheSameWhateverItsLength` (≤ 6 con
  seis retenidos; 17 antes), `ReportQueueFlowTest` (respuesta inmediata de la denuncia con
  `postId`, `threadId`, `HILO` y autor). `ModerationFlowTest.listsOnlineMembers` ya no
  depende de que la suite deje menos de sesenta cuentas en línea. 374 pruebas Java.
- Jest: `ModerationComponent` gana la prueba del resumen fallido (estado de error, reintento
  que repinta la rejilla, refresco fallido que conserva cifras y avisa). 513 pruebas Jest.

### Verificación

- API en vivo con la semilla: `POST /api/reports` sobre un mensaje devuelve `HILO` con título
  y autor al instante; una denuncia de muro sale como `MURO · Muro de paso_a_paso`; la
  denuncia de un mensaje borrado después sigue en la cola como `ELIMINADO` sin romperla;
  sanción de diez minutos, apelación, listado de activas, resolución de la denuncia por otro
  miembro del equipo (`handledByUsername`), levantamiento e historial con `remainingSeconds`
  a 0. Sin `ERROR` en el registro de la API.
- Pendiente conocido: `ng lint` solo pasa por los `.ts`; las plantillas acumulan quince
  avisos de accesibilidad (`click-events-have-key-events` en diálogos y otros) anteriores a
  este lote, fuera de la puerta de `make check`. Anotado para una parada propia.
- La consola se ha verificado con sus pruebas de componente; no hay navegador en el entorno
  de trabajo, así que no hay captura.

## [2.58.0] — 2026-09-23

Segunda pasada del recorrido por las dos listas personales de la cuenta, **Marcadores**
(`/marcadores`) e **Hilos vigilados** (`/vigilados`), medidas con la API en vivo y con el
contador de sentencias de Hibernate. La comprobación del aviso «NUEVO» destapó además un
defecto de moderación que no tenía que ver con ninguna pantalla.

### Corregido

- **El equipo caía en su propia cola de cuarentena.** La regla anti-spam retiene los primeros
  mensajes de una cuenta hasta que el staff ha aprobado tres; se aplicaba también al staff.
  Medido con la semilla: dos respuestas de `EquipoSerenidad` (dos mensajes aprobados) quedaban
  retenidas, no movían `replyCount` ni avisaban a los vigilantes, y la cola de moderación las
  listaba para que el propio equipo se aprobara a sí mismo. Una moderadora recién nombrada
  con poco historial habría tenido lo mismo. La regla exime ahora al staff, como ya hacían los
  filtros de palabras. `NewcomerQuarantineFlowTest.staffAreNeverHeldWhateverTheirHistory`
  falla con el código anterior.
- **Marcadores y vigilados costaban cuatro sentencias por fila.** Cada lista renderizaba sus
  hilos uno a uno (etiquetas, último mensaje visible, ficha del autor y sus ajustes por fila) y
  la consulta de marcadores, además, cargaba cada hilo aparte al no traerlo con `fetch`.
  Medido con seis hilos guardados: 29 sentencias en marcadores y 23 en vigilados; ahora 8 y 8,
  sean seis o quince, con los mismos tres lotes que ya usaban el índice de un foro y la
  búsqueda (`ThreadService.toListItems`, `TagService.tagsForThreads`,
  `LatestPostFinder.latestVisibleByThread`, `UserMapper.toCards`). De paso, la fila de
  vigilados deja de construirse a mano con una copia del DTO y toma la ficha del autor por el
  mismo camino que el resto de listados.

### Cambiado

- **Las dos listas llevan al último mensaje.** Cada fila muestra el número de respuestas bien
  concordado («1 respuesta»), quién escribió el último mensaje y su fecha como ancla directa a
  ese mensaje (`#post-<clave>`), igual que en el índice de un foro. En vigilados, la marca
  «NUEVO» es ahora un enlace a lo nuevo, con el borde de color que ya tenía, y la fecha reza
  «Ir a lo nuevo» cuando hay actividad sin leer.

### Pruebas

- Java: `QueryBudgetTest.bookmarksAndWatchedListsCostTheSameWhateverTheirLength` (seis hilos
  guardados y vigilados por un lector: ≤ 9 sentencias cada lista; 29 y 23 con el código
  anterior) y `NewcomerQuarantineFlowTest.staffAreNeverHeldWhateverTheirHistory` (una cuenta
  recién registrada y ascendida a STAFF publica directamente con umbral 2, su contador sube y
  ninguno de los mensajes retenidos es suyo). 372 pruebas Java.
- Jest: `BookmarksComponent` y `WatchedComponent` ganan una prueba de fila cada uno (autor del
  último mensaje, ancla `/t/<clave>#post-<clave>`, títulos de los enlaces, hilo sin respuestas
  sin ancla, marca «NUEVO» como enlace). 512 pruebas Jest.

### Verificación

- API en vivo con la semilla: `paso_a_paso` guarda y vigila los tres primeros hilos; una
  respuesta de `EquipoSerenidad` en el hilo 1 sale con `quarantined=false`, `pending-count`
  queda a 0 y `/api/watched` devuelve el hilo 1 primero con `hasNewActivity=true`,
  `lastPostAuthorUsername=EquipoSerenidad`, `replyCount=1` y su `lastPostKey`; `/api/bookmarks`
  trae la misma fila. Sin `ERROR` en el registro de la API.
- Las dos pantallas se han verificado con sus pruebas de componente; no hay navegador en el
  entorno de trabajo, así que no hay captura.

## [2.57.0] — 2026-09-23

Vuelta al recorrido pantalla a pantalla con la única ruta que no había tenido parada propia:
**Conectados** (`/conectados`). Medida en vivo contra la API con la semilla y con cuentas
recién registradas, y de paso una batería de valores absurdos en los parámetros de todos los
`GET` públicos, que destapó veinte respuestas 500.

### Corregido

- **Cada latido de presencia abría una revisión de auditoría de la cuenta.** `POST
  /api/presence/ping` (uno por navegación) y el refresco del sello «visto por última vez»
  del filtro de autenticación (cada cinco minutos) guardaban la entidad `ForumUser` entera,
  así que Envers escribía una fila en `users_aud` y el miembro quedaba como último editor de
  su propia cuenta (`updated_by`). Medido: tres latidos, tres revisiones nuevas. El historial
  de una cuenta en la consola de administración era, sobre todo, ruido. Ahora son dos
  `update` en sitio (`UserRepository.recordSection` y `touchLastSeen`): ni pista ni revisión,
  como ya hacía el contador de vistas de un hilo.
- **Veinte `GET` respondían 500 a un parámetro fuera de rango.** `page=2147483647` en
  cualquier listado paginado (el desplazamiento `page × size` desbordaba el `int` que
  Spring Data valida) y `limit` cero o negativo en `/api/tags`, `/api/tags/search` y
  `/api/presence/online` (`IllegalArgumentException`), todos ellos registrados además como
  incidentes técnicos ERROR causados por la propia petición del cliente. `Pagination` acota
  ahora también el número de página (`MAX_PAGE`), ofrece `firstRows(limit)` para los listados
  sin paginar y `pageSize`/`pageNumber` reutilizables; la consola de registros
  (`RecordAuditService.deleted`) calcula el desplazamiento en `long` con el mismo techo.

### Cambiado

- **Conectados es una lista viva.** Se actualiza sola cada minuto mientras la pestaña está
  visible (un fallo de fondo conserva la última lista buena, sin pasar al estado de error) y
  tiene botón «Actualizar» con la hora del último dato. Cada ficha dice cuándo se vio al
  miembro («hace 5 min»), el lector con sesión se ve marcado con «tú», y si no aparece la
  página se lo explica —presencia oculta en Ajustes → Privacidad, con enlace directo a la
  pestaña, o lista aún sin refrescar— en lugar de dejarle pensar que está rota. Cuando hay
  más conectados que filas servidas (tope 100) lo dice («y 37 miembros más»). La cabecera
  ya no está vacía antes del primer dato.
- **La portada y Conectados comparten fuente.** El widget «En línea ahora» leía
  `GET /api/members/online`, una copia propia de la regla (50 filas por recencia, sin
  totales) que podía no coincidir con la página; ahora lee `GET /api/presence/online` y
  cuenta lo que el servidor contó, no solo los avatares que caben. La ruta
  `/api/members/online` se conserva pública pero delega en `PresenceService`;
  `UserService.listOnline` se retira.

### Pruebas

- Java: `RevisionHistoryTest.presenceDoesNotWriteTheHistoryOfAnAccount` (tres latidos y un
  sello caducado no añaden revisiones ni `updated_by`; la sección y el estado en línea sí se
  escriben), `ClientErrorContractFlowTest.absurdPagingValuesAreClampedNeverA500` (dieciocho
  rutas con página máxima y tres con límites absurdos responden 200 sin incidente técnico; el
  tope de 100 filas es real), `PaginationTest` (4), `JwtAuthenticationFilterTest` ajustado al
  `update` en sitio. Ambas pruebas de flujo fallan con el código anterior (500 y revisiones
  de más). 370 pruebas Java.
- Jest: `OnlineComponent` de 3 a 9 (fichas con «visto», marca «tú», aviso de presencia oculta
  con su enlace, visitante sin aviso, «n miembros más», refresco automático que conserva la
  lista ante un fallo y se detiene al destruir la vista, botón Actualizar sin esqueleto);
  portada +1 (el contador cuenta lo del servidor). 510 pruebas Jest.

### Verificación

`make check` completo en verde. En vivo (API con semilla + `ng serve` con proxy): tres
latidos de `paso_a_paso` dejan el historial de su cuenta en 2 revisiones (antes 6) y
`updatedBy` nulo, `lastSection` y `online` correctos; los veinte `GET` que daban 500
responden 200 y el registro de la API queda sin `ERROR`; `/api/members/online` y
`/api/presence/online` devuelven la misma lista. Sin navegador real en el entorno, la
página se ha comprobado con sus pruebas de componente sobre jsdom, no con captura.

## [2.56.1] — 2026-09-23

La página del hilo resolvía a su lector **cinco veces** por petición —la página de mensajes,
la marca de lectura, la encuesta, el marcador y las comprobaciones de visibilidad hacían cada
una su `SELECT` del mismo usuario— y una encuesta costaba **una consulta por opción** más otra
para el total. La búsqueda ejecutaba dos veces la consulta de títulos. Con ocho opciones, un
hilo medía **20 consultas** a un anónimo y **29** a un miembro; ahora **12** y **18**, sea cual
sea el número de opciones. La búsqueda baja de 7/10 a 6/9. Los presupuestos quedan en pruebas.

### Cambiado

- **El lector se resuelve una vez** en `ThreadService.open`/`get` (`viewerOf`) y la entidad
  baja a cada sección: `PostService.pageOfThread(…, ForumUser)`, `WatchService.markRead`,
  `PollService.getForThread(…, ForumUser)` y el marcador, que ahora renderiza el propio
  servicio (`ThreadStores.bookmarks()`); `isStaff`/`isAuthorOrStaff` comparan sobre la
  entidad ya cargada. `ThreadController.get` deja de enriquecer el DTO a posteriori:
  `ThreadDetailDto.withBookmarked` y `BookmarkService.isBookmarked` se retiran (sin más usos).
- **El recuento de la encuesta es una consulta agrupada** (`PollVoteRepository.tallyByPollId`,
  `group by v.option.id`); el total es la suma. `PollService.toDto(Poll, ForumUser)` sustituye
  al recuento por opción; `countByPollId` y `countByOptionId` se retiran (sin más usos). La
  variante por nombre de usuario se conserva para los votos y cierres.
- **`SearchService.search` reutiliza la página de títulos** que ya lee para el total en la
  fusión con etiquetas y foros (`mergedThreadMatches(Page, …)`), en vez de repetir la consulta.

### Pruebas

- `QueryBudgetTest.aThreadWithAPollCostsTheSameWhateverItsOptions`: hilo con encuesta de ocho
  opciones y un voto, leído por un anónimo (≤ 14) y por el votante (≤ 20). Con el código
  anterior mide 20 y 29 y falla; con el nuevo, 12 y 18.
- `QueryBudgetTest.aSearchCostsTheSameWhateverItsMatches`: seis hilos y seis respuestas que
  coinciden con la palabra buscada, anónimo (≤ 8) y miembro (≤ 11); medido 6 y 9 (antes 7 y
  10).
- El presupuesto del hilo de trece autores baja para el miembro y el equipo de 20 a **17**
  (medido 15; antes 17). `PollFlowTest` sigue comprobando los votos por opción, el total y el
  voto propio con el recuento nuevo. 364 pruebas Java.

### Verificación

`scripts-agent-ai/api-build.sh`, `api-test.sh` (364/364), `api-checkstyle.sh` y `make check`
completo en verde. Las cifras «antes» se midieron con las mismas pruebas nuevas sobre el
código de 2.56.0 antes de tocarlo.

## [2.56.0] — 2026-09-23

Tercer cimiento de la Fase 7: **el foro se puede desplegar**. Hasta ahora el repositorio
tenía un perfil de producción y un jar ejecutable, pero ningún camino de ese jar a un
servidor (§7.6 del informe técnico: «No hay Dockerfile»), y un foro desplegado sin datos de
demostración no tenía forma de conseguir su primer administrador.

### Añadido

- **`deploy/`: despliegue de referencia en contenedores.** `api.Dockerfile` construye la
  API en tres etapas: dependencias de Maven a partir del pom solo (caché de capas), compilado
  y empaquetado con la imagen oficial `maven:3.9-eclipse-temurin-21` y extracción del jar por
  capas con el modo `tools` del propio Spring Boot, sobre `eclipse-temurin:21-jre-noble`
  con usuario sin privilegios, volumen `/app/data` para H2, `SPRING_PROFILES_ACTIVE=prod` y
  sonda sobre `/api/health`. `web.Dockerfile` compila la SPA con Node 22 y la sirve con
  `nginx:1.28-alpine`; la misma imagen es el proxy inverso de `/api` (un solo origen, sin
  CORS), con el flujo SSE de notificaciones sin búfer ni corte al minuto, el *upstream* en
  variable con el resolutor de Docker para arrancar aunque la API no esté aún, los bundles
  con hash cacheados un año e `index.html` nunca. `compose.yml` une los dos con el volumen
  `serenity-data`; solo `web` publica puerto y espera a que `api` esté sana. `.env.example`
  documenta las seis variables; `deploy/README.md` explica cada decisión, cómo colocarlo
  detrás de un proxy TLS y qué se ha verificado.
- **La primera cuenta de un foro vacío es la administradora** (`AuthService.register`).
  Con `seed-demo-data: false` no existe ninguna cuenta y crear tableros, cerrar el registro
  o promocionar al equipo exige una de administrador. Quien instala el foro se registra el
  primero, desde el mismo formulario que todos, y lo es; la ventana se cierra con esa
  primera fila y desde la segunda todas nacen miembros. La pista de auditoría anota
  «Cuenta creada como administradora: primera cuenta de un foro vacío». Elegido frente a una
  cuenta por variables de entorno para no dejar una contraseña en la configuración del
  servidor.
- `.dockerignore` en la raíz (el contexto de construcción) y `deploy/.env` en `.gitignore`.

### Documentación

README §«5. Despliegue en contenedores» y estructura; `docs/ARCHITECTURE.md` §«Despliegue»
nuevo; `docs/TECHNICAL-AUDIT.md` §7.6 reescrito (ya no dice que no hay Dockerfile);
`docs/ROADMAP.md` F5 con las dos filas nuevas.

### Pruebas

- `EmptyForumBootstrapTest`: un segundo contexto sobre un esquema H2 vacío y sin semilla,
  como el primer arranque de un contenedor. La primera cuenta registrada es `ADMIN` y crea
  un grupo de categorías (201); la segunda es `MEMBER` y recibe 403; la pista de auditoría
  contiene el motivo. Con el `AuthService` anterior falla («expected ADMIN but was MEMBER»).
  362 pruebas Java, Checkstyle en verde.

### Verificación

Sin Docker en el entorno, se verificó lo que no lo necesita, con los mismos valores que
reciben los contenedores: la API arranca con el perfil `prod` y **solo variables de
entorno** (`SPRING_PROFILES_ACTIVE`, `SERENITY_JWT_SECRET`, `SERENITY_PUBLIC_BASE_URL`,
`SERENITY_DB_URL` a ruta absoluta, `SERENITY_SECURITY_TRUSTEDPROXYHOPS=1`, `TZ`); 37
migraciones sobre esquema vacío, `/api/health` 200, ninguna cuenta sembrada; primer
registro `ADMIN`, segundo `MEMBER`; con un salto de confianza, dos registros con la misma
`X-Forwarded-For` aparecen como cuentas relacionadas (la API lee la IP a través del proxy).
`ng build` deja `dist/web/browser` con lo que copia `web.Dockerfile`. La plantilla de
nginx rellenada como lo hace la imagen es válida (`crossplane`); Dockerfile y compose se
analizan sin errores; las cuatro etiquetas base existen en Docker Hub. `api-build`,
`api-test` (362/362), `api-checkstyle` y el auditor `guard` en verde. **No verificado:
`docker build`, `docker compose up`, `HEALTHCHECK` y el proxy con tráfico SSE real.**

## [2.55.3] — 2026-09-22

El muro del perfil (`GET /api/members/{username}/wall`) era la última página del recorrido con
coste por fila: cada mensaje costaba sus comentarios, sus «me gusta», el del visitante, su autor y
los ajustes de la ficha, y cada comentario lo mismo otra vez. Con seis mensajes y doce
comentarios, **49 consultas** a un anónimo. Ahora cuesta **7** (8 con sesión), sea cual sea la
conversación, y el presupuesto queda fijado en una prueba.

### Cambiado

- **El muro se renderiza por página.** `ProfilePostService.render` lee en una consulta cada cosa:
  la página con sus autores (`ProfilePostRepository.findWallOf`, `join fetch` y `countQuery`
  propio), los comentarios de todos los mensajes con los suyos
  (`ProfilePostCommentRepository.findByPostIds`), los «me gusta» de los mensajes
  (`ProfilePostLikeRepository.findByPostIds`) y los de los comentarios
  (`ProfilePostCommentLikeRepository.findByCommentIds`), y las fichas de todos los autores con
  `UserService.toCards` (una lectura de ajustes). De cada lista de «me gusta», en orden de
  antigüedad, salen a la vez la tira «… le gusta esto» (cinco nombres) y si el visitante está
  entre ellos, en vez de una consulta de nombres y otra de «¿me gusta?» por mensaje y por
  comentario. Las respuestas de escribir, comentar, editar y marcar «me gusta» pasan por el mismo
  renderizador con una lista de un elemento, así que el contrato JSON no cambia.
- **El visitante se resuelve una vez** por página, no en cada mensaje (`viewer(viewerUsername)`
  se evaluaba dentro del `map`).
- Se retiran las consultas por mensaje que ya nadie usa (`findLikerUsernames` en los dos
  repositorios de «me gusta», `findByOwnerUsernameOrderByCreatedAtDescIdDesc`).

### Pruebas

- `QueryBudgetTest.aProfileWallCostsTheSameWhateverItsConversation`: un muro con seis mensajes de
  cuatro autores, dos comentarios por mensaje y «me gusta» en todos, leído por un anónimo (≤ 9) y
  por un miembro (≤ 10). Con el `ProfilePostService` anterior el anónimo mide 49 y la prueba
  falla; con el nuevo pasa. Las pruebas de flujo del muro (`ProfilePostFlowTest`,
  `WallCommentFlowTest`) siguen comprobando `likedByMe`, `likesUsernames` y los comentarios.
  361 pruebas Java, Checkstyle en verde.

### Verificación

`scripts-agent-ai/api-build.sh`, `api-test.sh` (361/361) y `api-checkstyle.sh` en verde. El lote
no toca la SPA, el módulo Rust ni los `.ps1`.

## [2.55.2] — 2026-09-22

El perfil de miembro (`GET /api/members/{username}`) era la página del recorrido que quedaba sin
revisar: **19 consultas** para un visitante anónimo y **30** para un miembro con sesión, con la
semilla. Medido con las estadísticas de Hibernate, la mitad eran evitables. Ahora cuesta **10 y
16**, y el presupuesto queda fijado en una prueba.

### Cambiado

- **Asociaciones con la fila.** Los cinco últimos hilos del perfil traen su tablero
  (`findRecentByAuthorWithCategory`), los cinco últimos mensajes su hilo
  (`findRecentByAuthorWithThread`) y los trofeos su definición (`findByUserWithDefinition`), con
  `join fetch` en la misma consulta. Antes cada tablero, hilo y definición distintos costaban una
  lectura perezosa aparte; el recuento de puntos del ranking usa la misma consulta de trofeos.
- **El visitante se resuelve una vez.** Las cuatro preguntas sociales del perfil (¿le sigo?, ¿me
  sigue?, ¿lo ignoro?, recuentos de seguidores y seguidos) buscaban de nuevo por nombre a los dos
  miembros en cada una: once `findByUsername` por petición. `FollowService` gana variantes por
  entidad, `IgnoreService.isIgnoring(viewerId, username)` usa el id que el principal ya trae
  (`AuditActors.currentOrNull()`) y `UserService.getProfile` reutiliza la fila del visitante que ya
  había leído.
- **Los ajustes del miembro se leen una vez** para la ficha, la presencia («viendo …») y la
  portada (`SettingsService.coverStyleOf(UserSettings)` estático, como `isOnlineVisible`), en vez
  de tres veces.
- **El estado del muro sin recuento.** El último mensaje del muro salía de una `Page` que añadía
  un `count(*)` de todo el muro que nada muestra; `findLatestByOwnerId` devuelve una lista.

### Pruebas

- `QueryBudgetTest.aMemberProfileCostsTheSameWhateverItsActivity`: un miembro con cinco hilos en
  dos tableros, cinco respuestas y un mensaje en el muro, leído por un anónimo (≤ 11), por otro
  miembro (≤ 17) y por sí mismo (≤ 13). Con el `UserService` anterior el anónimo mide 19 y la
  prueba falla; con el nuevo pasa. 360 pruebas Java, Checkstyle en verde.

## [2.55.1] — 2026-09-22

**GitHub Actions queda en pausa** a petición del propietario. La cuenta tiene la facturación de
Actions bloqueada y cada push dejaba una ejecución roja al nacer que no decía nada del código.
Los tres flujos conservan todos sus trabajos, pero ya solo se lanzan a mano.

### Cambiado

- `ci.yml`, `deps-cache.yml` y `release.yml`: el bloque `on:` se reduce a `workflow_dispatch`.
  Los disparadores originales (`push` a cualquier rama y `pull_request`; `paths` del pom;
  `push` a `main`) quedan comentados en la cabecera de cada fichero con la fecha y el motivo,
  de modo que reactivar la CI es restaurar cinco líneas. Ningún trabajo se borra ni se
  degrada; lanzado a mano, `ci.yml` verifica todo (sin `before` ni PR, `cambios.sh` cae en
  «ante la duda, todo») y `release.yml` etiqueta, publica y construye el instalador `.exe`.
- README: la insignia de la CI (que decía «failing» por una causa ajena al código) se
  sustituye por una que apunta a «Calidad y CI», donde se explica la pausa y que **la puerta de
  calidad es `make check`** (o `scripts\check.ps1`) antes de cada push, con el resultado anotado
  en el CHANGELOG. `CONTRIBUTING.md` deja de recomendar exigir estados mientras dure la pausa.

### Documentación

- **ADR 0009** «GitHub Actions en pausa: la puerta de calidad es local»: contexto (la
  anotación de facturación observada en todas las ramas y commits), la decisión de dejar
  `workflow_dispatch` en vez de borrar los flujos o apagarlos desde la interfaz (sin rastro y
  sin permiso de administración), lo que sustituye a cada estado y cómo se vuelve. Los ADR 0004
  y 0005 lo referencian; `docs/ARCHITECTURE.md` §CI/CD y `docs/TECHNICAL-AUDIT.md` §9.0
  actualizados.

### Verificación

- Los tres YAML se analizan y su único disparador es `workflow_dispatch`. No es posible
  observar desde aquí que la interfaz de GitHub deje de crear ejecuciones en el próximo push
  (es consecuencia directa del `on:`), ni desactivar los flujos por API: el token de este
  agente no tiene permiso de administración (`HTTP 403`), y por eso la pausa vive en el
  repositorio. `make check` en verde antes de empujar.

## [2.55.0] — 2026-09-22

La aplicación de escritorio de la auditoría técnica se **instala en Windows con un `.exe`**
profesional que lleva el runtime Java dentro: quien la usa no necesita JDK, Maven ni saber qué es
un JAR. Está hecho solo con herramientas del propio JDK (`jlink` + `jpackage`) y WiX 3, sin añadir
ninguna dependencia al proyecto, y lo genera la propia release en un runner Windows.

### Añadido

- **`scripts/audit-desktop-installer.ps1`**: compila con Maven, recorta un runtime con `jlink`
  (solo `java.base`, `java.desktop`, `java.net.http`, `jdk.crypto.ec` para TLS 1.3 y
  `jdk.localedata` con `es`/`en`; ~60 MB en vez de ~300) y llama a `jpackage --type exe` con
  nombre «Serenity Auditoria», la versión del proyecto, icono, licencia AGPL, entrada del menú
  Inicio (grupo «Serenity»), pregunta de acceso directo, elección de carpeta, enlace de ayuda y
  **UUID de actualización fijo** (`7e2f3a1c-5b8d-4c6e-9f0a-2d4b6c8e0a13`) para que instalar una
  versión nueva sustituya a la anterior. `-Tipo app-image` produce solo la carpeta (sin WiX) y
  `-Tipo msi` el MSI desnudo. Escribe el SHA-256 al lado del fichero. Comprueba `java`, `jlink`,
  `jpackage` (JDK ≥ 21) y `candle.exe` antes de empezar y explica qué falta.
- **Trabajo `instalador-windows` en `release.yml`** (`windows-latest`, Temurin 21, WiX 3 del
  runner): ejecuta ese mismo script tras publicar la release y sube `Serenity Auditoria-<v>.exe`
  y su `.sha256` como activos de la release y como artefacto del flujo.
- **`scripts-agent-ai/audit-desktop-package.sh`** (`make audit-desktop-package`): la mitad
  portátil de la cadena para Linux/macOS y la CI —JAR (por Maven si lo hay; si no, con
  `java.util.jar` sobre las clases compiladas), el mismo runtime de `jlink`, lanzadores
  `serenity-auditoria` y `.cmd`, y una imagen `jpackage --type app-image` con las opciones base
  del instalador, arrancada con `--help` como prueba—. El trabajo `escritorio` de la CI la
  ejecuta en cada push con un JDK completo de `setup-java`; una opción de `jpackage` inválida
  (por ejemplo `--license-file` con `app-image`, que se detectó así) rompe ahí y no en el runner
  Windows.
- **Icono de la aplicación** (`desktop/packaging/icon.ico` con 7 tamaños 16–256 px en PNG, e
  `icon.png`), dibujado con Java2D por `desktop/packaging/IconMaker.java` —un histograma apilado
  con los colores de nivel del tema—. La ventana y el diálogo de entrada lo usan como icono de
  ventana (`Theme.appIcon()`, recurso en el classpath).

### Documentación

- `technical-audit-rs/README.md`: sección «Instalar la aplicación de escritorio (Windows,
  `.exe`)» con la tabla de la cadena, requisitos (JDK 21 completo, Maven, WiX 3), el porqué de
  que el `.exe` no salga de Linux, el punto de firma con `signtool` y cómo regenerar el icono.
  README raíz y `docs/TECHNICAL-AUDIT.md` §2.8 enlazan.

### Verificación

- En este entorno Linux se ha ejecutado la cadena entera salvo el paso final de WiX, que solo
  existe en Windows: `jlink` con un JDK Temurin 21.0.3 completo (runtime de 59 MB con los 8
  módulos esperados), `jpackage --type app-image` con las mismas opciones que el `.exe`, y la
  imagen resultante arrancada en modo `--screenshot` **contra el servicio audit-rs real** (320
  incidentes y 480 métricas ingeridos), con las cuatro capturas correctas. `jpackage --type exe`,
  el MSI de WiX y el trabajo `instalador-windows` **no se han podido ejecutar** aquí: el primero
  requiere Windows y la CI de GitHub del repositorio está detenida por facturación de la cuenta
  (todos los trabajos, también los anteriores, mueren al arrancar). **28 pruebas JUnit** (3
  nuevas en `AppIconTest`: recurso en el classpath a 256 px con alfa, idéntico al de `packaging/`,
  y el `.ico` con sus 7 entradas PNG bien delimitadas), Checkstyle y `make check` en verde.
- El instalador **no va firmado** (decisión: sin certificado Authenticode por ahora); SmartScreen
  avisará de editor desconocido la primera vez.

## [2.54.0] — 2026-09-22

El módulo externo de auditoría técnica gana una **aplicación gráfica de escritorio**
(`technical-audit-rs/desktop/`): una ventana nativa que hace lo que la consola web, contra el mismo
servicio y las mismas rutas. La consola web se conserva. Es Java 21 + Swing **sin ninguna
dependencia**: solo `java.desktop`, `java.net.http` y un JSON propio; Java porque el equipo ya lo
tiene y el JDK trae el kit de ventanas, y no Rust porque un kit de ventanas en Rust exige crates,
que este módulo no admite.

### Añadido

- **Ventana de escritorio** (`com.serenity.audit.desktop`, 19 clases, Nimbus con la paleta de la
  consola web y la TUI). Diálogo de entrada que comprueba `/health` antes de `/api/login`, para
  distinguir «no hay servicio» de «contraseña incorrecta».
- **Explorador**: barra de consulta con la sintaxis del servidor (ayuda en «sintaxis», `Enter`
  busca, error `400` mostrado en su sitio), seis intervalos rápidos y absoluto (clic en una barra
  del histograma), histograma apilado por nivel pintado con Java2D, píldoras de cláusula que se
  quitan una a una, facetas con barra de proporción (clic filtra, Alt+clic excluye), tabla con color
  por nivel y familia de estado HTTP y resueltos atenuados, paginación de 100, detalle con pestañas
  **Campos** (cada campo con «filtrar»), **JSON** (copiable) y **Relacionados** (misma petición y
  misma fuente a ±5 min, con salto a cada uno), «Resolver», «Resolver coincidentes» con confirmación,
  «Exportar CSV» a fichero, «Guardar vista» y las vistas guardadas en el lateral —la codificación
  del intervalo es la de la consola web, así que una vista guardada desde el navegador se abre igual
  aquí—, y conmutador «En vivo» (cada 10 s, conserva la selección).
- **Métricas**: tarjeta por métrica con el último valor escalado (`MiB`, `s`, `h`) y su antigüedad,
  y la serie de la elegida con área, mínimo/máximo del eje «redondos» y etiqueta del último valor.
- **Modo sin pantalla** (`--screenshot dir` con `SERENITY_AUDIT_PASSWORD`): entra al servicio, hace
  las consultas y vuelca cuatro PNG de 1400×900 pintados con el mismo código que la ventana. Es la
  forma de verificar la interfaz en un servidor por SSH o en la CI.
- La red va en un hilo propio (`Async`) y vuelve al hilo de Swing; la ventana no se congela. Un
  `401` a mitad de sesión se distingue (`SessionExpired`) del resto de errores.
- Scripts `scripts-agent-ai/audit-desktop-{build,test,lint,run}.sh` (javac y consola JUnit del
  bundle offline, sin Maven), objetivos `make audit-desktop-*` (lint y test entran en `make check`),
  `scripts/audit-desktop-*.ps1` con un `desktop/pom.xml` para Maven en Windows (mismas opciones de
  compilación, mismo Checkstyle), y el trabajo `escritorio` en la CI, que publica las capturas como
  artefacto.

### Verificación

- **25 pruebas JUnit 5** en headless: JSON (formas del servicio, escapes, errores con mensaje,
  ida y vuelta), intervalos y formato, el cliente contra un servidor HTTP falso escrito sobre
  `ServerSocket` (login y `Bearer`, `401` de credenciales frente a sesión caducada, codificación
  de la consulta, `400` con explicación, `409` al resolver dos veces, vistas con nombre repetido y
  borrado, CSV, métricas, servicio inalcanzable) y el **renderizado real** de las cuatro pantallas
  (tamaño, más de 60 colores distintos, presencia del rojo de ERROR, el ámbar de WARN y el acento,
  y que la captura consultó al servicio). Checkstyle con las reglas de la API, sin avisos;
  `javac -Xlint:all -Werror`.
- Comprobado en ejecución contra el binario `audit-rs` real con 481 incidentes y 360 métricas:
  entrada, búsqueda de 24 h, consulta `level:error,warn status:>=400` (193 resultados, píldoras,
  facetas y histograma coherentes con la consola web), relacionados por correlación y métricas
  con serie; las capturas resultantes se revisaron una a una. No hay escritorio en el entorno de
  trabajo: la verificación visual es de las imágenes que pinta la propia aplicación en headless,
  no de una ventana abierta.

## [2.53.0] — 2026-09-22

El módulo externo de auditoría técnica (`technical-audit-rs`) gana una **consola web de
exploración** al estilo de Kibana, servida por el mismo binario y sin una sola dependencia nueva:
barra de consulta con lenguaje propio, histograma por intervalo, facetas, detalle con correlación,
exportación y vistas guardadas. La versión del módulo pasa a la 0.2.0 y su esquema a la 2.

### Añadido

- **Consola web en `/`** (`src/console/`: un HTML, un CSS y un JS embebidos con `include_str!`).
  Se sirve sin sesión y no contiene datos; todo lo que pinta lo pide a `/api/*` con la sesión de
  operador. `Content-Security-Policy` estricta (`default-src 'none'`, sin script en línea,
  `frame-ancestors 'none'`). Estado en la URL (`#q=…&range=…&id=…`), refresco automático, atajos
  (`/`, `Esc`, `j`/`k`), diálogos propios y tema oscuro coherente con la TUI.
- **Lenguaje de consulta** (`src/query.rs`), analizado en el servidor: `level:ERROR,WARN`,
  `source:api`, `host:`, `actor:`, `method:`, `path:/api/threads*` (comodín `*`),
  `status:5xx|>=400|500..504`, `corr:`, `id:`, `is:open|resolved`, `-término` (negación) y texto
  libre con comillas. Los errores devuelven `400` con la posición y los valores válidos. Cada
  cláusula tiene un texto canónico que se vuelve a leer igual: es lo que permite quitar una píldora
  y reconstruir la barra sin duplicar el analizador en JavaScript.
- **`GET /api/search`**: lista paginada, histograma por nivel (`bucket=auto` elige unas 60
  barras), facetas (`facets=level,source,status,host` por defecto) y cláusulas interpretadas,
  calculados **bajo el mismo cerrojo** para que la gráfica sume lo que la lista enseña.
- **`GET /api/search/export`**: el filtro en CSV (hasta 1 000 filas) con las celdas que empiezan
  por `=`, `+`, `-`, `@` neutralizadas contra inyección de fórmulas.
- **`POST /api/search/resolve`**: resuelve lo abierto que cumple el filtro, firmado por la sesión.
- **`GET /api/incidents/{id}/related`**: la misma petición (`correlation_id`) y la misma fuente a
  ±`radius` segundos, sin repetir el propio incidente.
- **Vistas guardadas** (`GET|POST /api/views`, `DELETE /api/views/{id}`): consulta + intervalo con
  nombre único sin distinguir mayúsculas, compartidas entre operadores. La consulta se valida al
  guardar; el nombre repetido es `409`. **Migración 2** del esquema del módulo (tabla
  `saved_view`); una base en la versión 1 recibe solo ese paso, con prueba que lo demuestra.
- **`GET /api/metrics/latest`** (última muestra de cada métrica) y **`GET /api/whoami`**.
- En el almacén: `histogram`, `facet`, `resolve_matching`, `related`, `metric_latest` y las vistas.
  La negación de un campo que admite `NULL` conserva las filas sin valor (`host IS NULL OR NOT …`):
  «todo menos el host a» incluye lo que no tiene host, cosa que el `NOT` de SQL a secas pierde.

### Verificación

- 42 pruebas nuevas en el módulo (303 de librería + 7 de integración): analizador, SQL de cláusulas
  y negaciones, facetas, histograma bajo filtro, relacionados, vistas, CSV, rutas y códigos de
  estado (`400`/`401`/`404`/`405`/`409`), y que la página no lleve script en línea ni datos.
- Comprobado en ejecución contra el binario con 481 incidentes y 360 métricas sembrados: los totales
  de las facetas cuadran con los de la búsqueda filtrada (`-host:api-2` = total − faceta), la
  migración 1→2 se aplica al arrancar, y un recorrido de la interfaz con jsdom (acceso, búsqueda,
  facetas, negación con Alt+clic, píldoras, error de sintaxis, detalle, resolver, vista guardada,
  exportar, métricas, salir) pasa entero. Sin navegador real en el entorno de trabajo, no hay
  captura de pantalla.

## [2.52.0] — 2026-09-22

Revisión de rendimiento medida con el registro SQL de Hibernate sobre la semilla: las páginas más
visitadas cuestan ahora un número de consultas que no crece con las filas que muestran, y leer un
hilo deja de reescribir su fila.

### Corregido

- **Leer un hilo ya no lo edita.** La primera visita sumaba la vista sobre la entidad y dejaba que
  el volcado la guardara entera: cada lectura nueva estampaba al lector como último editor del hilo
  (`updated_by`) y abría una revisión de auditoría (`forum_threads_aud`) sin cambio real. Ahora el
  contador se incrementa con una única actualización atómica (`update … set view_count =
  view_count + 1`), que además no pierde incrementos entre dos lectores simultáneos. La respuesta
  sigue devolviendo la cifra que el lector acaba de producir.

### Cambiado

- **Índice del foro en seis consultas** (antes cuatro por tablero: 32 con la semilla). El hilo más
  reciente de cada tablero se resuelve en una consulta agrupada (`findLatestPerCategory`), sus
  últimos mensajes visibles en otra (`LatestPostFinder.latestVisibleByThread`, que ya existía para
  los listados), y los tableros de todos los grupos se cargan de una vez. El contador «hilos nuevos»
  de un miembro solo consulta cuando el tablero tiene actividad posterior a su visita; un tablero
  leído después de su último mensaje ya no cuesta nada.
- **Fichas de miembro por lotes.** `MemberCardDto` leía los ajustes de privacidad de cada miembro
  con una consulta propia: una página de quince mensajes eran quince consultas, el directorio tantas
  como miembros. `SettingsService.readAll` y `UserMapper.toCards` cargan los ajustes de todo un
  listado en una consulta; la página del hilo, los listados de hilos, «Novedades», el directorio,
  la búsqueda y «Conectados» pasan por ahí. La regla de visibilidad (`isOnlineVisible`,
  `signatureOf`) se comparte en su forma estática, sin duplicarla.
- **Autores con la página.** Los listados de hilos por tablero, la búsqueda por título y la página
  de mensajes de un hilo traen al autor en la misma consulta (`join fetch`) con `countQuery`
  explícito; las etiquetas de un hilo y de un listado traen la etiqueta en el mismo `join`; el
  feed de «Novedades» trae también la categoría del hilo.
- **Una lectura menos por hilo.** El estado «vigilado» y la marca de lectura del hilo salían de dos
  consultas sobre la misma fila (`existsBy…` + `findBy…`); `WatchService.markRead` devuelve ahora
  si el miembro vigila el hilo y la segunda consulta desaparece con el método `isWatching`.

Medido con la semilla (anónimo → miembro): `/api/threads/5` 18→12 (29→20), `/api/categories`
32→6 (→9), `/api/whats-new` 24→5 (→8), `/api/categories/desahogo/threads` 10→8,
`/api/members?sort=points` 8→3, `/api/search?q=cafe` 19→16.

### Pruebas

- `QueryBudgetTest` (4 pruebas nuevas) fija el presupuesto de consultas de cada página con las
  estadísticas de Hibernate (`generate_statistics` solo en el perfil `test`): un hilo con trece
  autores, el índice con cuatro tableros añadidos, los listados con seis autores y la lectura de
  un hilo sin actualización de entidad ni fila de auditoría. Las cuatro fallan con el código
  anterior (24, 36, 15 consultas y una revisión) y pasan con el nuevo.
- README: cifras de las suites actualizadas (359 pruebas Java, 503 Jest en 77 suites).

## [2.51.0] — 2026-09-22

Las dos consolas del equipo pierden una aspereza cada una y el distintivo nuevo cierra su
círculo.

### Cambiado

- **La pestaña activa de `/moderacion` y `/admin` vive en la dirección** (`?pestana=denuncias`,
  `?pestana=seguridad`…, con slugs en castellano como el resto de rutas). Un refresco, el botón
  atrás o un enlace pegado a un compañero abren la pestaña exacta en vez del resumen; la
  pestaña por defecto no ensucia la URL (`replaceUrl`, `merge` para no perder `?miembro=`). Una
  pestaña desconocida cae en la de siempre.
- **El distintivo «Moderación» lleva a la cola**: cuando hay trabajo pendiente el enlace apunta a
  `?pestana=denuncias`; sin nada pendiente, al resumen.
- **El veredicto actualiza el distintivo al instante.** La consola ya recargaba su resumen tras
  cada denuncia cerrada, aprobación de cuarentena o apelación; ahora ese resumen escribe también
  el contador del enlace de navegación, sin esperar al siguiente sondeo de 30 s.

### Pruebas

- Jest: registro de moderación +2 (pestaña desde la URL y reescritura; pestaña desconocida),
  consola de moderación +1 (el resumen escribe el distintivo), admin +2 (pestaña desde la URL
  con su carga perezosa; desconocida). Los specs de moderación proveen `NotificationStore`.

## [2.50.0] — 2026-09-22

Terminado el recorrido por las rutas, vuelta a lo que el usuario pidió priorizar: que la
moderación funcione sin esfuerzo y que el hilo —el corazón del foro— no tenga aristas.

### Añadido

- **Distintivo de la cola de moderación en la navegación.** El equipo no tenía forma de saber
  que había denuncias, apelaciones o mensajes retenidos sin entrar en la consola. Nuevo
  `GET /api/moderation/pending-count` (`{count}`, mismo permiso `moderation.audit` que el
  panel; 403 para miembros) que `NotificationStore` sondea junto a los contadores de la
  campana **solo si la sesión es de staff**: el enlace «Moderación» lleva el número (con
  `aria-label` «n pendientes de revisar», «99+» pasado el centenar), y un fallo conserva el
  último valor en lugar de parpadear.

### Corregido

- **El diálogo de fijar/cerrar hilo describía la pareja de banderas, no el cambio.** Al
  cerrar un hilo la confirmación decía «Fijar hilo» o «Dejar de fijar»; ahora describe la
  bandera que cambia («Cerrar hilo — no admitirá más respuestas hasta que se reabra»,
  «Reabrir hilo», «Fijar hilo», «Dejar de fijar el hilo — volverá a ordenarse por su última
  respuesta»).
- **Citar un mensaje que ya citaba producía una escalera.** `quotePost` descarta las líneas
  `>` del mensaje citado (y su cabecera «escribió:») como hacen los foros clásicos, colapsa
  los saltos triples, y si el lector ya tenía un borrador la cita se añade después en vez de
  pisarlo.

### Pruebas

- Java: `QuarantineOverviewFlowTest` comprueba que `pending-count` cuadra con el panel y es
  403 para un miembro. Jest: `NotificationStore` +1 (el staff sondea la cola; el miembro no; el
  fallo conserva el valor), cascarón +badge, hilo +2 (diálogo por bandera; cita sin escalera y
  tras borrador). Los stubs del cascarón ganan `mySanction` y los distintivos del store.

## [2.49.0] — 2026-09-22

Última parada del recorrido por las 26 rutas: **ajustes** (`/ajustes`), **inicio**, **404** y la
cabecera de **búsqueda**. Y un defecto del hilo que quedó anotado en la primera pasada: el
contador de vistas.

### Corregido

- **Las vistas de un hilo contaban peticiones, no lectores.** Cada página de la misma lectura,
  cada refresco y cada sondeo del aviso «hay respuestas nuevas» (uno por minuto y pestaña
  abierta) sumaban una vista, así que la cifra bajo el título y el orden «más vistos» medían
  tráfico. Ahora `GET /api/threads/{id}` cuenta **una vista por lector y media hora** (la cuenta
  con sesión; la dirección del cliente sin ella, con el mismo `ClientIp` que ya respeta los
  proxies declarados), con su propia ventana deslizante en memoria (`ThreadViewCounter`, aparte
  del limitador de autenticación para que una ráfaga de lecturas no desaloje ventanas de login).
  Las lecturas internas tras una acción de moderación (renombrar, mover) ya no cuentan
  (`ThreadService.open` frente a `get`). Medido en vivo: 7→8 en la primera petición y plano
  en las siguientes.
- **Ajustes se tragaba el motivo del servidor.** El API responde con detalle («La contraseña
  actual no es correcta», «La fecha de nacimiento no puede estar en el futuro», «bio: no puede
  superar los 500 caracteres», «El código no coincide; comprueba la hora…») y la página lo
  sustituía por textos genéricos. Ahora todos los avisos de error de ajustes —y el de guardar
  perfil desde la ficha— pasan por `problemMessage`. Guardar el perfil refresca la cuenta en el
  almacén (`AuthStore.updateUser`) —el popup y la firma bajo los mensajes ya no se quedaban con
  el valor viejo hasta el siguiente foco—, bloquea el botón mientras envía, muestra el contador
  «n / 500» de la biografía y el selector de fecha no ofrece días futuros (`max`). La lista de
  ignorados tolera un fallo sin romper la pestaña.

### Cambiado

- **404** con buscador (envía a `/busqueda?q=`) y atajos a Novedades, Miembros y Ayuda, además
  de la vuelta al foro. Suite nueva (3 pruebas).
- **Inicio**: esqueletos en lugar de «Cargando el foro…»; los widgets de la barra lateral
  (estadísticas, conectados, tendencias, etiquetas, cumpleaños, ánimo) toleran un fallo sin
  error de consola: se quedan vacíos.
- **Búsqueda**: cabecera `.page-head` con subtítulo (la clase `page-sub` no tenía estilo).
  Con esto solo el hilo conserva `.page-title`, que allí es la cabecera del propio hilo.

### Pruebas

- Java: `ThreadViewCountFlowTest` (mismo lector varias páginas y refrescos = 1; invitado +1;
  otro miembro +1; renombrar por staff no suma). Jest: ajustes 10→12, 404 +3.

## [2.48.0] — 2026-09-22

Decimosexta parada: **trofeos** (`/trofeos`), **clasificación** (`/clasificacion`), **ayuda**
(`/ayuda`) y la cabecera de **novedades**. Páginas de lectura, sin defectos de datos, pero con
copias a mano del servidor y sin nada que le hablara al lector de sí mismo.

### Añadido

- **`GET /api/trophies/titles`**: la escalera de títulos (`{title, requiredPoints}`) en orden
  ascendente, leída del mismo `MemberTitle` que resuelve el título de cada cuenta. La página de
  trofeos tenía los seis peldaños escritos a mano en la plantilla; ahora los pinta desde el API
  (si la petición falla, la tira no aparece, el catálogo sí). Lectura anónima, con ETag como el
  resto de `/api/trophies`.
- **La página de trofeos habla del lector.** Con sesión: tarjeta con el título actual, los
  puntos, «n de 10 trofeos» y el puesto; los trofeos ya conseguidos se marcan con su fecha
  («Conseguido hace 2 días»); en la escalera, los peldaños alcanzados se distinguen y el actual
  lleva `aria-current`. El catálogo se agrupa en «Por participar» y «Por ayudar» en vez de una
  lista plana de diez filas. Un visitante no genera ninguna petición extra.
- **Clasificación**: la fila propia queda resaltada (`aria-current`), enlace a «Cómo se ganan los
  puntos», estado vacío cuando aún no hay puntos, y el pie corrige una explicación inexacta
  («cada mensaje suma puntos»: los puntos los dan los trofeos, que se desbloquean por hitos).
  El mismo texto se corrige en la tarjeta «Sobre los trofeos» de la ayuda.

### Cambiado

- Cabeceras `.page-head` con subtítulo en trofeos, clasificación, ayuda y novedades (quedan
  `.page-title` solo el hilo y la búsqueda, que tienen cabecera propia); esqueletos de carga en
  trofeos y clasificación en lugar de «Cargando…». Los enlaces externos de la ayuda (líneas y
  directorio internacional) abren en pestaña nueva con `rel="noopener"`, para no sacar de la
  página a quien está en crisis.
- README: 29 controladores y 156 endpoints (71 `GET`); `docs/API.md` documenta la nueva ruta y
  describe `/trophies` como es (no había «tiers» ni «progresos» en la respuesta).

### Pruebas

- Java: `CategoryFlowTest` cubre la escalera. Jest: la suite de trofeos se rehace (5 pruebas:
  agrupación y escalera del servidor, visitante sin peticiones, progreso propio con fechas y
  peldaño actual, métricas, fallo con y sin escalera) y la clasificación gana la fila propia.

## [2.47.0] — 2026-09-22

Decimoquinta parada: las tres listas pequeñas de hilos, **etiquetas** (`/etiquetas`,
`/etiquetas/:slug`), **marcadores** (`/marcadores`) e **hilos vigilados** (`/vigilados`).

### Corregido

- **Etiqueta inexistente.** `GET /api/tags/{slug}/threads` devolvía 200 con página vacía para un
  slug desconocido (la ficha ya daba 404) y la pantalla anunciaba «Nadie ha usado esta etiqueta
  todavía» bajo un título `#slug`. El listado responde ahora 404 como la ficha (prueba en
  `TagFlowTest`) y la pantalla distingue ese 404 de un fallo de red: «Esta etiqueta no existe»
  con vuelta a la nube. Un fallo de la ficha que no sea 404 sigue sin ocultar los hilos.
- **Marcadores y vigilados recortaban en 15 sin decirlo.** Ambas pantallas pedían la primera
  página y no ofrecían paginador: el decimosexto hilo guardado o vigilado no existía para su
  dueño. Ahora paginan de 15 en 15 con el paginador común; quitar el último marcador de una
  página posterior vuelve a la anterior, y pedir una página más allá de la última (también en
  la etiqueta) vuelve a la última real.
- **La nube de etiquetas confundía un fallo de red con un foro sin etiquetas**: «Todavía no hay
  etiquetas» aparecía cuando la petición fallaba (y una prueba lo exigía). Ahora hay estado de
  error con «Reintentar», y el vacío se reserva a la respuesta vacía de verdad.
- **Concordancia del `detail` de 404.** `NotFoundException(resource, id)` componía «Etiqueta no
  encontrado», «Conversación no encontrado», «Denuncia no encontrado»…, y ese texto llega tal
  cual a la pantalla desde 2.46.0. El participio concuerda ahora con el sustantivo por su
  terminación (-a, -ción, -sión, -dad ⇒ «no encontrada»); los mensajes con sustantivo
  masculino no cambian.

### Cambiado

- Cabeceras de marcadores y vigilados con `.page-head` (icono, título y subtítulo con el
  recuento real: «16 hilos guardados, solo visibles para ti»), esqueletos de carga en lugar del
  texto «Cargando…», y el botón «Quitar» de cada marcador con nombre accesible que dice qué
  hilo quita. La ficha de la etiqueta se pide una vez; paginar solo repite la consulta de hilos.

### Pruebas

- Java: `TagFlowTest` cubre el 404 del listado. Jest: +2 etiqueta (404, página fuera de rango),
  +1 nube (fallo ≠ vacío, más el vacío real), +2 marcadores (paginación, vuelta a la página
  anterior al vaciar), +1 vigilados (paginación y recorte al último real).

## [2.46.0] — 2026-09-22

Decimocuarta parada del recorrido: el **tablón de un foro** (`/c/:slug`) y el **editor de hilo
nuevo** (`/c/:slug/nuevo`), medidos contra el API en vivo antes de tocar nada.

### Corregido

- **Un foro inexistente se veía como un foro vacío.** `GET /api/categories/{slug}` respondía
  404 pero `GET /api/categories/{slug}/threads` devolvía una página vacía con 200, y la SPA solo
  escuchaba la segunda: `/c/lo-que-sea` pintaba un tablón sin título con «Aún no hay hilos aquí»
  y el botón «+ Nuevo hilo» apuntando a `/c/undefined/nuevo`. El listado de hilos responde ahora
  404 como su ficha (`Foro no encontrado: slug`, con prueba de integración), y tanto el tablón
  como el editor distinguen ese 404 de un fallo de red: estado «Este foro no existe» con vuelta
  a la portada, sin formulario ni filtros, y título de pestaña coherente.
- **Página fuera de rango.** `?page=99` traía `items []` con eco de la página y el tablón lo
  anunciaba como foro vacío. Ahora, si la página pedida está más allá de la última y hay hilos,
  se vuelve a la última real.
- **Errores de validación ilegibles al publicar.** El API devuelve los 400 de validación como
  `errors[]` por campo con un `detail` genérico («La petición contiene campos inválidos.»); el
  editor mostraba solo ese `detail`. Nuevo lector común `core/problem-detail.ts`
  (`problemMessage`, `problemOf`, `problemStatus`) que prefiere la primera entrada de `errors[]`
  y la presenta como frase («El título debe tener entre 5 y 150 caracteres.»), conserva el
  campo cuando el mensaje por defecto de Bean Validation no lo nombra («No debe estar vacío
  (poll.options[1]).») y cae al `detail` o al texto de reserva. Sustituye nueve copias del
  mismo `(err as {error?:{detail?}}).error?.detail` repartidas por login, registro,
  conversaciones, moderación, perfil, encuesta, hilo y editor; el mensaje de «nueva
  conversación» gana la misma frase legible.
- **La etiqueta «Mensaje» del editor no apuntaba a nada.** `<label for="content">` señalaba al
  componente `<app-post-editor>`, que no es enfocable; en «nueva conversación» pasaba lo mismo
  con `id="body"` puesto en el host. `PostEditorComponent` acepta ahora `inputId` y lo aplica al
  `textarea` real, así que pulsar la etiqueta enfoca el editor y los lectores de pantalla lo
  anuncian con su nombre (prueba: `label.control` es el `TEXTAREA`).
- El texto de la encuesta prometía «permitir cambiar el voto», una opción que no existe: el
  comportamiento real (un voto por miembro, cambiable hasta el cierre) queda escrito tal cual,
  junto con los límites de 120 caracteres y sin repetidos que el servidor aplica.

### Añadido

- El editor avisa cuando se escriben más de cinco etiquetas («solo se guardarán las cinco
  primeras», que es lo que hace el recorte del cliente y lo que el API exige) y muestra el
  recuento `n / 5` mientras se escribe; contador de caracteres del mensaje (`n / 20000`, en
  rojo si se pasa) y Ctrl+Intro publica como en el resto de compositores.
- Cabeceras del tablón y del editor con `.page-head` (título + subtítulo), la misma pieza que
  usan miembros, notificaciones y ajustes; la descripción del foro pasa a ser el subtítulo. La
  ficha del foro se pide una sola vez por tablón: paginar, ordenar o filtrar solo repiten la
  consulta de hilos. Nueva utilidad global `.field-hint` (nota bajo un campo, con variante
  `warn`).

### Pruebas

- Java: `CategoryFlowTest` cubre el 404 del listado de un foro inexistente. Jest: 5 pruebas
  del lector RFC 7807, 3 nuevas del tablón (foro inexistente, página fuera de rango, ficha
  pedida una vez) y 3 del editor (400 de validación legible, foro inexistente sin formulario,
  `label`→`textarea` y aviso de etiquetas).

## [2.45.0] — 2026-09-22

Decimotercera parada, y la más importante: el **hilo** (`/t/:id`), medido en vivo con una
cuenta recién registrada bajo la cuarentena real (`quarantine-first-posts: 3`), que el perfil
de test tenía desactivada y por eso ninguna prueba veía.

### Corregido

- **Contadores que contaban lo que nadie podía leer.** Una respuesta retenida en cuarentena
  sumaba al `replyCount` del hilo y al `postCount` del perfil en el mismo instante en que se
  escribía (hilo con «17 respuestas» y 14 mensajes visibles; perfil con 6 mensajes y 3
  publicados). Ahora un mensaje retenido no mueve ningún contador, no concede trofeos y no
  avisa a vigilantes ni mencionados: todo eso ocurre al aprobarlo (`ReplyPublisher.release`),
  y rechazarlo deja los contadores exactamente donde estaban. La migración V37 realinea los
  contadores existentes con lo visible.
- **Umbral anti-spam medido sobre intentos.** Como `postCount` crecía con los retenidos, con
  umbral 3 una cuenta nueva publicaba sin revisión a partir del cuarto mensaje aunque el equipo
  no hubiera aprobado ninguno (medido: 4.º y 5.º públicos con 1.º–3.º en cola). Ahora el umbral
  cuenta mensajes aprobados: la cuenta sigue en revisión hasta que el staff le ha dejado pasar
  ese número, que es lo que el README prometía.
- **Hilos vacíos para la comunidad.** Un hilo cuyo mensaje de apertura quedaba retenido nacía
  visible: salía en su foro, en «tendencias» y en la portada, y quien lo abría encontraba un
  hilo sin ningún mensaje (medido con anónimo: `posts 0 / totalElements 0`). Nueva marca
  `awaiting_review` (V37, con su columna sombra Envers): mientras la apertura espera, el hilo
  no aparece en ningún listado público (foro, tendencias, portada, búsqueda por título/foro/
  etiqueta, similares, perfil, RSS, contadores de la portada y de «nuevos»), el detalle da 404
  a quien no sea su autor ni staff, nadie puede responder en él (400 explícito) y rechazar la
  apertura elimina el hilo como hasta ahora. Al aprobar, el hilo se publica de golpe con sus
  contadores. El detalle expone `awaitingReview` y la pantalla lo explica en primera persona
  al autor y en tercera al equipo, sin compositor.
- **Borrar un mensaje navegaba siempre al foro**, aunque el hilo tuviera otros treinta mensajes,
  y la confirmación amenazaba con «eliminar el hilo completo» en todos los casos. Ahora el
  mensaje desaparece en sitio (contador de respuestas, total, paginación y marca de solución
  incluidos), la confirmación dice lo que va a pasar según sea o no el último, y solo entonces
  se vuelve al foro.
- **«Marcar como solución» tomaba por apertura al primer mensaje de la página**: en la página 2
  el primer mensaje no podía ser solución y, con una respuesta fijada delante, la apertura sí
  podía serlo. Ahora distingue apertura (primer mensaje no fijado de la primera página, del
  autor del hilo) y excluye los retenidos.
- Las acciones de staff del hilo (fijar/cerrar, renombrar, mover, eliminar), la edición y la
  denuncia mostraban un texto genérico ante cualquier error; ahora repiten el `detail` del
  `problem+json` (p. ej. el motivo real de un 400).

### Añadido

- **Nuevas respuestas en vivo.** El hilo abierto escucha el canal SSE de la sesión y comprueba
  al instante si llegaron respuestas que la vista no muestra; el sondeo pasa de 20 s a un
  respaldo de 60 s que no se ejecuta con la pestaña oculta (para invitados y conexiones caídas).
  Con el aviso encendido no se vuelve a consultar.
- **Menú «…» de cada mensaje accesible por teclado**: abre con el foco en la primera acción,
  flechas/Inicio/Fin recorren las acciones (con vuelta), Escape cierra y devuelve el foco al
  botón que lo abrió (`role="menu"` con etiqueta).
- Contador de caracteres de la respuesta con el mismo estilo que el resto de formularios
  (`.char-count`), que se enciende y bloquea el envío al superar los 20 000 de la API; y el
  postbit ya no muestra «visto» vacío cuando el miembro oculta su presencia («presencia
  oculta», como en el directorio).

### Pruebas

- Java: `NewcomerQuarantineFlowTest` activa el umbral (`@TestPropertySource`, 2) y demuestra las
  tres reglas de arriba de punta a punta: cuatro intentos retenidos sin mover contadores, dos
  aprobaciones y un rechazo, quinta respuesta ya pública; hilo con apertura retenida invisible
  para anónimo y otro miembro (404), ausente de foro y tendencias, sin respuestas posibles,
  publicado al aprobar. `LatestReplyFlowTest` y `PostLocationFlowTest` pasan a exigir el nuevo
  contrato (tablón y RSS sin el hilo hasta la aprobación). 352 pruebas de integración.
- Jest: `thread-live.spec.ts` (SSE → aviso; borrado en sitio, último mensaje, cancelación y
  error; solución con fijados y retenidos; nota de revisión; menú con teclado). 470 pruebas.

## [2.44.0] — 2026-09-21

Duodécima parada: `/mensajes` (bandeja, conversación y nueva conversación). Medido con la
conversación de demostración y contrastando los límites de `CreateConversationRequest` y
`ConversationMessageRequest` con lo que el formulario comprobaba.

### Corregido

- **Historia recortada por el extremo equivocado.** `GET /api/conversations/{id}` devolvía los
  200 mensajes **más antiguos**; en una conversación larga, lo último escrito —lo que el lector
  venía a leer— no llegaba nunca. Ahora devuelve la ventana más reciente (en orden
  cronológico) y el tamaño total (`messageCount`); la SPA lo dice cuando hay mensajes
  anteriores fuera de pantalla. Cubierto en `ConversationFlowTest` con 201 mensajes.
- **Formato perdido en privado.** Los mensajes se pintaban en texto plano: negrita, cursiva,
  código y citas que el propio editor ofrece salían con sus marcadores crudos. Ahora usan el
  mismo renderizador (escapado) que los hilos.
- La bandeja pedía la primera página de 20 y no ofrecía más: a partir de la conversación 21 no
  había forma de llegar. Ahora pagina con el mismo componente que el resto de listados.
- El formulario de nueva conversación ocultaba la causa real de un rechazo tras «Revisa los
  nombres de usuario» (también cuando el motivo era un buzón cerrado, un aislamiento o un asunto
  corto). Ahora muestra el `detail`/`errors[0]` del `problem+json` en el propio formulario y
  valida antes de enviar lo que la API va a rechazar: más de 5 destinatarios, repetidos (sin
  distinguir mayúsculas, como la API) y mensaje > 5000 caracteres. Se elimina la dependencia de
  `FeedbackService` que solo servía para ese toast.
- El contador «/5000» del redactor de respuesta era decorativo: se podía pulsar «Enviar» con un
  texto más largo y recibir un 400 genérico. Ahora el botón se desactiva y el contador lo dice.

### Añadido

- **Conversación en vivo:** mientras una conversación está abierta, un aviso del canal SSE la
  refresca en silencio; si hay mensajes nuevos se añaden, se marcan leídos y la vista baja hasta
  ellos; si no los hay, la vista no cambia de objeto. Se reutiliza `NotificationStreamService`;
  sin nuevas conexiones ni sondeos.
- Bandeja con cabecera `page-head` (icono, subtítulo con cuántas conversaciones tienen mensajes
  nuevos), migas, esqueletos de carga en lugar de «Cargando…», y en cada fila **con quién** es la
  conversación (sin la persona que lee) bajo el título. `aria-label` en fila y contador.
- Contador de caracteres del mensaje inicial en «Nueva conversación», en rojo si se pasa.

### Verificación

- `ConversationFlowTest` de 3 a 4 casos (`aLongHistoryOpensOnItsNewestMessagesAndReportsItsFullSize`).
- Jest de la carpeta `conversations` de 18 a 25 casos: formato escapado, nota de recorte,
  refresco en vivo (ignora `refresh`, no reasigna sin novedades, añade y marca leído con ellas),
  límite del redactor, paginación de la bandeja, validaciones previas y detalle de la API en el
  formulario. La prueba de repetidos cazó un `Set.add` usado como booleano antes de llegar a
  producción.

## [2.43.0] — 2026-09-21

Undécima parada: `/notificaciones`. Medido con la cuenta de demostración (11 avisos de siete
tipos distintos) y contrastando el enum `NotificationType` de la API con lo que la SPA conocía.

### Corregido

- La API emite **16 tipos** de notificación; la campana y la página conocían 14. `SOLUTION`
  (tu mensaje marcado como solución) y `PROFILE_REPLY` (comentario en tu publicación del muro)
  llegaban como campana genérica etiquetada «Aviso» y en tono neutro. La tabla de icono,
  etiqueta y tono se unifica en `core/notification-kinds.ts` (antes estaba duplicada, y ya
  divergente, entre `app.component.ts` y la página) y una prueba la contrasta con el enum Java
  y con el juego de iconos: el próximo tipo no puede llegar sin cara.
- Un fallo de carga dejaba la página en blanco con un toast. Ahora hay estado de error con
  «Reintentar».

### Añadido

- `GET /api/notifications?unread=true` lista solo las no leídas (consulta derivada nueva,
  misma paginación y tope). En la página, conmutador **«Todas | Sin leer»** con el contador
  pendiente, que vuelve a la primera página al cambiar y no repite la petición si se reelige;
  «Marcar todas como leídas» bajo el filtro deja el estado «Todo leído».
- La lista se **agrupa por día**: «Hoy», «Ayer», el día de la semana dentro de la semana y la
  fecha completa (con año si no es el actual) más allá.
- Subtítulo con el número pendiente («Tienes 2 sin leer»); icono en la cabecera y tres filas de
  esqueleto como el resto de páginas.

### Verificación

- `NotificationFlowTest.readMarkersWorkPerNotificationAndGlobally` comprueba ahora que
  `?unread=true` devuelve 1 de 2 tras leer una y 0 tras «leer todas», y que la lista completa
  sigue devolviendo 2.
- Nuevo `notification-kinds.spec.ts` (3 casos): cada constante del enum tiene entrada y ninguna
  sobra; todos los iconos existen; tipo desconocido ⇒ campana neutra.
- `notifications.component.spec.ts` de 9 a 10 casos: agrupación por día («Hoy», «Ayer», «2 de
  marzo de 2025»), subtítulo con pendientes, error + reintento, filtro «Sin leer» (página 0,
  sin repetir, vaciado al marcar todas).

## [2.42.0] — 2026-09-21

Décima parada: el perfil público (`/miembros/:username`). Se midió con `curl` contra la API
en marcha, con una cuenta que oculta su presencia y con otra recién avisada por el staff.

### Corregido — dos fugas de datos de moderación y presencia

- **`warningPoints` viajaba a cualquiera.** `GET /api/members/{u}` entregaba la suma de
  puntos de advertencia del miembro a lectores anónimos y a cualquier vecino (medido: 2 puntos
  visibles sin sesión). Es dato de moderación, como `banned`/`mutedUntil`, que la ficha ya
  ocultaba desde 2.3x. Ahora es `null` salvo para el propio miembro y el staff; la SPA solo
  pinta la fila «Puntos de advertencia» cuando la API la entrega.
- **`lastSection` («viendo …») ignoraba «mostrar cuando estoy en línea».** La ficha ocultaba
  `online` y `lastSeenAt`, pero el perfil seguía diciendo «viendo Leyendo Desahogo» (medido).
  Ahora se oculta con el resto de la presencia.
- El perfil pintaba «Fue visto por última vez: » vacío (portada, barra lateral y pestaña
  Información) para quien oculta su presencia; ahora dice que prefiere no mostrarlo.
- **Suspender desde el perfil era permanente sin decirlo y sin confirmar**: un clic en el
  desplegable «Herramientas de moderador» llamaba a `banUser(…, null)` directamente. Ahora abre
  un diálogo con motivo y duración (1 h · 24 h por defecto · 7 d · 30 d · permanente, con
  aviso), y la confirmación repite la duración. Las duraciones salen de `BAN_DURATIONS`,
  que pasa de `admin.component.ts` a `shared/moderation-actions.ts` para que consola y perfil
  no puedan divergir.
- El panel «Rol e historial…» duplicaba el bloque de sanciones del desplegable (otro campo de
  motivo, otro «Silenciar (24 h)» y otro «Suspender cuenta» permanente). Queda el rol, las
  restituciones (levantar suspensión/silencio) y un enlace a la ficha en la consola.

### Añadido

- **Trofeos en el perfil.** La API entregaba `trophies[]` y la SPA no los pintaba en ninguna
  parte (solo la suma de puntos). Bloque lateral con cada trofeo, sus puntos y la fecha al
  pasar el ratón; el contador enlaza al catálogo `/trofeos`.
- `/moderacion?miembro=nombre` abre la ficha del miembro en el inspector de la consola sin
  teclearla; el perfil enlaza ahí desde «Ficha en la consola».
- Los puntos del aviso se eligen entre 1, 2, 3 y 5 (misma escalera que la consola) en lugar de
  un campo numérico libre.

### Verificación

- `MemberCardPrivacyTest` +2: los puntos de advertencia los leen el miembro y el staff (3 y 3,
  cero para quien no tiene) y nadie más (`null` anónimo y vecino); la sección que se está
  viendo desaparece al desactivar `showOnline`. **Ambos fallan sin el arreglo** (comprobado con
  `git stash`).
- `profile.component.spec.ts` de 6 a 10: presencia oculta, fila de advertencias condicional,
  trofeos en la barra lateral, y el diálogo de suspensión (24 h por defecto, cinco duraciones,
  confirmación con «7 días», cuerpo `{reason, durationSeconds: 604800}`).
- `moderation-log.spec.ts` +2: `?miembro=` abre la ficha (recortando espacios); sin él, nada.

## [2.41.0] — 2026-09-21

Novena parada del recorrido pantalla a pantalla: el directorio de miembros (`/miembros`),
la primera página pública que abre quien llega para ver quién hay. Medido primero contra la
API en marcha; después, lo que faltaba.

### Corregido — la API decía una cosa y hacía otra

- `GET /api/members?sort=basura` respondía **200 ordenado por puntos**, así que una errata en
  un enlace compartido abría una página verosímil pero equivocada. Ahora es un **400** que
  enumera los valores aceptados (`points`, `posts`, `likes`, `newest`); ausente o en blanco
  sigue siendo puntos, para que los enlaces antiguos abran.
- `docs/API.md` documentaba `GET /members?query…` desde hace versiones; el controlador nunca
  aceptó ese parámetro (verificado con `git log -S`). La fila ahora describe lo que la API
  hace de verdad.
- La SPA pintaba «visto » (vacío) para quien desactiva «mostrar cuando estoy en línea»:
  `lastSeenAt` llega nulo porque la ficha lo oculta a propósito, no porque nunca haya
  entrado. Ahora dice «presencia oculta» y, en el orden «Más nuevos», la fecha de alta.
- La cabecera `.page-head` (icono + título + subtítulo) la usaban cinco páginas pero solo
  estaba definida en la hoja encapsulada de notificaciones: conectados, etiquetas y ajustes
  la pintaban sin estilo. Sube a `styles.scss`; se retiran las dos copias parciales.

### Añadido — filtro por nombre y ranking compartible

- `GET /api/members?q=` filtra por nombre de usuario (contiene, sin distinguir mayúsculas,
  acotado a 40 caracteres: los nombres tienen 20 como máximo) reutilizando la consulta que ya
  existía en `UserRepository` y que ya excluía cuentas eliminadas. Sin dependencias nuevas.
- El directorio estrena buscador con retardo de 300 ms, botón para limpiar y un estado
  vacío propio («Nadie se llama así»). Orden, filtro y página viven en la URL
  (`?orden=posts&q=nube&pagina=2`), de modo que un ranking se comparte y el botón atrás lo
  restaura; el componente trata la URL como única fuente de verdad y solo navega.
- Cada fila muestra su **posición** en el ranking (continúa entre páginas: la 2.ª empieza en
  41), la cifra que justifica el puesto va la primera y en color, y el podio se distingue por
  la cifra, no por fuegos artificiales. En «Más nuevos» la cifra principal es la antigüedad.
- Subtítulo con el total («7 personas forman la comunidad» / «2 miembros coinciden con
  «nu»»), esqueleto de cinco filas mientras carga y migas de pan como el resto de páginas.

### Verificación

- Nuevo `MemberDirectoryFlowTest` (3 casos): orden desconocido ⇒ 400 con el detalle exacto;
  ausente/blanco/los cuatro válidos ⇒ 200; el filtro coincide con cualquier parte del nombre
  sin distinguir mayúsculas, en blanco no filtra, sin coincidencias devuelve página vacía; un
  filtro de 2 000 caracteres se acota en lugar de rechazarse.
- `members.component.spec.ts` pasa de 5 a 8 casos: ranking numerado, orden vía URL, la
  paginación conserva orden y filtro, el filtro espera a que se deje de teclear y vuelve a
  la primera página, un `?orden=basura&pagina=-3` cae a puntos/0, y la presencia oculta no
  se confunde con «visto» vacío.
- Medido en vivo tras el arranque: `?sort=basura` ⇒ 400 con detalle; `?q=NUBE` ⇒ 1;
  `?q=a&sort=posts&size=2` ⇒ 2 de 7; `?q=zzz` ⇒ 0.

## [2.40.0] — 2026-09-21

Octava parada, la consola de administración (`/admin`), segunda pantalla de la prioridad del
usuario. Como en 2.39.0, cada carencia se midió antes contra la API.

### Añadido — la tabla de miembros ya es un puesto de trabajo completo

- **Advertir…** desde la fila (existía `POST /api/moderation/users/{u}/warn` y se usaba desde
  el perfil y el hilo, pero no desde la consola). El borrador es ámbar, no rojo: un aviso no es
  una sanción. Exige motivo (el miembro lo lee), puntos a elegir (1, 2, 3, 5), confirmación sin
  peligro y aviso de «registrado y notificado».
- **Historial** plegable bajo la fila (`GET /api/moderation/users/{u}/history`): las últimas
  actuaciones sobre el miembro con las mismas etiquetas y colores del registro de moderación,
  sin salir de la tabla; enlace a la ficha completa.
- **Duración de la suspensión**: el borrador de suspender mandaba siempre `durationSeconds:
  null`, es decir, **permanente sin decirlo** (medido en `applySanction`). Ahora se elige
  entre 1 h, 24 h (por defecto), 7 días, 30 días o permanente —esta última con aviso de que
  solo se levanta a mano—, y la confirmación repite la duración.
- El desplegable de rol se colorea por rol (admin rojo, staff azul), explica por qué está
  deshabilitado en la propia cuenta, no pregunta si se reelige el mismo rol y, si se cancela
  la confirmación, vuelve al rol real (antes se quedaba mostrando el rol no aplicado).
- Esqueleto de tres filas mientras carga la tabla en lugar de un bloque único.

### Añadido — registro de seguridad filtrable y paginado

- `GET /api/admin/audit` acepta `actor` y `action` (coincidencia exacta; vacío = sin filtro),
  con una consulta paginada que comparte filtros con la exportación NDJSON. La consola solo
  podía ver las 25 entradas más recientes, sin paginar ni filtrar.
- La pestaña «Acceso y seguridad» estrena desplegable de evento, campo de actor, contador de
  eventos, paginación y esqueleto. Los rechazos (`login_failed`, `request_unauthenticated`,
  `request_forbidden`, `permission_denied`) llevan insignia roja; los actores con cuenta
  enlazan a su perfil.
- Las etiquetas del registro de seguridad cubrían 12 códigos; la API graba 18
  (`record_restored`, `request_forbidden`, `permission_denied`, `access_mode_changed`,
  `config_changed`, `tag_renamed` salían en crudo). Un spec de Jest contrasta la tabla con los
  `audit.record(actor, "codigo", …)` y las constantes de `AuthRejectionAuditor` leídos del
  árbol Java.

### Mejorado

- `ACTION_LABELS` y los tonos pasan a `shared/moderation-actions.ts`; el «Historial de
  moderación» del perfil mostraba `WARN`/`BAN` en crudo y ahora usa las mismas palabras e
  insignias que el registro y la consola.

### Verificación

- Java: `access/AccessFlowTest.theTrailFiltersByActorAndByAction` (por actor, por acción,
  ambos, y vacío = todo). Jest: `admin/admin-sanctions.spec.ts` (etiquetas = códigos grabados,
  aviso con motivo obligatorio y puntos, historial plegable con caché por apertura y error,
  filtros/paginación del registro); `admin-members.spec.ts` actualizado (duración de la
  suspensión, rol cancelado vuelve al real, mismo rol no pregunta).

## [2.39.0] — 2026-09-21

Séptima parada del recorrido, y la primera de la prioridad marcada por el usuario: el centro
de moderación (`/moderacion`). Cada defecto se midió en vivo contra la API antes de tocarlo.

### Corregido — el resumen no sabía que había mensajes en cuarentena

- `GET /api/moderation/overview` devolvía diez contadores y ninguno era la cuarentena: una
  respuesta retenida (medido con una cuenta nueva, umbral 3) no movía ni la cabecera, ni la
  pestaña, ni las tarjetas del resumen; el equipo solo se enteraba entrando en la pestaña.
  `ModerationOverviewDto` añade `quarantined` y `pending` (denuncias abiertas + apelaciones
  pendientes + cuarentena: todo lo que espera un veredicto humano). La consola lo pinta en la
  cabecera («N en cuarentena», en rojo si hay algo), en la pestaña «Cuarentena» y en una tarjeta
  del resumen que abre la cola; aprobar o rechazar refresca los contadores.
- Las notas del equipo se auditaban con tipo `MIEMBRO` mientras todo lo demás sobre una persona
  usa `USUARIO`, y el historial del perfil busca por tipo y nombre: una nota nunca aparecía en
  «historial de moderación» del miembro (medido: `/history` devolvía solo el aviso, no la nota).
  Ambas entradas usan ahora `USUARIO`.
- Los veredictos de la cuarentena se registraban con tipo `post` en minúscula (frente a
  `MENSAJE`, `HILO`, `USUARIO`…) y con el detalle metido en la etiqueta del objetivo («Mensaje
  #13 aprobado desde la cuarentena», detalle vacío). Ahora: tipo `MENSAJE`, objetivo
  «Mensaje #13 de autor», detalle «Aprobado desde la cuarentena · en «título del hilo»».
- La cola de cuarentena enlazaba `/t/{id}` sin ancla; `QuarantinedPostDto` añade `postKey`,
  `threadKey` y `sensitiveContent`, y la SPA enlaza `/t/{clave}#post-{clave}` como el resto de
  pantallas. Un mensaje sensible aparece cubierto («Mostrar el texto») también en la cola.
- El texto de una apelación decía «emitida por permanente/temporal»; ahora «Sanción permanente
  por motivo».
- La variable CSS `--raised` se usaba en cinco hojas (moderación, perfil, ajustes, cabecera) y
  no existía: esos fondos salían transparentes. Se define como alias de `--panel-raised`.

### Mejorado — el registro de moderación se lee sin diccionario

- `ACTION_LABELS` cubría 25 de las 38 acciones del enumerado `ModAction`; el registro mostraba
  `WARN`, `POST_APPROVED`, `MEMBER_NOTE`, `WORD_FILTER_CREATED`… en crudo (medido). La tabla
  cubre ahora las 38 y un spec de Jest la contrasta con `ModAction.java` leído del árbol: una
  acción nueva sin etiqueta rompe la prueba.
- El desplegable «Filtrar por acción» se genera de la tabla completa (ordenado en español) en
  vez de una lista manual de 14 valores.
- Cada acción lleva un tono: rojo para sanciones y borrados, ámbar para avisos y retenciones,
  verde para lo que devuelve algo (levantar, restaurar, aprobar), azul para estructura y roles.
  La columna «Objetivo» antepone el tipo en voz baja (`usuario`, `hilo`, `mensaje`) y, cuando
  es un miembro, enlaza a su perfil con tarjeta al pasar el ratón.
- Las tarjetas «Miembros silenciados», «Hilos eliminados» y «Acciones registradas» del resumen
  abren el registro ya filtrado (`MUTE`, `DELETE_THREAD`, todo).

### Verificación

- Java: `moderation/QuarantineOverviewFlowTest` (retener → contador +1 → cola con claves y
  `sensitiveContent` → aprobar → contador vuelve → entrada `MENSAJE` con etiqueta y detalle
  separados; nota + aviso visibles en `/history` con tipo `USUARIO`; el segundo falla sin el
  arreglo). Jest: `moderation/moderation-log.spec.ts` (etiquetas = enumerado, tonos, filtro
  generado, `openLogFor`, contador y refresco, cubierta sensible y permalink).

## [2.38.0] — 2026-09-21

Sexta parada del recorrido, la pantalla de Novedades (`/novedades`, `GET /api/whats-new`), y
con ella el listado de mensajes de la búsqueda, que compartía todos los defectos.

### Corregido — el feed era el único sitio donde el aviso de contenido sensible no aplicaba

- Un mensaje marcado como «Contenido sensible» queda cubierto en el hilo hasta que el lector
  pulsa «Mostrar», pero Novedades y la búsqueda imprimían `post.content` tal cual: publicado un
  mensaje sensible en un hilo, un invitado lo leía entero en `/novedades` sin aviso (medido).
  Ahora las dos pantallas aplican la misma cubierta (`.excerpt.cover.sensitive`, botón
  «Mostrar»), con el mismo estado por visita que el hilo.
- `GET /api/whats-new` y `GET /api/search` se renderizaban «para nadie»
  (`postService.toDto(post, null)` fila a fila): `ignoredByViewer` salía siempre `false`, así que
  un miembro veía en el feed y en la búsqueda, sin plegar, a las personas que ignora (medido con
  `nube_tinta` ignorando a `paso_a_paso`: en el hilo `true`, en el feed `false`). Los dos
  endpoints reciben ahora el principal y mapean la página con `PostDtoAssembler.toPage`
  (reacciones e ignorados en una consulta por página en lugar de un par por fila); la SPA
  pliega la fila («Estás ignorando a … · Mostrar igualmente») como en el hilo. Un mensaje
  ignorado **y** sensible se pliega como ignorado y un solo «Mostrar» levanta ambas cubiertas.
- El feed decía «respondió en» también para el mensaje que abre un hilo (medido con un hilo
  nuevo). `FeedItemDto` añade `openingPost` (id mínimo por `createdAt` en
  `PostRepository.findOpeningPostIds`, una consulta por página) y la fila dice «abrió el hilo».
- El enlace de cada fila abría el hilo por el principio; ahora lleva `#post-{clave}` y aterriza
  en el mensaje, en la página que toque (el hilo ya resolvía el ancla vía `/location` desde 2.35).
  La búsqueda igual.
- El extracto mostraba el marcado en crudo (`**`, `` ` ``, `>`). Nuevo `plainExcerpt()` en
  `shared/rich-text.ts`: quita los marcadores, salta las líneas citadas (una cita ajena no
  resume la respuesta; si el mensaje es solo cita, se muestra la cita), aplana y corta por
  palabra con elipsis. Se usa en Novedades y en la búsqueda; el hilo sigue con `renderRichText`.

### Verificación

- Java: `thread/WhatsNewFeedFlowTest` (apertura vs. respuesta, `ignoredByViewer` solo para
  quien ignora en feed, `search?q=` y `search?author=`); falla sin el cambio en `openingPost` y
  pasa con él.
- Jest: 4 casos nuevos en `whats-new.component.spec.ts` (verbo y enlace `#post-`, extracto
  plano, cubierta sensible con «Mostrar», ignorado + sensible), 1 en `search.component.spec.ts`
  (cubiertas y enlace al mensaje) y 5 en `rich-text.spec.ts` (`plainExcerpt`).
- En vivo: `GET /api/whats-new` ⇒ `openingPost` `true` en las aperturas del semillero y `false`
  en la respuesta 13; con sesión de `nube_tinta` ⇒ `ignoredByViewer=true` en el mensaje 12 del
  feed, en `search?q=pomodoros` y en `search?author=paso_a_paso`; invitado y autor ⇒ `false`.

## [2.37.2] — 2026-09-21

Quinta parada del recorrido, ya con la pantalla de Novedades bajo medición: el primer enlace
del feed que se siguió abrió un hilo en blanco. No era el feed; era la pantalla de hilo, y lo
mismo pasaba en la mensajería privada.

### Corregido — los enlaces por clave pública abrían la pantalla vacía

- Desde 2.30 todos los listados enlazan por `publicKey` (`/t/0f7ab577-…`), la API lo resuelve
  (`GET /api/threads/{clave}` ⇒ 200) y la pantalla de hilo sigue haciendo
  `Number(params.get('id'))`: la clave se convertía en `NaN`, la condición `id > 0` fallaba y no se
  hacía ninguna petición —esqueleto de carga para siempre, sin error ni aviso—. Solo abrían los
  enlaces numéricos antiguos y los de la suite E2E (`/t/7`), por eso la suite no lo veía.
  `ThreadComponent` pasa ahora la referencia tal cual (`openAt`/`load`/`watchNewReplies` y
  `ForumApi.thread`/`similarThreads` aceptan `number | string`); el borrador de respuesta se
  sigue guardando por el id numérico que devuelve la API, así que se recupera igual entre por
  clave y por id.
- `ConversationDetailComponent` hacía lo mismo con `/mensajes/{clave}` y además caía en
  «Conversación no encontrada» cuando `Number.isFinite` fallaba: la bandeja enlazaba por clave y
  ninguna conversación se podía abrir desde ella. Ahora pasa la referencia a
  `GET /api/conversations/{ref}` y marca leída con el id numérico de la respuesta.
- `SeoService`: la descripción de la ruta de hilo solo casaba con `/t/\d+`, así que las URL por
  clave se quedaban con la descripción genérica del sitio. Casa con `/t/` a secas.

### Verificación

- Jest: caso nuevo en `thread.component.spec.ts` (abre `/t/{uuid}`, pide
  `/api/threads/{uuid}` y `/similar`, recupera el borrador por id), en
  `conversation-detail.component.spec.ts` (abre `/mensajes/{uuid}`, marca leída con `7`) y en
  `seo.service.spec.ts` (`/t/{uuid}` ⇒ descripción de conversación). Los dos primeros fallan con el
  código anterior (2 failed / 19 passed) y pasan con el arreglo.
- En vivo contra la API: `GET /api/threads/{clave}` y `/similar` ⇒ 200; `Number(clave)` ⇒ `NaN`.

## [2.37.1] — 2026-09-21

Cuarta parada del recorrido, entrar y registrarse: el `returnUrl` que ya viajaba en la
dirección por fin se usa, y solo si es una ruta interna.

### Corregido — el `returnUrl` se escribía pero nadie lo leía

- `AuthStore.sessionExpired`, `redirectGuestToLogin` y el aviso «Iniciar sesión» mandaban a
  `/login?returnUrl=…`, pero `LoginComponent` navegaba siempre a `/` (también tras el TOTP) y
  `authGuard` ni siquiera lo añadía: quien abría `/vigilados` sin sesión acababa en la portada
  tras entrar. Ahora el guardia conserva `state.url`, la pantalla de entrada vuelve al destino
  tras la contraseña o el segundo factor, y el registro —enlazado desde ahí con el mismo
  parámetro— también, en lugar de a presentaciones.
- Nuevo `core/return-url.ts` (`safeReturnUrl`/`afterLoginUrl`): solo rutas que empiezan por
  `/` (nunca `//host`, `/\`, esquemas, caracteres de control) y nunca `/login` ni `/register`,
  que harían bucle. Cualquier otra cosa cae en la portada. Sin esto, honrar el parámetro habría
  abierto una redirección tras teclear la contraseña.
- Con sesión ya iniciada, `/login` no muestra el formulario: sigue al destino (o a la portada).
- README: «Recuérdame» decía guardar usuario **y contraseña ofuscada**; el código guarda solo el
  identificador y purga el formato antiguo al leerlo (`AuthStore.rememberedId`). Redactado tal
  como funciona.

### Verificación

- `core/return-url.spec` (4), `auth.guard.spec` +1, `login.component.spec` +3 (vuelta al
  destino con consulta y fragmento, enlace a registro con el parámetro, externo ignorado, sesión
  previa sin llamar a la API), `register-behaviors.spec` +2. Jest 419.

## [2.37.0] — 2026-09-21

Tercera parada del recorrido, la portada y los tablones: la «última respuesta» de cada foro
nombra a quien la escribió y abre el hilo en ese mensaje, y el sello de actividad de un hilo
sigue al último mensaje que la comunidad puede leer.

### Corregido — la portada acreditaba la última palabra a quien abrió el hilo

- `CategoryService.toLatestPost` construía la vista previa con `thread.getAuthor()`: medido en
  vivo, el foro `habitos` decía `nube_tinta` cuando el último mensaje del hilo era de
  `piano_y_lluvia`. Nuevo `post/LatestPostFinder` (una consulta por listado,
  `PostRepository.findLatestVisibleByThreadIds`, autor precargado) resuelve el **último mensaje
  visible** —ni borrado ni en cuarentena— y lo comparten la portada, los tablones, tendencias,
  búsqueda, vigilados, marcadores y similares.
- `LatestPostDto` gana `postId`/`postKey` (nulos si lo único del hilo sigue retenido: la vista
  previa nombra entonces el hilo y su autor); `ThreadListItemDto` gana `lastPostAuthorUsername`
  y `lastPostKey` con la misma regla. Sin migración.
- **`lastPostAt` sigue al mensaje visible**: se sella con `post.getCreatedAt()` (no con un
  `Instant.now()` posterior), **retrocede** al borrar la última respuesta
  (`PostService.syncLastPostAt`, también usado al aprobar) y una **respuesta en cuarentena no
  lo mueve** hasta que el staff la aprueba —antes encendía el foro como «sin leer» para lectores
  que no podían ver nada nuevo y lo subía en el orden por actividad.
- **SPA**: la portada enlaza la última respuesta a `/t/{clave}#post-{clave}` (la pantalla del
  hilo ya sabe abrir esa página); la fila del tablón muestra **quién** escribió el último
  mensaje (con tarjeta al pasar) y el «hace X» enlaza al mensaje. Sin mensaje visible, ambas
  pantallas conservan el comportamiento anterior.

### Verificación

- `LatestReplyFlowTest` (4, foro propio por prueba): autor y clave del último mensaje en portada
  y tablón; el borrado devuelve la última palabra al mensaje anterior con su instante; una
  respuesta retenida no cambia autor, instante ni marcador de no leído de un lector que ya
  visitó el foro, y sí lo hace al aprobarla; una apertura retenida deja `postId`/`postKey`
  nulos. `home.component` +1 y `category.component` +1 (Jest).
- En vivo: tras borrar el mensaje 9 del hilo 5, la portada de `habitos` pasa a `apuntes_y_cafe`
  (mensaje 8) y `/location` de esa clave responde `page 0, position 1`; la respuesta 13 de una
  cuenta nueva (retenida) no toca el índice y, aprobada por `admin`, pasa a ser la última
  respuesta con su autor real. `ng build`, `ng lint`, Jest y `make check` en verde.

## [2.36.0] — 2026-09-21

Segunda parada del recorrido, la campana: un aviso que ocurrió en un mensaje abre ese mensaje,
en su página, y los dos veredictos de la cuarentena llegan por fin a quien escribió.

### Añadido — la campana abre el mensaje, no solo el hilo

- **V36 `notifications.post_id`** (también en la sombra `_aud`; sin clave foránea, como
  `thread_id`, porque un aviso sobrevive al mensaje que lo causó). `NotificationService.notify`
  gana la sobrecarga con `postId`; la usan las respuestas (`WatchService.notifyActivity` recibe
  ya el id de la respuesta), las reacciones, las menciones escritas en un mensaje
  (`MentionService.notifyMentions` con `postId`; las del muro siguen sin él) y la solución
  marcada. `NotificationDto` expone `postId` y `postKey`; la clave se resuelve al renderizar y
  queda a `null` si el mensaje fue borrado (la restricción de borrado lógico de `Post` lo oculta).
- **SPA**: `core/notification-link.ts` decide el destino de un aviso —bandeja para privados;
  `/t/{clave}` con `#post-{clave}` cuando hay mensaje; `/t/{clave}` a secas si no— y lo usan la
  campana (`app.component`) y la página de notificaciones. La pantalla del hilo lee el fragmento
  del router (`route.snapshot.fragment`) además de la barra, pregunta `/location` y abre esa
  página.

### Corregido — el veredicto de la cuarentena no llegaba a nadie

- README prometía «rechazar elimina y avisa al autor», pero `rejectQuarantined` firmaba el
  aviso con el propio autor como actor y `NotificationService.notify` lo descartaba por
  autodirigido: medido en vivo, `unread-count` del autor seguía en 0 tras el rechazo. Ahora el
  actor es el moderador; el texto nombra el hilo y el aviso no lleva mensaje (está a punto de
  desaparecer, quizá con su hilo). La **aprobación**, que antes no avisaba, avisa también
  («Tu mensaje en «…» ya es visible para todo el foro») con `postKey`, así que la campana abre
  el mensaje recién publicado.

### Verificación

- `WordFilterFlowTest` +1 (`bothQuarantineVerdictsReachTheAuthor`: aprobación con `postKey` del
  mensaje y actor `admin`; rechazo con `postId` nulo; dos no leídas al final).
- `NotificationFlowTest` +2 (mención apunta al mensaje y un seguimiento no lleva ninguno; el
  aviso sobrevive al borrado de su mensaje con `postKey` nulo) y las respuestas y reacciones
  comprueban `postId`/`postKey`. `core/notification-link.spec` (5) y `notifications.component`
  +1.
- En vivo contra la base H2 de 2.35.0: Flyway aplica V36 en caliente (`Migrating schema to
  version "36 - notification post id"`) y Envers valida la sombra; una respuesta retenida,
  aprobada por `admin`, deja al autor un aviso `THREAD_MODERATED` firmado por `admin` con
  `postKey`, y `/location` de esa clave devuelve `page: 1` para el autor y para un invitado; el
  autor del hilo recibe el `REPLY` con la misma clave. Antes del arreglo, el rechazo dejaba
  `unread-count` a 0.
- `docs/SCHEMA.md` regenerado (36 migraciones, `notifications` 16 columnas).

## [2.35.0] — 2026-09-21

Primera pantalla del recorrido «sección a sección»: el hilo. Un enlace permanente abre ahora la
página en la que está el mensaje, y al medirlo salió a la luz que la cuarentena anti-spam era
invisible para todos… menos para los visitantes sin sesión.

### Corregido — el enlace permanente encontraba el mensaje solo en la primera página

- **Defecto medido**: «Copiar enlace» producía `/t/{hilo}#post-{clave}` y la pantalla del hilo
  abría siempre `page=0`, así que en un hilo de 19 mensajes (tamaño de página 15) el enlace a
  cualquiera de los cuatro últimos llevaba a una página en la que el ancla no existía; el lector
  se quedaba arriba del todo sin explicación. Le pasaba igual a los saltos desde la cola de
  denuncias (`#post-…` sin página).
- **`GET /api/posts/{ref}/location?size=15`** (público, con ETag como el resto de lecturas):
  responde `{threadId, threadKey, postId, postKey, page, pageSize, position, quarantined}`. La
  página se calcula contando los mensajes que preceden al pedido **en el mismo orden que sirve
  la página del hilo** (`pinned DESC, createdAt ASC`, desempate por `id`) y **para el mismo
  espectador** (`countPrecedingInThread` / `countVisiblePrecedingInThread`), por lo que el
  resultado coincide con lo que ese lector verá al abrirla; `size` respeta el techo de 100. Un
  mensaje que el que pregunta no vería (hilo borrado, cuarentena ajena) es 404, no una pista.
- **Pantalla del hilo**: «Copiar enlace» incluye la página (`?page=N#post-{clave}`); cambiar de
  página escribe `?page=N` en la barra con `replaceUrl` (recargar o copiar la dirección vuelve a
  la misma página, sin entradas de historial ni ancla arrastrada); y al abrir la pantalla, si la
  URL nombra la página se usa, si solo trae `#post-…` se consulta `/location` y se carga esa
  página, y si la consulta falla el hilo se abre desde el principio en vez de quedarse en blanco.
  Los saltos a la última página (nuevas respuestas, respuesta propia) también dejan la página en
  la barra.

### Corregido — la cuarentena no se aplicaba al visitante sin sesión

- `PostService.pageOfThread` daba al espectador anónimo la misma consulta que al staff
  (`findPageByThreadId`, cuarentena incluida): un miembro registrado veía 16 mensajes en el hilo
  de prueba y un visitante sin sesión —o un rastreador— veía los 19, contenido retenido
  incluido, con la nota «Tu mensaje está en revisión…» debajo. La retención existe justo para
  esos lectores. Ahora **solo el staff lee con la cuarentena dentro**; el invitado usa la
  consulta de visibilidad con un id de autor que no casa con nadie. `RssFeedService` deja de
  citar como extracto una apertura aún retenida. `whats-new`, la búsqueda y `findLatest` ya la
  excluían y no cambian.
- La nota de cuarentena de la pantalla del hilo, que ahora solo ven autor y staff, habla en
  segunda persona al autor y en tercera al equipo («Mensaje en cuarentena: solo lo veis su
  autor y el equipo hasta que se revise»).

### Verificación

- `PostLocationFlowTest` (5 flujos de integración): barrido de un hilo de 21 mensajes
  comparando la posición y página de `/location` con las páginas reales del hilo; tamaño pedido
  y techo; id y clave pública; invitado, otro miembro, autor y staff frente a un mensaje
  retenido por un filtro de palabras (el invitado ve 3 mensajes y obtiene 404, el autor lo
  localiza en su sitio, el staff cuenta 4); y el RSS sin la apertura retenida. Con el arreglo de
  `pageOfThread` desactivado el caso del invitado falla (`expected: 3, but was: 4`), así que la
  prueba discrimina. `PublicReadEtagFilterTest` +1 (`/location` queda etiquetada).
- Jest: `thread.component.spec` +5 (página por `?page=`, ancla sin página ⇒ consulta y carga de
  la página devuelta, 404 ⇒ hilo desde el principio, página+ancla sin consulta, `goToPage`
  escribe `?page=` sin historial), `thread-moderation.spec` +1 (nota en tercera persona);
  los stubs de `ActivatedRoute` de los tres specs del hilo modelan `queryParamMap`.
- En vivo contra H2 (hilo 9: 19 mensajes, 3 retenidos): invitado y miembro ven 16 y las 16
  localizaciones coinciden con sus páginas; autor y admin ven 19 con 19/19; el mensaje retenido
  da 404 al invitado y al miembro y 200 al autor y al admin; el RSS ya no contiene el texto
  retenido. `ng build` y `ng lint` limpios.

## [2.34.0] — 2026-09-21

Las lecturas públicas llevan ETag y revalidan a 304: cuando nada ha cambiado, no viaja nada.

### Qué entra

`PublicReadEtagFilter`, un `ShallowEtagHeaderFilter` de Spring acotado a las
lecturas anónimas —las mismas trece rutas `GET` que `SecurityConfig` permite sin
sesión— y registrado en la cadena de seguridad detrás del modo privado, para que
un foro que responde 403 a los invitados no les entregue antes una etiqueta.
Etiquetas **débiles** (`W/"…"`): la representación comprimida y la plana son la
misma entidad, y Tomcat se niega a comprimir una respuesta con etiqueta fuerte.

Medido en vivo sobre las once rutas públicas: todas responden `304` con **0
bytes** a la segunda petición. Lo que se ahorra por revalidación es lo que
2.33.0 dejó tras comprimir: 3 025 B en `/api/whats-new`, 1 689 B en
`/api/categories`, 1 695 B en el feed. El ETag es idéntico con y sin gzip
(`W/"0373237e…"` en ambos casos), que es lo que hace posible el 304 en cualquiera
de las dos.

### Lo que la etiqueta NO hace, dicho claro

- **No ahorra trabajo al servidor.** La etiqueta se calcula sobre el cuerpo ya
  renderizado; la base de datos se consulta igual. El ahorro es de red y de
  cliente. Medido: 200 ≈ 18–26 ms, 304 ≈ 14–23 ms. Si algún día hace falta
  ahorrar CPU, la herramienta es otra (`Last-Modified` desde la fecha del último
  mensaje) y este cambio no la prejuzga.
- **No es un riesgo entre cuentas, y conviene explicar por qué la sospecha es
  razonable y errónea.** `/api/threads/{id}` es pública pero su cuerpo depende
  de quién mira (`bookmarked`). Una etiqueta superficial se calcula *después* de
  renderizar el cuerpo para *esta* petición, así que la etiqueta de otra cuenta
  solo coincide si los dos cuerpos son idénticos byte a byte —y entonces el 304
  es correcto. Hay una prueba que lo demuestra haciendo que los cuerpos difieran.
- **No etiqueta las lecturas privadas.** No por seguridad —ver el punto
  anterior— sino por proporción: las privadas se sondean con cuerpos pequeños
  donde el ahorro serían unos cientos de bytes, y una superficie pequeña es más
  fácil de ampliar con evidencia que de encoger después.

### Verificado

- `PublicReadEtagFilterTest` (7): la lista permitida, los límites por segmento
  (`/api/site` no arrastra `/api/sitemap`), `/api/members/me*` fuera aunque
  comparta prefijo, `HEAD` como lectura, y una prueba que **fija la lista** para
  que cambiar una ruta de manos obligue a tocar este fichero y decir por qué.
- `ConditionalReadsTest` (6), por la cadena de seguridad real: etiqueta y `304`
  vacío; un hilo nuevo invalida la etiqueta del listado; la etiqueta de otra
  cuenta no se acepta cuando los cuerpos difieren; sin etiqueta en privadas, en
  errores y en `/api/auth/*` (que conserva su `no-store`).
- **Discrimina**: con el filtro fuera de la cadena, 3 de las 6 fallan.
- `SecurityHeadersFilterTest` sigue en verde: el `no-store` no se toca.
- `make check` EXIT=0.

### Un detalle que salió al medir

`/api/threads/{id}` incrementa `viewCount` en cada lectura, así que **nunca
revalida**: cada respuesta es distinta de la anterior. No es un fallo de la
etiqueta —está haciendo exactamente lo que debe— pero deja esa ruta sin el
beneficio. Contar la visita en otro sitio (o no contarla en revalidaciones) es
una decisión de producto que no se toma aquí.


## [2.33.0] — 2026-09-21

El API comprime sus respuestas, y al mirarlo de cerca salió a la luz una traza que cada pestaña cerrada dejaba en el log.

### Compresión HTTP

Spring Boot trae la compresión desactivada y el foro nunca la había encendido:
cada listado de hilos y cada cuerpo de mensaje viajaba en claro. Medido sobre el
API en marcha, no estimado: `/api/categories` pasa de **5 180 a 1 693 bytes**
(−67 %) y el feed RSS de 4 496 a 1 693 (−62 %). Un error de validación de 375
bytes también se comprime cuando el cliente lo acepta.

Dos decisiones en el `application.yml`, y las dos tienen prueba:

- **La lista de tipos es explícita** porque la que trae Spring por defecto no
  incluye `application/problem+json`, que es lo que devuelve
  `RestExceptionHandler`. Heredarla habría dejado sin comprimir justo los errores
  de validación, que con su lista de campos son de las respuestas más largas.
- **`text/event-stream` queda fuera** a propósito. Las notificaciones en directo
  son un flujo abierto y comprimirlo haría que el contenedor retuviera los bytes
  hasta llenar un búfer: el ahorro sería ridículo y el coste, que los avisos
  lleguen tarde. Comprobado en vivo: con el cliente pidiendo gzip, el stream
  responde `text/event-stream` sin `Content-Encoding` y el evento `refresh`
  llega en claro en menos de dos segundos.

Umbral de un kilobyte: por debajo, la cabecera y el diccionario inicial se comen
el ahorro.

### Corregido — una traza por cada pestaña cerrada

Al probar la compresión contra el stream apareció en el log un `WARN` con pila
completa, `No converter for [class ProblemDetail] with preset Content-Type
'text/event-stream'`, intermitente: 2 de cada 6 abandonos. No lo causa la
compresión —se reproduce sin ella— pero la hace más frecuente al cambiar los
tiempos de escritura.

La raíz estaba en `handleUnexpected`. Cuando el cliente abandona el stream, el
código ya sabía que no era un incidente (`AsyncRequestNotUsableException`) y lo
trataba como tal… devolviendo un `ProblemDetail` que MVC intentaba renderizar
con el `Content-Type` ya comprometido del stream. No hay conversor para eso, el
advice fallaba, MVC lo anotaba con pila completa y caía al siguiente resolutor,
que producía el mismo 500. El estado no cambiaba; el ruido sí.

Ahora esa rama devuelve un `ResponseEntity` sin cuerpo: no se puede escribir en
un socket que ya no existe, así que no se pide renderizar nada. Los 500 normales
siguen devolviendo su documento de problema y emitiendo su incidente, con prueba
propia.

### Verificado

- `HttpCompressionTest` (5): lo que resuelve el `application.yml` real, ligado
  con `ApplicationContextRunner` como hace `ProductionProfileTest`, sin arrancar
  nada.
- `HttpCompressionLiveTest` (2): la **primera prueba del proyecto sobre un puerto
  real**. MockMvc no pasa por Tomcat, que es donde se comprime; un test MockMvc de
  esta función pasaría con la compresión apagada. Pide con y sin `Accept-Encoding`,
  descomprime el cuerpo y comprueba que es el mismo JSON. Cliente HTTP del JDK,
  no `TestRestTemplate`, para que nadie descomprima por debajo.
- `UnexpectedErrorHandlingTest` (3): el 500 genérico con su documento y su
  incidente; el stream abandonado sin cuerpo y sin incidente; y un resolutor
  centinela detrás del advice que registra si MVC tuvo que buscar otro. **Con el
  handler antiguo falla exactamente esa prueba y solo esa**: 2/3 antes, 3/3
  después.
- En vivo, con arreglo y compresión: **12 abandonos, 0 trazas** (antes 2 de 6).

Un detalle del arnés: la prueba de puerto real necesita
`spring.main.register-shutdown-hook=false`. Bajo la consola JUnit autónoma el
hook de apagado corría con el cargador de clases ya desmontado y Logback fallaba
al cargar su propio `ThrowableProxy`, una pila tras cada resumen verde. El
framework de pruebas cierra el contexto por sí mismo; el hook no tiene nada que
hacer ahí.


## [2.32.0] — 2026-09-21

La interpolación de parámetros de MySQL deja de ser un riesgo abierto: un único sitio la hace, pregunta el sql_mode y se comprueba sobre el texto que cruza la red.

### Por qué esta pieza y no otra

El almacén sigue sobre SQLite, y pasar `store.rs` a MySQL es una operación grande
que el ADR 0008 no prejuzga. Pero hay una parte de ese trabajo que conviene
resolver antes que ninguna, porque es donde un backend MySQL se rompe de verdad:
**el protocolo de texto no liga parámetros**. Los valores viajan dentro de la
propia sentencia, así que alguien tiene que escribirlos ahí, y si lo hace mal el
resultado no es un error: es una inyección o un dato mal guardado.

Eso es lo que entra ahora, aislado y probado, para que quien escriba el almacén
no tenga que volver a pensarlo.

### Añadido — valores, literales e interpolación

- `Value` (`Null`, `Int`, `Float`, `Text`, `Bytes`) con `Value::text` y
  `Value::optional_text`, que es la que hace falta para un `Option<&str>` de la
  capa de datos: `None` es NULL, no una cadena vacía.
- `Conn::query_params` y `Conn::execute_params`. `execute` —y con él el recuento
  de filas afectadas— es nuevo también: hasta ahora un paquete OK se descartaba
  sin leer cuántas filas había tocado.
- `interpolate`, que **recorre** la sentencia en vez de reemplazar `?`. Dentro de
  una cadena, de un identificador entre acentos graves o de un comentario —`--`,
  `#` y `/* */`— un `?` no es un marcador. Con un reemplazo global,
  `WHERE nota = '¿?'` se habría roto y, peor, el marcador de verdad se habría
  quedado sin parámetro: el fallo no sería un error sino un dato mal guardado.
  Si marcadores y parámetros no cuadran, falla en vez de adivinar.

### El `sql_mode` se pregunta, no se supone

Escapar bien depende de si el servidor está en `NO_BACKSLASH_ESCAPES`, y la
diferencia no es cosmética: en el modo habitual `'a\'` **no** cierra la cadena —la
barra escapa la comilla— y el texto sigue hasta la comilla siguiente, tragándose
de paso cualquier marcador. Con `NO_BACKSLASH_ESCAPES` la cadena termina ahí
mismo. Hay una prueba para cada lado.

Duplicar comillas y escapar barras a ciegas habría sido seguro contra inyección
en los dos modos, pero corrompería cada barra invertida de los datos en un
servidor configurado así. Por eso `Conn` pregunta `SELECT @@sql_mode` la primera
vez que interpola algo y lo recuerda; no se pregunta al conectar porque la
mayoría de las conexiones no interpolan nada.

### Verificado

Trece pruebas de unidad nuevas: un intento de inyección completo
(`'; DROP TABLE incident; --` queda dentro de un único literal), los caracteres
de control y su secuencia, los dos `sql_mode`, comillas duplicadas dentro de una
cadena, `?` dentro de cadena, de identificador y de los tres tipos de comentario,
marcadores que no cuadran en las dos direcciones, los literales de cada tipo —con
`1.0` y no `1`, que MySQL leería como entero—, los flotantes no finitos como NULL
porque MySQL no conoce NaN, y la cadena vacía distinta de NULL.

Y tres pruebas nuevas contra el servidor, que es donde está la diferencia: el
servidor de prueba **devuelve la sentencia tal como la recibió**, así que la
comprobación es sobre el texto que cruzó la red y no sobre lo que el cliente cree
haber escrito. Un test escrito por quien escribe el cliente comparte sus
malentendidos; este no.

Con todo: **261 pruebas de librería** (eran 248) y **7 de integración** (eran 4).
`make check` EXIT=0 con todas las puertas ejecutadas, Clippy `-D warnings` y
rustfmt limpios a la primera.

### Lo que sigue pendiente

El almacén. `db::Db` expone veinte métodos del modelo SQLite —`prepare`, `step`,
`column_*`, PRAGMAs, WAL—, `store.rs` tiene veintidós sentencias repartidas en
veintiún `prepare` y seis módulos dependen de ello. La interpolación ya no es el
obstáculo; el seam sigue sin tomarse y el ADR 0008 sigue sin prejuzgarlo.


## [2.31.0] — 2026-09-21

El servicio de auditoría se arranca con un comando: entra el guión que faltaba en la capa Bash y con él el objetivo make audit-rs-serve.

### Corregido — una referencia que no llevaba a ningún sitio

`scripts-agent-ai/audit-rs-dashboard.sh` abría su documentación diciendo que el
cuadro de mando «necesita el servicio arrancado (`make audit-rs-serve`)». Ese
objetivo **no existía**. La capa de PowerShell sí tenía `audit-rs-serve.ps1`
desde la 2.25.0; la de Bash y el `Makefile` nunca recibieron el equivalente. El
resultado era que en Linux y macOS no había forma documentada de levantar el
servicio, y la que estaba escrita llevaba a un objetivo inexistente.

Entra `scripts-agent-ai/audit-rs-serve.sh`, que replica el comportamiento del
`.ps1`: token obligatorio —sin él no arranca, porque aceptaría escrituras de
cualquiera—, aviso si mide menos de 32 caracteres, comprobación de puerto
ocupado antes de intentar nada, y `--port`, `--token`, `--bind` y `--db`. La
comprobación de puerto usa `/dev/tcp` de bash en vez de `ss` o `netstat`, que no
están en todas partes; si este bash no lo tiene, la comprobación no concluye nada
y el servicio falla al abrir el zócalo, que es donde se iba a enterar igual.

Una diferencia a conciencia con el resto de objetivos `audit-rs-*`: la ausencia
de toolchain aquí es un **error**, no un salto. `build`, `test` y `lint` se saltan
con aviso porque quien trabaja solo en la aplicación no necesita compilar Rust,
pero un script que dice «arrancado» sin haber arrancado nada es peor que uno que
se queja.

De paso: el objetivo compila en **release**, no en debug. Es lo que se va a
ejecutar de verdad, y el perfil de release del módulo ya está afinado. Se ha
alineado el `.ps1` para que las dos capas hagan lo mismo.

Y `make help` ya lista los tres objetivos que faltaban en `.PHONY` —`serve`,
`demo` y `dashboard`—, los dos últimos olvidados desde que se crearon.

### Añadido — guía de ejecución

El README del módulo tenía cuatro líneas de «puesta en marcha» que cubrían
compilar, probar y pasar el linter, y nada sobre ejecutar. Ahora está el
recorrido entero: arrancar el servicio, leer las credenciales que genera el
primer arranque, abrir el cuadro de mando, y enganchar la API con
`SERENITY_AUDIT_ENDPOINT` y el token. Incluye las dos rutas de ingesta con su
cabecera `x-ingest-token`, el `GET /health`, y el dato que no se adivina: el
cuadro de mando dibuja nueve series fijadas en `dashboard::DEFAULT_SERIES`, que
son exactamente las que emite `TechMetricCollector`; una métrica con otro nombre
se guarda igual, pero no aparece.

También se corrige el mapa `.ps1` ↔ `.sh` de `scripts/README.md`, que marcaba el
servicio sin equivalente en Bash y directamente no listaba el cuadro de mando.

### Verificado

El recorrido se ha ejecutado entero, no se ha escrito de memoria: servicio
arrancado con `make audit-rs-serve TOKEN=… PORT=8792`, salida de arranque
capturada (WAL activado, claves ajenas a 1, esquema migrado a la versión 1,
operador `admin` creado), tres métricas y dos incidentes enviados por `curl`
(`201` y `{"accepted":2,"received":2}`), el mismo envío **sin token y con token
equivocado rechazado con `401`**, `GET /health` contestando
`{"status":"ok","schema":1}`, y el cuadro de mando mostrando esos datos con sus
chispas. Comprobado también que `technical-audit-rs/data/` —base y credenciales—
queda fuera del repositorio por `.gitignore:15`.

`make check` EXIT=0 con todas las puertas ejecutadas, ShellCheck sin hallazgos
sobre el guión nuevo y el verificador de PowerShell en 29 ficheros · 0 problemas.


## [2.30.0] — 2026-09-21

El módulo de auditoría habla MySQL: cliente del protocolo escrito a mano y verificado contra un servidor que lo habla de verdad.

### Añadido — cliente del protocolo MySQL

El encargo pedía MySQL para la auditoría técnica, y chocaba de frente con una
regla del proyecto: esta crate no descarga nada. Un driver de MySQL habría sido
la primera dependencia externa del módulo, y justo la más difícil de justificar
—es código de red que habla con un servidor, exactamente la superficie que la
política de dependencias quiere mantener pequeña.

Así que `src/mysql.rs` (708 líneas) implementa el **protocolo de texto** sobre
`std::net::TcpStream`: tramas de tres bytes de longitud y uno de secuencia,
saludo v10, autenticación `mysql_native_password`, juego de resultados con sus
definiciones de columna, enteros y cadenas de longitud codificada en sus cuatro
formas, y paquetes OK, ERR y EOF. Cubre lo que el almacén necesita —consultas y
escrituras— y no cubre el protocolo binario de sentencias preparadas, ni TLS, ni
compresión, ni cambios de plugin a mitad de sesión. Cada uno de esos límites
está dicho en la documentación del módulo, no dejado a la intuición de quien lo
use.

Solo `mysql_native_password`, que es lo que usan MariaDB y MySQL hasta 5.7.
MySQL 8 pide `caching_sha2_password` por defecto: contra ese servidor la
conexión falla con un error que dice qué plugin se pidió y cuál se sabe
responder, en vez de intentarlo a medias.

Para eso hacía falta SHA-1, que no estaba. Entra en `crypto.rs` como
implementación directa de FIPS 180-4 §6.1.2 con los cuatro vectores oficiales en
las pruebas, incluido el del millón de «a». Es el mismo criterio que ya se
aplicaba a SHA-256: un algoritmo que se escribe a mano se verifica contra
vectores de quien lo especificó, no contra sí mismo.

### Lo que se pudo verificar, y cómo

Hasta ahora la posición era que el recorrido completo contra un servidor no se
podía comprobar en un entorno aislado. Eso ha dejado de ser cierto:
[`mysql-mimic`](https://pypi.org/project/mysql-mimic/) implementa el protocolo
en Python puro y se instala desde PyPI. No es MySQL, y la diferencia importa —no
valida dialecto, ni tipos de columna, ni InnoDB—, pero sí habla el protocolo, y
eso es justo lo que pone a prueba un cliente.

Con eso hay dos capas nuevas de pruebas:

- Una prueba de unidad levanta un **servidor de pega** en un puerto local,
  saluda con secuencia 0 y anota con qué secuencia responde el cliente. No
  necesita nada instalado y cierra el único hueco que las pruebas de trozos
  sueltos no podían cubrir: el diálogo.
- `tests/mysql_en_vivo.rs`, cuatro pruebas de integración que **solo corren si
  hay servidor**. Sin `SERENITY_AUDIT_TEST_MYSQL` avisan por stderr y se saltan;
  un test que finge comprobar algo es peor que uno que admite que no lo hizo.
  Comprobadas contra `tests/mysql_fixture.py` —un servidor mínimo de `mysql-mimic`
  que entra en el repositorio para que cualquiera pueda repetirlo— cubren la
  autenticación, un `SELECT` con sus nombres de columna, que un NULL no se
  confunde con una cadena vacía, y que una contraseña equivocada produce un
  error que dice que fue la autenticación.

**Tres defectos reales que solo aparecieron hablando con un servidor.** Merece
la pena dejarlos escritos, porque los tres pasaban todas las pruebas de unidad:

1. La respuesta de autenticación se enviaba con secuencia 0 en vez de continuar
   la del saludo. El servidor cerraba con `Expected seq(1) got seq(0)`, y desde
   el cliente eso se leía como unas credenciales malas.
2. El primer paquete de un juego de resultados pasaba por el mismo comprobador
   que la respuesta de autenticación. Un `SELECT` de una sola columna empieza
   por `0x01`, que no es ni un paquete OK ni un error: **la consulta más sencilla
   que existe fallaba**.
3. `max(13, longitud − 8).min(13)` para la segunda parte de la sal: el `.min(13)`
   dejaba la expresión en una constante. Con los 21 bytes habituales da igual;
   con un saludo mayor se habría truncado la sal.

Los tres están corregidos y el primero tiene su prueba. De paso, la comprobación
de que la longitud de una trama cabe en 24 bits ha dejado de ser un test para
ser una aserción de compilación junto a la constante, que es donde sirve de algo.

### Lo que **no** está hecho

El almacén sigue sobre SQLite. `db::Db` expone veinte métodos del modelo SQLite
—`prepare`, `step`, `column_*`, PRAGMAs, WAL—, `store.rs` tiene veintidós
sentencias y seis módulos dependen de ello: cambiarlo de sitio es una operación
grande, no un ajuste. Esta entrega deja el cliente listo y verificado; el
almacén sobre MySQL queda pendiente y marcado como tal en la tabla de estado del
módulo.

### Corregido — documentación del módulo

El README de `technical-audit-rs` llevaba varias versiones sin tocarse: marcaba
como pendientes el esquema, la ingesta, los operadores y las consultas (todas
hechas), daba un peso del binario que ya no era el real y documentaba dos
variables de entorno de las ocho que existen. La tabla de estado se ha reescrito
contando las pruebas que hay en el árbol —248 de librería más 4 de integración,
repartidas módulo a módulo— en vez de lo que se planeó, y la de configuración
está completa.


## [2.29.0] — 2026-09-21

El cuadro de mando ya está en el binario, y se ve contra datos reales.

### Añadido — `audit-rs dashboard`

Hasta ahora la interfaz no estaba donde parecía. El cuadro de mando existía y
estaba completo —resumen, histograma apilado, ranking de fuentes, tabla de
incidencias— pero solo lo ejercitaba `examples/demo.rs` con datos inventados:
`main.rs` arrancaba el servicio HTTP y nada más. No había forma de abrir el
binario y mirar nada, y las métricas que la aplicación empezó a enviar en 2.28.0
solo se podían consultar a mano por `/api/metrics`.

Dos módulos nuevos lo cambian:

- `client`, un cliente HTTP de unas cien líneas sobre `std::net::TcpStream`. El
  otro lado de `http`, que era solo servidor y no tenía nada que reutilizar.
  Pide `Connection: close` y lee hasta el fin del flujo: con unas pocas
  peticiones cada pocos segundos, la sencillez que se puede auditar vale más que
  ahorrarse un saludo TCP.
- `dashboard`, el cuadro de mando. Se conecta, inicia sesión y consulta las
  mismas rutas que cualquier otro cliente, así que puede mirar un servicio que
  está en otra máquina.

Nueve series por defecto, cada una con su chispa y su último valor, junto al
resumen y a las incidencias recientes. El dibujo está separado de la lectura:
`fetch` habla con la red y `render` no, así que todo lo que se puede romper al
componer la pantalla se prueba sin servicio, sin puerto y sin esperas.

### Dos decisiones

**Sin teclado, a propósito.** Leer teclas exige poner la terminal en modo crudo,
y eso sin crates significa FFI `unsafe` contra libc. En esta crate el `unsafe`
está confinado a `db` y el compilador vigila esa frontera; ampliarla para poder
pulsar `q` no vale lo que cuesta. El cuadro de mando se redibuja cada pocos
segundos y se sale con Ctrl-C, que la terminal ya gestiona sola.

**Un fallo de lectura se dibuja, no se oculta.** Si el servicio se cae mientras
alguien mira, el panel dice por qué no puede leer en vez de quedarse en blanco o
terminar el proceso. Justo cuando más falta hace mirar es cuando menos útil es
una consola muda.

### Sin TLS, y se dice

Solo `http`. El servicio escucha en `127.0.0.1` por defecto; ponerlo detrás de un
proxy con TLS es una decisión de despliegue. Implementar TLS sin crates no es
razonable y fingir que sí sería peor.

### Verificado contra el circuito completo

Los dos servicios levantados a la vez, tráfico real contra la API y el cuadro de
mando abierto encima: nueve series, 39 puntos, 66,8 ms de duración media, 180 MB
de heap, 32 hilos y dos incidencias verdaderas de acceso anónimo a zona
protegida. `cargo clippy --all-targets -- -D warnings` sin avisos, `rustfmt`
conforme y **244** pruebas (237 de biblioteca y 7 de documentación).

## [2.28.0] — 2026-09-20

La aplicación ya envía métricas al servicio de auditoría. Hasta ahora no lo hacía.

### Añadido — el productor que faltaba

`technical-audit-rs` tenía `POST /ingest/metrics`, la tabla `metric_sample`, la
retención, las consultas por serie y los 230 tests que las cubren. En el lado de
la aplicación, `HttpTechSignalSender` construía su URL así:
`URI.create(endpoint + "/ingest/incidents")`. Solo incidentes: no había Micrometer,
ni Actuator, ni nada que midiera. El cuadro de mando podía dibujar tendencias de
latencia y memoria de un servidor que nunca le había enviado un número.

Cinco clases cierran el circuito, todas en `observability/` y siguiendo el patrón
que ya había para los incidentes:

- `TechMetric`, el punto de una serie. Sin instant: lo sella el transporte, para
  que todas las muestras de una instantánea compartan momento en vez de
  repartirse por lo que tardó medirlas.
- `TechMetricSender` y `HttpTechMetricSender`, el mismo hueco y el mismo
  transporte que los incidentes. Comparten endpoint y token porque es el mismo
  servicio; pedir un segundo par de variables solo crearía una forma de
  configurarlas mal.
- `TechMetricCollector`, que agrega y publica.
- `RequestMetricsFilter`, que mide cada petición desde fuera de la cadena de
  seguridad, para que el tiempo incluya lo que se gasta en ser rechazada.

Doce series: peticiones, fallos de servidor y de cliente, duración media y máxima,
heap usado y máximo, hilos vivos, tiempo en marcha, y el estado de la propia cola
de incidentes —cuántos diagnósticos se están perdiendo, que hasta ahora era
silencioso.

### Dos decisiones que conviene que se vean

**Sin biblioteca de métricas.** Micrometer sería lo convencional y no es una mala
respuesta, pero este repositorio pide justificación por dependencia y para doce
series `java.lang.management` ya da los números. Si más adelante hace falta un
histograma, cabe aquí sin cambiar el contrato.

**Agregados, no una muestra por petición.** Una petición no produce un punto:
mueve un contador, y la instantánea los resume. Una muestra por petición haría
crecer el almacén de auditoría con el tráfico, que es justo lo que un servicio de
diagnóstico no debe hacerle al servicio que diagnostica. El precio es que la
distribución se resume en vez de conservarse.

La entrega no ocurre en el hilo del planificador: el de Spring es único y lo
comparten la caducidad de sanciones y el mantenimiento de IP de acceso, así que un
servicio de auditoría colgado retrasaría la moderación. La instantánea se entrega
a un hilo propio.

### Verificado de punta a punta, no solo por unidad

Seis pruebas nuevas sobre el colector —304 en total— y, lo que importa, los dos
servicios levantados a la vez con tráfico real contra la API: el auditor registró
las doce series, `http.requests` marcó 8 en la ventana de las ocho peticiones, y la
duración media pasó de 104 ms en frío a 13,7 ms después. Sin esto, la suite habría
pasado igual con el circuito roto.

### Lo que sigue sin existir

La interfaz. `technical-audit-rs` dibuja un cuadro de mando completo —resumen,
histograma apilado por nivel, fuentes, tabla de incidencias— y funciona, pero
solo lo ejercita `examples/demo.rs` con datos de ejemplo: el binario arranca el
servicio HTTP y nada más, y no hay pantalla de métricas. Las series se consultan
por `/api/metrics`. Es el siguiente paso, no uno dado.

## [2.27.0] — 2026-09-20

Primer bloque de cimientos: una configuración que se puede desplegar y puertas de
CI para lo que ya se comprobaba a mano.

### Añadido — perfil de producción

Hasta ahora existía un único `application.yml`, y en él convivían los valores de
desarrollo con los únicos valores que había. Tres de ellos no deben salir de una
máquina de desarrollo: la clave de firma JWT es un literal del repositorio,
`seed-demo-data: true` siembra cuentas con contraseñas escritas en el código, y
`server.error.include-message: always` le describe el fallo a quien lo provoca.

`application-prod.yml` no duplica la configuración: hereda de `application.yml` y
solo retira los valores por defecto que son peligrosos fuera de desarrollo. La
clave de firma y la URL pública se exigen por entorno; sin ellas la aplicación no
arranca. Los oríenes CORS quedan vacíos, que es el fallo seguro: el comodín
`https://*.e2b.app` solo tiene sentido para la previsualización del entorno.

Cinco pruebas fijan el contrato contra el fichero real, no contra una copia de sus
valores. Cuatro son obvias; la que importa es la primera, y salió de un fallo:
comprobar que el contexto arranca no demuestra nada aquí, porque un marcador sin
resolver llega a `AppProperties` como el texto `"${SERENITY_JWT_SECRET}"` y se
vincula sin queja a un `String`. Lo que rechaza la clave es la comprobación de
longitud del constructor de `JwtService`, así que la prueba construye un
`JwtService`. Verificado además arrancando la aplicación de verdad: sin la
variable falla con «La clave de firma JWT debe tener al menos 32 bytes», y con
ella arranca en 14,9 s, responde 200 en `/api/health` y devuelve 401 al admin de
demostración, que ya no se siembra.

### Añadido — puertas que existían como herramienta y no como puerta

`schema-map check` y `a11y-audit check` estaban escritas, probadas y documentadas
en el README, pero solo se podían invocar a mano: sin objetivo de Makefile no
entraban en `make check` ni en la CI, y una comprobación que depende de que
alguien se acuerde no comprueba nada. Ahora son `make schema-check` y
`make a11y-check`, y corren en los dos sitios.

El módulo de auditoría técnica no tenía **ninguna** puerta: ni compilar, ni
Clippy, ni sus 230 pruebas se ejecutaban en ninguna parte. Estaba registrado como
deuda (§9.1 del informe) y era el único componente del repositorio sin verificar.
El trabajo nuevo corre las tres cosas con `AUDIT_RS_STRICT=1`, que es lo que
convierte la puerta en puerta: sin esa variable, un toolchain que no se instale
produce un aviso y el trabajo pasa en verde sin haber comprobado nada. Comprobado
en las dos direcciones — sin la variable sale 0, con ella sale 1.

La superficie API cruzada se ejecuta ya en la CI. El README afirmaba que sí; no
era cierto, y ahora lo es.

### Corregido — `make help` ocultaba los objetivos con dígitos

El patrón que recoge los objetivos documentados era `^[a-zA-Z_-]+:`, sin dígitos.
`a11y-check` y `e2e` no aparecían en el catálogo: `e2e` llevaba oculto desde que
se escribió. Con `0-9` en la clase, `make help` lista los 32 objetivos que hay.

### Cambiado

`setup-web` admite `install-dependencies: "false"`. El trabajo de Rust necesita
`npm` porque el toolchain sale del registro de npm, pero no las 1.198
dependencias de la SPA; sin el conmutador se instalaban igual. La versión de Node
sigue declarándose una sola vez, que es para lo que existe la acción compuesta.

### Verificación

`make check` completo en verde: versión 2.27.0 en los cinco sitios · Checkstyle ·
**298** pruebas de la API · 395 de la SPA en 69 suites · política de dependencias ·
241 pruebas de `tools/` · Ruff · ShellCheck · superficie API con 0 llamadas rotas ·
esquema sin anomalías · contraste dentro de WCAG AA · auditor estático sobre 833
ficheros sin hallazgos · Clippy · rustfmt · 230 pruebas del módulo de auditoría.
Los flujos YAML se validaron con analizador, y el arranque en `prod` se comprobó
ejecutando la aplicación, con y sin el secreto.

## [2.26.0] — 2026-09-20

Ronda de orden: fuera lo muerto, nombres que dicen lo que hay y documentación que
cuadra con el código.

### Eliminado — `tools/journal-inspector`

No era redundante con otra herramienta: estaba muerta. Su cliente en vivo llamaba
a `/api/system/events` y `/api/system/logs`, que dejaron de existir en 2.22.0, y
su modelo mapeaba `event_journal` y `system_logs`, borradas en V34 y V35.

Lo que la hacía pasar por viva es lo que conviene recordar: sus 42 casos seguían
en verde. Se ejercitaban contra volcados NDJSON fijos, no contra la API, así que
una suite completa no podía notar que ya no había nada al otro lado. **Un test
que pasa no prueba que la funcionalidad exista.** Su función la cubre
`technical-audit-rs`, que es donde viven ahora esos datos.

`audit-viewer` no se toca: lee `audit_log` y consume `/api/admin/audit` y
`/api/admin/audit/export`, que existen. De paso queda explicado por qué esos dos
endpoints salían como «sin consumidor» en `make api-surface`: su consumidor es
una herramienta de escritorio, no el navegador.

### Cambiado — nombres que no decían lo que hay

- **`com.serenity.forum.forum` → `com.serenity.forum.category`.** Una tartamudez
  que además escondía el dominio: las once clases son de categorías. Su
  controlador, `ForumController`, estaba anotado con
  `@RequestMapping("/api/categories")` y todas sus rutas son de categorías; ahora
  se llama `CategoryController`, como el servicio que hay detrás. `ForumVisit` se
  queda como está: su nombre coincide con la tabla `forum_visits`, y cambiar solo
  la clase dejaría un desajuste con el esquema.
- **`RequestContext` → `ObservabilityContext`** y **`RequestContextFilter` →
  `CorrelationIdFilter`**. Chocaban con `org.springframework.web.servlet.support.
  RequestContext` y `org.springframework.web.filter.RequestContextFilter`; en
  `SecurityConfig` el import del proyecto se leía como uno del framework, y el
  código llevaba un párrafo explicando la colisión en vez de evitarla. Al no
  chocar ya nada, se pudo quitar también el `@Component("requestCorrelationFilter")`
  forzado, que solo existía para esquivar un conflicto de nombre de bean que el
  renombrado hizo desaparecer.

### Corregido — documentación que no cuadraba con el código

Cifras medidas, no supuestas: **293** tests de la API (el README decía 286 en dos
sitios), **395 en 69 suites** de la SPA (decía 408 en 71), **241** pruebas en los
siete paquetes Python de `tools/` (decía 283 cuando eran nueve), **28
controladores y 154 endpoints** (decía 30 y 159), migraciones **V1–V35** (`API.md`
decía V32 y el árbol del README V33). El ROADMAP anunciaba 373 tests Jest.

Donde un número solo adorna, se ha quitado en vez de mantenerlo: el árbol del
backend ya no cuenta ficheros de test. Y donde la cifra importa, el párrafo dice
ahora que la referencia es `make api-surface`, que es lo que las mide de verdad.

El `TECHNICAL-AUDIT.md` no se ha reescrito: es un informe fechado y sus tablas de
«resultado observado» son el registro de lo que se midió entonces. Solo se ha
actualizado el inventario de herramientas, que sí afirma algo vigente, y se deja
dicho por qué la suite no avisó de que `journal-inspector` estaba muerta.

### Verificación

`make check` completo en verde con todas las puertas ejecutadas, ninguna saltada:
versión 2.26.0 en los cinco sitios · Checkstyle · 293 tests de la API · 395 de la
SPA en 69 suites · política de dependencias · 241 pruebas de `tools/` · Ruff ·
ShellCheck · superficie API con 0 llamadas rotas · auditor estático sobre 831
ficheros sin hallazgos · Clippy sin avisos · rustfmt · 223 + 7 pruebas del módulo
de auditoría.

## [2.25.0] — 2026-09-20

El proyecto se puede desarrollar en Windows 10 sin WSL, sin Cygwin y sin Git Bash.

### Añadido — capa de PowerShell para el desarrollador

28 scripts `.ps1` en `scripts/`, PowerShell nativo compatible con el Windows
PowerShell 5.1 que trae Windows 10. No son un calco de los `.sh`: cada uno se ha
escrito decidiendo cómo se hace esa tarea en Windows.

- **Catálogo equivalente al `Makefile`**: `check.ps1` (todas las puertas, con
  resumen), `api-build|test|checkstyle|run`, `web-install|build|test|lint|start`,
  `tools-test|lint`, `version-show|check|next`, `api-surface`, `deps-check`,
  `audit-rs-build|test|lint|demo|serve`, `e2e`, `clean`, `help`.
- **`check-deps.ps1`**: diagnóstico de dependencias. En Linux los
  `bootstrap-*.sh` *descargan* lo que falta; eso no es trasladable, así que aquí
  se *informa*: versión detectada de cada herramienta y el comando de instalación
  concreto de lo que falta.
- **`selftest.ps1`**: autotest para ejecutar en la máquina real. Comprueba la
  lógica de `lib.ps1` caso a caso y, sobre todo, que `Invoke-Programa` propaga el
  código de salida real del programa (`cmd.exe /c exit 3`), que `Stop-ConError`
  sale con el código pedido y que las variables de entorno se restauran incluso
  si el bloque falla. Sale con 0 o 1, así que sirve de puerta.
- **`lib.ps1`**: rutas resueltas desde `$PSScriptRoot` (ningún script asume el
  directorio de trabajo), comprobación de dependencias *antes* de ejecutar, y
  `Invoke-Programa`, que comprueba `$LASTEXITCODE` siempre. Ese es el error más
  común al pasar de bash a PowerShell: un script que no lo mira termina en verde
  aunque la herramienta de dentro haya reventado, y una comprobación que miente
  es peor que no tenerla.
- **`scripts/README.md`**: función y dependencias de cada script, lo que no se
  puede migrar y por qué, y las instrucciones de arranque en Windows 10.

### Cambiado — `scripts/*.sh` pasa a `scripts-agent-ai/`

Los 12 scripts de shell se han movido con `git mv` a `scripts-agent-ai/`, que
queda reservado a la automatización de Linux y macOS y a la CI. No se ha borrado
ninguno. Se han actualizado **104 referencias** en `Makefile`, `ci.yml`,
`deps-cache.yml`, `CONTRIBUTING.md`, `pull_request_template.md`,
`dependabot.yml`, `tools/doctor` y nueve ficheros de documentación.

Dos de esas referencias no eran cosméticas. `tools/guard/tests/golden.sh` lleva
una directiva `# shellcheck source=../../../scripts/lib.sh` que habría quedado
apuntando a un fichero inexistente. Y `shellcheck_check` recorría
`$REPO_ROOT/scripts`, así que tras el movimiento no habría auditado nada y habría
informado de éxito en vacío.

`scripts/e2e` no se mueve: es un paquete de Node, funciona igual en Windows y es
del desarrollador, no del agente.

### Decisión — en Windows se usa Maven, no el bundle offline

Los `.sh` compilan con `javac` contra un paquete de dependencias descargado
aparte. Ese paquete contiene un **JDK de Linux** y une el classpath con `:`, que
en Windows es `;`; además `rust_target()` deriva la tripleta con `uname` y aborta
fuera de Linux y macOS. Ninguna de esas rutas es portable, así que los `.ps1`
pilotan Maven, npm, Python y cargo, que es lo que ya hace la CI. Por eso no
existe `bootstrap-deps.ps1`: no haría falta.

Como consecuencia `api-build.ps1` pasa `-Dcheckstyle.skip=true`: el `pom.xml`
liga `check-style` a la fase `validate` y `mvn package` lo dispararía, rompiendo
la separación del `Makefile` entre compilar y comprobar estilo.

### Limitación conocida — dos puertas no se ejecutan en Windows

`check.ps1` cubre **11 de las 13 puertas** de `make check`. `lint-sh` (ShellCheck
sobre los `.sh`) y `audit` (el auditor estático en Zig) necesitan binarios que
los instaladores del proyecto solo reparten para Linux y macOS. El script las
lista al final como **«NO COMPROBADO»**, nunca como correctas: una comprobación
que se salta en silencio parece que cubre algo que no cubre. Las ejecuta la CI.

### Verificación de esta capa

Los `.ps1` **no se han ejecutado en Windows**: se escribieron en un entorno Linux
sin PowerShell instalable. Lo comprobado es estático y real: sintaxis de los 28
ficheros con la gramática de PowerShell (`tree-sitter-powershell`, que
autoverifica rechazando cuatro fragmentos rotos antes de validar nada),
colisiones con variables automáticas, BOM UTF-8 y convenciones
(`scripts-agent-ai/ps1-verificar.py`). La comprobación en ejecución queda para
`selftest.ps1` en la máquina de destino.

Ese chequeo estático ya ha cazado un fallo real: un parámetro llamado `$Host`,
que es una variable automática de solo lectura y habría hecho que `web-start.ps1`
reventara al cargarse.

### Corregido — documentación que citaba ficheros inexistentes

- `docs/ARCHITECTURE.md` presentaba como «scripts que son contrato»
  `test-backend.sh`, `checkstyle-backend.sh` y `run-backend.sh`. No existen: la
  nomenclatura cambió y la documentación no. Ahora cita los nombres reales.
- El mismo fichero anunciaba «122 tests» de backend y «90 tests Jest»; son 293 y
  395. El `README.md` decía «286 tests» y «33 migraciones (`V1`–`V33`)»; son 293 y
  35 (`V1`–`V35`).

## [2.24.1] — 2026-09-20

Arreglado un fallo de compilación y, sobre todo, el hueco que dejó pasar el fallo.

### Corregido — `mvn spring-boot:run` no arrancaba

- **Nueve métodos de `TechSignalEmitterTest` violaban la regla `MethodName`.** Estaban
  en castellano con guiones bajos y acentos (`una_señal_emitida_llega_al_servicio`) y la
  regla del proyecto exige `^[a-z][a-zA-Z0-9]*$`. Renombrados a camelCase en inglés, que
  es la convención de **toda** la suite Java del repo: los nueve eran los únicos métodos
  de prueba del proyecto que no la seguían. Se ha corregido el código y no la regla,
  porque relajar `MethodName` para acomodar una excepción habría sido convertir un
  descuido en convención.

### Corregido — la verificación no comprobaba lo que comprueba el build

Esto es lo que de verdad importaba. El fallo llevaba dos rondas en el repositorio y
`make check` daba verde, por dos razones que se suman:

- **`make check` no incluía `api-checkstyle`.** El objetivo listaba `api-test`,
  `web-test`, `web-lint`, `deps-check`, `tools-test`, `tools-lint`, `lint-sh`,
  `api-surface`, `audit` y los de Rust. Checkstyle no estaba.
- **La CI tampoco.** El puesto de Java solo ejecuta `scripts-agent-ai/api-test.sh`, y ni ese
  script ni `api-build.sh` invocan Checkstyle.

El resultado es que **la única cosa que imponía el estilo era Maven**, que lo ata a la
fase `validate`. Quien verifica con `make check` y quien construye con `mvn` no estaban
comprobando lo mismo, y esa diferencia es justo donde se cuelan los fallos. Una regla
que la puerta de verificación no comprueba es una regla que se rompe en cuanto alguien
deja de pasar por Maven.

- **`api-checkstyle` entra en `make check`**, como primer paso.
- **La CI gana un paso de Checkstyle** antes de la suite, en su propio paso para que un
  fallo de estilo no se confunda con un fallo de pruebas.

### Corregido — el propio arreglo traía un error

- El nombre del paso nuevo de la CI era
  `Checkstyle (mismo alcance que el pom: src/main y src/test)`, y **ese dos puntos
  rompe el YAML**: el analizador lo lee como un mapa anidado y el fichero deja de
  parsear, con lo que ningún puesto de la CI habría corrido. Cambiado a un nombre sin
  dos puntos. Se detectó validando el fichero con un analizador de verdad en vez de
  dando por buena la indentación a ojo.

### Corregido — las versiones llevaban tres rondas desincronizadas

- **`package-lock.json` y el distintivo de versión del README seguían en 2.21.1** mientras
  `pom.xml` y `package.json` iban ya por 2.24.0. `make version-check` lo detecta, pero
  **ese objetivo tampoco estaba en `make check`** —y sí está en la CI—, así que las tres
  rondas anteriores habrían fallado en el puesto de verificación de versiones.
- **`version-check` entra en `make check`**, como primer paso. Ahora la versión cuadra en
  los cinco sitios que la herramienta vigila.

### Verificación

`bash scripts-agent-ai/api-checkstyle.sh` en verde sobre `src/main/java` **y** `src/test/java`
(con Checkstyle 10.12.4, la misma versión que fija el pom, así que el script reproduce
lo que ve Maven). `TechSignalEmitterTest` 9 de 9 tras el renombrado. `make check` en
verde **con `version-check` y `api-checkstyle` ya dentro**, `make version-check`
confirmando que la versión cuadra en los cinco sitios, y `ci.yml` validado como YAML con
13 puestos.

## [2.24.0] — 2026-09-20

Interfaz de la consola de auditoría: el lienzo, las gráficas y el cuadro de mando.

### Añadido — `technical-audit-rs/src/ui/`

Una interfaz de **terminal a pantalla completa**, en Rust y sin dependencias. No es
una ventana del escritorio y conviene decir por qué: esta caja no descarga nada de
crates.io —se compila con la red cortada y su superficie de suministro es cero—, y
eso descarta todos los marcos de interfaz gráfica de Rust, que son externos. Lo que
queda es dibujar sobre un terminal, que no necesita ninguna biblioteca.

La separación que hace que sea verificable:

```text
datos ──> estado de la vista ──> lienzo de celdas ──> ANSI ──> terminal
          (puro)                 (puro)              (puro)   (efecto)
```

Solo el último paso toca el mundo. El resto son funciones de datos a datos y están
probadas celda a celda: 72 pruebas nuevas.

- **`screen`** — el lienzo: celdas, estilos, recuadros con título, partición de
  áreas y recorte. Las dimensiones se acotan a 1×1 porque un terminal puede
  informar de cero columnas a mitad de un redimensionado, y un lienzo de ancho cero
  convertiría cada cálculo de posición en una resta desbordada.
- **`ansi`** — el volcado. Solo emite un cambio de estilo cuando el estilo cambia
  (pintarlo en cada celda multiplica el repintado por cuatro o cinco, y por SSH eso
  se ve como parpadeo) y resetea **al final de cada fila** y no del lienzo, para que
  un `kill -9` a mitad de un repintado no deje el terminal del operador tintado.
- **`theme`** — el color por significado, en un solo sitio. Cada nivel lleva además
  su letra, porque el color no puede ser el único canal: el par rojo/verde es justo
  el que menos se distingue, y una consola donde «se ve por el color» excluye.
- **`charts`** — chispas, histogramas apilados por nivel y barras con su cifra.
  Las barras se escalan contra el máximo de lo mostrado, que es una decisión con
  trampa, y por eso **cada barra lleva su número**: la forma orienta, el número
  informa.
- **`format`** — conversión de época a fecha civil hecha a mano (algoritmo de
  Hinnant) porque sin dependencias no hay `chrono`. Todo en UTC y no en la zona del
  operador: una consola de diagnóstico compara la hora del incidente con la de los
  registros del servidor, y esos están en UTC.
- **`examples/demo.rs`** — cuadro de mando de ejemplo (`make audit-rs-demo`, con
  `ANSI=1` para color). Los datos son inventados **y se dice en la cabecera**: una
  consola de diagnóstico que muestra cifras de ejemplo sin marcarlas es peor que
  ninguna.

### Cambiado

- **`scripts-agent-ai/audit-rs-test.sh` pasa a `cargo test --all-targets`.** No es un
  adorno: un `cargo test` a secas **compila** los ejemplos pero **no ejecuta** sus
  pruebas, y ahí vive la prueba de humo de la composición. Sin esta bandera esas
  pruebas existirían sin correr nunca. Las de documentación se pasan en una segunda
  invocación, porque `--all-targets` las deja fuera.
- **Nuevo objetivo `make audit-rs-demo`** y su script, siguiendo el patrón del resto
  de objetivos de Rust (cargan el toolchain vía `lib.sh` en vez de suponer que
  `cargo` está en el `PATH`).

### Decidido a conciencia

- **Aritmética entera en las gráficas, no proporciones en coma flotante.** Clippy
  pedía revisar las conversiones, pero la razón de fondo no es el lint: así el
  escalón que le toca a un valor no depende de cómo redondee la coma flotante, que
  es distinto entre plataformas. Dos consolas mirando los mismos datos deben dibujar
  el mismo pico.
- **`display_width` no cubre glifos de ancho doble** (chino, japonés, coreano) ni
  emojis: se contarían como una columna cuando ocupan dos. Se deja así dicho en la
  documentación del módulo, porque la tabla completa de anchos de Unicode sin
  dependencias sería más código del que merece un caso que esta consola no produce.

### Corregido

- **`cargo test` no ejecutaba las pruebas de los ejemplos**, como se explica arriba.
- **`titled_border` no rodeaba el título de espacios** aunque su documentación decía
  que sí: salía `┌Incidencias─┐`, que parece un fallo de dibujo.
- **Un desvío de reloj de pocos segundos se señalaba como «reloj adelantado».**
  Ahora hay una tolerancia de 60 s: avisar por el ruido de sincronización
  acostumbraría a ignorar el aviso, y entonces el desvío grande —el que sí indica un
  servidor mal puesto en hora— pasaría desapercibido.

### Verificación

`make check` en verde: API 293 pruebas, SPA 395 pruebas en 69 suites, Checkstyle y
ESLint limpios, `api-surface` con 0 rutas rotas, auditor con 884 ficheros y 0
hallazgos, y el módulo de auditoría con **230 pruebas** (223 de biblioteca y 7 de
composición), Clippy sin avisos y `rustfmt` limpio.

## [2.23.0] — 2026-09-20

Fuera el espejo que nadie leía; dentro el rastro que faltaba.

Dos consecuencias de la ronda anterior quedaron abiertas y se resuelven aquí.

### Eliminado — `event_journal`

- **Migración `V35__drop_event_journal.sql`** y, con ella, `JournalEvent`,
  `JournalDtos`, `EventJournalRepository`, `EventJournalService` y
  `ObservabilityMaintenance`, que no hacía otra cosa que purgarla.
- La tabla era un espejo y los espejos son lo que se desincroniza. `AuditService.record`
  escribía cada entrada dos veces: en `audit_log` y en el canal `audit` de aquí.
  `ModerationService.log` hacía lo mismo con `moderation_log` y el canal `moderation`
  —su propio comentario lo llamaba «espejo». El canal `security` llegaba a través de
  `AuditService`, así que también estaba ya en `audit_log`. Y nada la leía: su única
  ventana era la consola técnica retirada en 2.22.0.
- **Lo que no se ha perdido con ella**: el identificador de correlación, que era lo único
  que esta tabla guardaba y las otras no. Es lo que ata todas las entradas de una misma
  petición, así que `AuditService` lo añade ahora al detalle como `rid=…`, **reservando
  el sitio antes de truncar** para que un detalle largo no lo empuje fuera de la columna
  y deje la entrada con aspecto de completa habiendo perdido justo la parte que la hace
  trazable. Tirar un duplicado es un ahorro; tirar trazabilidad no lo sería.

### Añadido — las negativas por permiso dejan rastro

- **`AuthRejectionAuditor.recordPermissionDenied`**: una fila por actor y permiso, con
  dirección y clave solicitada, dentro de la misma ventana de 60 segundos que ya usaba
  el auditor de rechazos.
- **`PermissionService.require`** la registra antes de lanzar el 403. No era decorativo
  que faltara: todas las rutas de administración se vigilan con permisos granulares en
  lugar de con una regla de rol en la cadena de filtros —y ese modelo es el correcto,
  porque un moderador tiene unos permisos y no otros—, lo que convertía a este punto en
  el único lugar donde un intento rechazado podía quedar testimoniado. Se lanzaba y se
  olvidaba. Sondear la administración era invisible.
- La ventana importa aquí más que en ningún otro sitio de esa clase: una consola que
  pinta varios widgets prohibidos a la vez escribiría una fila por widget.
- La escritura de auditoría abre su propia transacción, así que la negativa deja su fila
  incluso cuando la transacción de quien la provoca se revierte.

### Cambiado

- **`AuditService`** ya no depende del diario, y **`ModerationService`** ya no escribe el
  espejo.
- **Los tests** pasan a observar `audit_log` y `moderation_log` en lugar del diario. Es
  además la observación correcta: afirmar contra un duplicado prueba que el duplicado se
  escribió, no que el hecho quedó registrado.

### Verificación

`make check` en verde: API **293 pruebas**, Checkstyle sin violaciones, SPA 395 pruebas en
69 suites, ESLint limpio, build de producción correcto, `api-surface` con 0 rutas rotas,
auditor con 884 ficheros y 0 hallazgos, y `technical-audit-rs` con 149 pruebas, Clippy y
`rustfmt` limpios. El esquema queda en **35 migraciones, 43 tablas y 544 columnas**.

## [2.22.0] — 2026-09-20

La observabilidad técnica sale de la aplicación y pasa a ser un servicio propio.

Hasta ahora el foro hacía tres cosas a la vez: servir el foro, guardarse sus propios
incidentes técnicos y exponérselos a quien tuviera el rol de administrador. Las dos
últimas no le correspondían. Un administrador de la comunidad podía leer la traza
interna del backend —rutas, estados, mensajes de excepción— desde la consola del foro,
con la misma sesión con la que modera. Esta versión corta ese camino: la aplicación
emite los incidentes y se olvida de ellos.

### Añadido — emisión hacia el servicio de auditoría

- **`observability/TechSignal`**: la señal plana que cruza la frontera. Nivel, origen,
  mensaje, detalle, actor, ruta, método, estado, correlación y anfitrión, con recorte
  de longitudes y nivel normalizado. Es un `record` sin comportamiento porque su única
  tarea es viajar.
- **`observability/TechSignalEmitter`**: cola acotada (1024) y un hilo demonio que
  entrega en lotes de 32. `emit()` solo hace `offer`: nunca bloquea y nunca lanza.
  La cola es acotada a propósito —una ilimitada convertiría un servicio de auditoría
  caído en un desbordamiento de memoria del foro, que es justo lo que no debe pasar.
  Tras tres fallos seguidos espera cinco segundos, para no quemar CPU ni saturar el
  registro durante una caída larga.
- **`observability/HttpTechSignalSender`**: transporte sobre `java.net.http`, sin
  dependencias nuevas. Un 4xx descarta el lote y lo cuenta como entregado: reintentar
  una petición mal formada solo repetiría el mismo error. Un 5xx o un fallo de red
  sí se considera no entregado.
- **`observability/TechIncidentRecorder`**: sustituye la mitad de escritura de
  `SystemLogService`. Mismo umbral que antes —500 y superiores como `ERROR`,
  401/403/429 como `WARN` de origen `security`, el resto ignorado— para que el cambio
  de destino no cambie qué se considera incidente.
- **Configuración** `serenity.audit.*`: endpoint y token de ingesta por variable de
  entorno, **sin valores por defecto**. Si falta cualquiera de los dos, el bean de
  transporte no se crea y el emisor se desactiva en silencio en lugar de romper el
  arranque. El token no lleva default a la vista de que el despliegue de demostración
  tiene `seed-demo-data: true`.

### Eliminado — el almacenamiento y la exposición técnicos

- **`system_logs`** (V24) y las cinco clases que la envolvían: `SystemLog`,
  `SystemLogService`, `SystemLogController`, `SystemLogRepository`, `SystemLogDtos`.
- **`EventJournalController`**: era la puerta HTTP del diario. El diario sigue dentro
  de la aplicación, pero ya no se sirve.
- **Migración `V34__drop_system_logs.sql`**: borra la tabla **y** las filas del canal
  `system` en `event_journal`, que eran una segunda copia de los mismos incidentes.
  Borrar la tabla y dejar la copia habría sido esconder el dato, no eliminarlo.
  Es una migración nueva en lugar de una edición de V24: una migración que ya se
  ejecutó en la base de alguien no se puede reescribir sin que Flyway se niegue a
  arrancar.
- **`/api/system/**`** desaparece de `SecurityConfig`. Las rutas caen ahora en el 404
  que recibe cualquier ruta desconocida, que es lo que «esto ya no existe» debe parecer
  desde fuera.
- **Consola de administración**: fuera las pestañas «Registros del sistema» y «Diario
  de eventos», sus cinco llamadas en `ForumApiService`, los modelos `SystemLog`,
  `SystemLogStats` y `JournalEvent`, y sus estilos y especificaciones.
  `admin.component.ts` baja de 974 a 782 líneas y su plantilla de 1039 a 742, con lo
  que el componente sale del borde del límite de tamaño del auditor.

### Cambiado

- **`RestExceptionHandler` y `SecurityRejectionHandler`** escriben ahora en el emisor
  en lugar de en el servicio de registro.
- **`ObservabilityMaintenance`** purga solo el diario. El recibo del barrido pasa al
  canal `audit` con la acción `journal_purged`: antes iba al canal `system`, que ya no
  existe, y un recibo de limpieza escrito en el canal que se está limpiando no tiene
  dónde quedar.
- **Los tests de correlación** (`AccessFlowTest`, `ReportQueueFlowTest`,
  `ClientErrorContractFlowTest`) leían `/api/system/events` como ventana de
  observación. Ahora consultan el repositorio del diario y el emisor directamente, que
  es además la observación más honesta: prueba la decisión que toma la aplicación, no
  el almacenamiento que ahora es de otro.

### Corregido

- **Un lote de señales no entregado no se contaba como perdido.** `droppedCount()`
  solo sumaba lo descartado por cola llena, así que la métrica que existe para revelar
  una caída marcaba cero justo durante la caída. Lo detectó el tercer test del emisor.
- **`TechSignalEmitter` no arrancaba.** Tenía dos constructores —el de inyección y uno
  de paquete para los tests— y sin `@Autowired` Spring pedía uno sin argumentos que no
  existe. Fallaban 180 pruebas de integración con el contexto caído.

### Notas de arquitectura

- **Al quitar `/api/system/**` no quedó ninguna regla de rol en la cadena de filtros.**
  El denegador de acceso pasa a ser una red de seguridad en lugar de una ruta activa,
  y con él el rastro `request_forbidden` que escribía. La propiedad sigue siendo
  valiosa —es el rastro de quién sondea rutas de administración—, así que se prueba
  contra el manejador directamente en lugar de eliminar la cobertura. Si en el futuro
  se añade una regla de rol, la red ya está verificada.
- **Un 403 por permisos del dominio no genera señal técnica**, y es lo correcto: que a
  alguien le falte un permiso es el foro funcionando, no un incidente. Enviarlo al
  servicio de auditoría enterraría los fallos reales bajo negativas rutinarias, que es
  justo el ruido que esta separación viene a evitar.

### Verificación

`make check` en verde: API **294 pruebas** y 385 clases, Checkstyle sin violaciones,
SPA **395 pruebas** en 69 suites, ESLint limpio, build de producción correcto,
`api-surface` con **0 rutas rotas**, auditor con 889 ficheros y 0 hallazgos, y el
servicio de auditoría con **149 pruebas**, Clippy y `rustfmt` limpios.

## [2.21.1] — 2026-09-20

Limpieza: fuera el peso muerto y los inventarios duplicados.

### Eliminado — código muerto comprobado

- **`poll/PollOptionRepository`**: un repositorio Spring Data que nadie inyectaba y cuyo
  único método, `findByPollIdOrderByPositionAsc`, no se llamaba en ningún sitio. Las
  opciones de encuesta ya se cargan por `Poll.options`, que es
  `@OneToMany(cascade = ALL, orphanRemoval = true, fetch = EAGER)` con
  `@OrderBy("position asc")`: exactamente lo que prometía el método. Era el único
  repositorio muerto de los 45 del proyecto.
- **`describeHttpError`** (`core/api-error.interceptor.ts`): 27 líneas exportadas que
  traducían un error HTTP a un mensaje legible, sin ninguna llamada —tampoco de su propio
  spec. El interceptor nunca la usó.
- **Los iconos `home` y `send`** del catálogo de `IconComponent`: cero referencias en
  plantillas y componentes. Los otros diez candidatos que dio el recuento eran falsos
  positivos (reacciones, barra del editor y el `selector` del propio componente).

### Eliminado — inventarios que se mantenían a mano en tres sitios

- **`docs/ARCHITECTURE.md`** llevaba copias manuales del inventario de herramientas, de los
  paquetes del backend y de los componentes del frontend, y las tres se habían
  desincronizado: la de herramientas listaba 4 de las 9 y las presentaba como «los tres»;
  la de paquetes había perdido `access`, `mood`, `security` y `tag`; la del frontend
  enumeraba un `toast-outlet` que no existe —el real es `feedback-outlet`— y omitía
  `focus-on-show` y `reading-nudge`. Salen las tres tablas y quedan los enlaces al
  inventario canónico más el razonamiento arquitectónico, que es lo que no caduca.
- Con eso el inventario pasa a tener **un solo sitio por cosa**: `tools/README.md` para las
  herramientas (al que se le añadió `api-surface-map`, la que faltaba), el `README` para la
  estructura y `docs/TECHNICAL-AUDIT.md` para el recuento medido.

### Corregido

- **`docs/SCHEMA.md`** declaraba 32 migraciones y última `V32` cuando son 33 y `V33`.
  Regenerado con `tools/schema-map`; el documento es autogenerado y ahora es idéntico a lo
  que produce la herramienta. `schema-map check` no lo detectaba porque solo valida
  anomalías estructurales, no la vigencia del fichero.

### Sin cambios — analizado y no eliminado

- Los nueve `tools/` están vivos y no son unificables: `journal-inspector` y
  `audit-viewer` parecen lo mismo y no lo son (leen `event_journal` y `audit_log`, tablas
  distintas, con endpoints y propósitos distintos).
- Los ocho endpoints del backend sin consumidor en el frontend siguen siendo capacidad por
  delante de la interfaz, no código muerto; tres están en la hoja de ruta.
- `ClientAddressPolicy` no se inyecta en ningún sitio pero **no** está muerto: su
  constructor entrega la topología de proxy al resolutor de direcciones. Borrarlo
  desactivaría `trusted-proxy-hops` en silencio.
- Cero SCSS sin importar, cero assets huérfanos, cero scripts sin referenciar, cero
  objetivos del `Makefile` sin usar, cero DTOs sin referencia, cero artefactos de build en
  Git y cero claves de configuración muertas. El detalle del método, en
  `docs/TECHNICAL-AUDIT.md`, apartado 12.

## [2.21.0] — 2026-09-20

Revisión sistemática por módulos: acceso y seguridad primero, moderación después. Cada
módulo se lee entero, se prueba contra la API en marcha con peticiones reales —mutaciones
incluidas— y se arregla lo que aparece, con su prueba.

### Corregido — cualquier miembro podía silenciar a cualquier otro

- **El silencio y su levantamiento no preguntaban quién llamaba**: los dos endpoints
  (`POST /api/moderation/users/{nombre}/mute` y `…/unmute`) delegaban en el servicio sin
  exigir permiso alguno, y la puerta del servicio solo comprobaba la jerarquía —si el
  *objetivo* era del equipo—, de modo que la respuesta para un miembro apuntando a otro
  miembro era siempre sí. Comprobado en vivo antes del arreglo: una cuenta recién creada
  silenciaba a otra durante 24 horas (204) y luego le levantaba el silencio, sin más rastro
  que la línea del registro de moderación. La suspensión estaba protegida; su hermana
  pequeña, no.
- **El permiso vive ahora en la puerta, no en quien la llama**: `requireManageable` exige
  `moderation.bans` antes de cargar siquiera al objetivo, así que un llamador sin permiso no
  aprende nada de la cuenta a la que apuntó. Lo mismo hace `BanService.lift(identificador, …)`,
  la tercera salida de una suspensión —la que usa una apelación aceptada—. Los endpoints del
  silencio exigen el permiso también en el controlador, como sus vecinos de suspensión, para
  que la superficie se lea completa en un solo archivo.
- **La delegación sigue en pie**: el catálogo permite que un administrador conceda
  `moderation.bans` a un miembro que no es del equipo, y la puerta honra esa concesión en vez
  de mirar solo el rol. Verificado concediendo, silenciando y revocando.
- **Dos delegaciones muertas, fuera**: `UserAdminService.ban/unban` no las llamaba nadie —el
  controlador usa `StaffTools.bans()`— y eran lo único que ataba ese servicio a `BanService`.
- **Pruebas**: `SanctionAuthorityTest` (un miembro no sanciona a otro, el equipo silencia y
  levanta, solo un administrador silencia al equipo, la delegación funciona, nadie se sanciona
  a sí mismo) y 14 comprobaciones contra la API en marcha, incluida que la miembro silenciada
  no puede abrir hilo y vuelve a poder en cuanto se levanta.

### Corregido — las sanciones de cada miembro eran públicas

- **La tarjeta compacta de miembro llevaba `banned` y `mutedUntil` a todo el mundo.** Es
  el payload que más viaja de la API: la lista pública de miembros y la búsqueda —las dos
  abiertas sin cuenta—, la ficha de autoría de cada mensaje, los participantes de una
  conversación, los seguidores de un perfil. Cualquiera podía enumerar quién estaba
  suspendida o silenciada, y hasta cuándo. Comprobado en vivo antes del arreglo: con una
  miembro silenciada, una petición anónima a `/api/members` devolvía su `mutedUntil` exacto.
- **Los datos de moderación vuelven a ser del equipo.** Los dos campos se rellenan solo
  para la propia miembro —que tiene todo el derecho a conocer su estado— y para quien
  modera, con el mismo patrón que la presencia usa dos líneas más arriba en el mismo
  mapeador: ahí ya se ocultaba `lastSeenAt` cuando la miembro elegía navegar en privado.
  Decide un único punto de paso, `UserMapper.toCard`, por las veinte superficies que lo
  usan, en vez de veinte sitios donde acordarse.
- **El equipo no pierde nada.** La consola de moderación lee las sanciones de su propio
  expediente (`MemberContextDto`), cerrado por permiso y no por rol, así que una moderadora
  delegada sigue viendo el dossier completo; lo que desaparece es la ficha «Silenciado» o
  «Suspendido» en el perfil y en la tarjeta flotante cuando quien mira no es del equipo. El
  menú de moderación del perfil no cambia: ya era solo para el equipo.
- **Pruebas**: `MemberCardPrivacyTest` —un silencio no se publica ni en el perfil ni en la
  búsqueda, otra miembro no lo ve, el equipo y la afectada sí, una suspensión tampoco se
  publica y al levantarla no queda nada— y 14 comprobaciones contra la API en marcha,
  incluidas las lecturas sin sesión.

### Arreglado — el auditor propio leía las salidas de build

- **La caché de Angular no está en Git pero sí en el disco** de cualquiera que ejecute la
  SPA, y el auditor la rastreaba: nueve de sus diez hallazgos eran chunks empaquetados de
  Vite y ficheros que nadie ha escrito aquí. Un auditor con ruido es un auditor que se deja
  de leer, así que las salidas de build de cada herramienta —`.angular`, `out-tsc`, `venv`,
  `build`, `zig-cache`, las cachés de pytest, mypy y ruff— se saltan siempre, igual que ya
  se saltaban `node_modules` o `target`, con su prueba. La base de datos en tiempo de
  ejecución (`apps/api-java/data/`) se aparta en `.guard`, que es donde viven las
  exclusiones con nombre y apellido, y allí queda su motivo escrito.
- **De 10 hallazgos en 976 ficheros a 1 en 887.** El que queda es verdadero: la plantilla
  del panel de administración pasa de las mil líneas y va en la hoja de ruta del módulo de
  administración.
- **Y la concordancia**: el resumen decía «1 hallazgos» cuando había uno solo. Cada
  sustantivo lleva ahora su número, en la salida de texto y en la que se publica como
  anotación de GitHub Actions.

### Corregido — una prueba que caducaba con el calendario

- **El plazo del silencio se escribía con una fecha fija y se comparaba con el
  reloj de pared**: `WriteAccessTest` fijaba la vuelta en las diez de la mañana del
  20 de septiembre de 2026 y esperaba el rechazo, así que la prueba pasó de verde a
  roja en cuanto ese instante dejó de ser futuro —duró diez horas—. El texto del
  plazo no depende del día en que se ejecute la suite; su caducidad, sí.
- **El instante se entrega en la llamada**: `WriteAccess.requireWritable(miembro,
  ahora)` y `ForumUser.isMuted(ahora)` reciben el reloj, y los puntos de producción
  siguen con el de pared a través del método de siempre. Con el instante fijado se
  prueban además dos cosas que antes no se podían: que el plazo cruza la fecha de
  UTC hacia la zona de la comunidad —las 23:30 del 14 en UTC son la 1:30 del 15 en
  Madrid— y que «hasta las diez» incluye las diez en punto.

### Corregido — dos cabos sueltos del perímetro

- **El modo privado abría más puertas de las que declaraba**: las rutas de
  arranque se comparaban por prefijo, así que `/api/site` dejaba pasar cualquier
  cosa que empezara igual —un `/api/site-settings` añadido mañana heredaría una
  puerta que nadie le dio—. Ahora `/api/site` y `/api/health` se comparan enteras
  y solo `/api/auth/` sigue siendo prefijo, con su barra.
- **Faltaba HSTS**: la API va detrás de un proxy que termina el TLS, de modo que
  la petición llega como HTTP plano aunque la conexión del miembro no lo fuera, y
  la cabecera que escribe Spring Security por defecto solo sale cuando el contenedor
  ve la petición segura. Se escribe cuando la petición lo es o cuando el proxy dice
  `X-Forwarded-Proto: https`, con un año y los subdominios; `preload` queda fuera
  porque es una puerta de una sola dirección. Por HTTP plano no se envía: ningún
  navegador la honraría.
- **Pruebas nuevas**: los dos filtros carecían de ellas. `SecurityHeadersFilterTest`
  fija las cinco cabeceras de endurecimiento, el `no-store` de las rutas de acceso y
  los tres casos del HSTS; `PrivateModeFilterTest` recorre el tablero abierto, el
  cerrado con su documento RFC 7807, el arranque, las rutas que solo se parecen al
  arranque, el preflight de CORS, la ficha anónima que no es sesión y el miembro
  con sesión abierta.

### Añadido — un código del segundo factor ya no se puede reenviar

- **El RFC 6238 pide no aceptar el segundo intento con el mismo OTP** y el
  verificador aceptaba todos los que cayeran dentro de su ventana: un código
  visto por otra persona —por encima del hombro, o retransmitido por un sitio que
  hace de intermediario en la entrada— seguía valiendo lo que quedara de sus
  treinta segundos, y con él se abría una segunda sesión.
- **Cada paso se consume una vez y el reloj de la cuenta solo avanza**:
  `verifyOnce(cuenta, secreto, código)` registra el paso aceptado y rechaza ese
  paso y cualquier anterior por muchas veces que se presenten. Un código errado
  no consume nada, y el registro se lleva por cuentas que ya demostraron su
  contraseña: crece con los miembros que usan segundo factor, no con quien llame
  al endpoint.
- **Dónde se aplica**: en las dos puertas de entrada —el acceso que lleva el
  código en el primer paso y el canje del desafío en el segundo—. Activar y
  desactivar el segundo factor siguen comprobando el código sin consumirlo: son
  acciones de quien ya tiene la sesión abierta y ahí un código gastado no abriría
  nada.
- **Pruebas**: cuatro casos nuevos en `TotpServiceTest` —el paso consumido una
  vez, el paso anterior rechazado, las cuentas consumiendo por separado y que un
  código errado no gaste el paso siguiente— más el mismo recorrido de extremo a
  extremo en `LoginHardeningTest`: desafío nuevo, código repetido, 401.

### Añadido — la contraseña ya no puede llevar tu propio nombre

- **Regla nueva, en las dos mitades y con las mismas palabras**: la contraseña no
  puede contener el nombre de usuario ni el correo de la cuenta —con dominio y sin
  él, porque la parte anterior a la `@` es la que la gente reutiliza—. Es lo
  primero que se prueba contra una cuenta cuyo nombre ya se conoce, y la regla de
  longitud y clases no lo impedía: `NubeTinta2026` era una contraseña perfectamente
  válida para `nube_tinta`.
- **Comparada como nombre, no como texto exacto**: `nube_tinta` y `NubeTinta` son
  el mismo nombre escrito dos veces, y el dígito que cierra `ana_cardenal_1` no
  convierte `Anacardenal2026` en otra contraseña. Lo que se mira es la secuencia
  más larga de letras y dígitos que la contraseña y la identidad tienen en común,
  en los dos sentidos: el nombre entero dentro de la contraseña, y la contraseña
  hecha con las piezas del nombre —`Cafe2026apuntes` para `apuntesycafe@…`, que es
  justo lo que probará quien tenga el correo a mano—. Las coincidencias de menos
  de cinco letras no cuentan: son cruces casuales dentro de palabras corrientes, y
  una miembro llamada «ana» tiene que poder usar «Banana2026serena» igual que
  `elena_navarro` puede usar «Navidad2026serena».
- **Una sola fuente por pila**: la regla vivía duplicada —`PasswordPolicy` en la
  API y la misma expresión regular copiada literalmente en el registro y en los
  ajustes—. En la SPA sale a `core/password-policy.ts`, que devuelve el motivo
  concreto (la forma, o el nombre propio) en lugar de un booleano; el formulario
  de registro lo muestra en el campo y los ajustes lo dicen por su aviso
  emergente. En la API, `PasswordPolicy.valid(contraseña)` pasa a
  `problem(contraseña, nombre, correo)`, de modo que el 400 dice cuál de las dos
  reglas falló y la consola no tiene que adivinarlo.
- **Pruebas en las dos mitades**: `PasswordPolicyTest` (once casos, incluido el
  límite de 72 caracteres de BCrypt, el nombre con dígito al final, la contraseña
  hecha con las piezas del correo y la coincidencia casual de cuatro letras que sí
  se acepta) y `password-policy.spec.ts` (los mismos casos contra la
  implementación de la SPA, para que las dos no deriven). Verificado además contra
  la API en marcha: el alta con `AnaCardenal…2026` para `ana_cardenal_…` devuelve
  400 con el motivo, y la que solo se cruza en cuatro letras entra.

### Corregido — el limitador de intentos ya no crece sin límite

- **Cada identificador inventado era una entrada permanente**: las claves de los
  límites llevan lo que el visitante escribe —`login|<ip>|<identificador>`,
  `register|<ip>`, `username-ajax|<ip>`— y la limpieza del mapa solo borraba las
  ventanas *vacías*, que únicamente se vacían si alguien vuelve a llamar con esa
  misma clave. Un sondeo con identificadores distintos, sin autenticarse nunca,
  iba llenando el heap del proceso para toda su vida: agotamiento de memoria
  desde una ruta pública.
- **Las ventanas envejecen solas y el mapa tiene techo**: la limpieza recorta los
  instantes caducados de todas las claves, no solo de la que se vuelve a llamar, y
  borra las que quedan vacías; por encima de 20 000 claves se sueltan las que
  llevan más tiempo sin un acierto. Un limitador que olvida una clave vuelve a
  contarla desde cero en su siguiente intento: es el fallo que más le cuesta a un
  ataque y menos a un miembro.
- **El contador de operaciones era un `int` compartido sin atomizar**: el
  `operations++` de varios hilos pierde actualizaciones y puede saltarse el
  barrido entero. Ahora es un `AtomicInteger`, y la limpieza se hace bajo el
  mismo cerrojo por clave que las escrituras, de modo que ninguna ventana se
  barre mientras se está usando.
- **Reloj inyectable** —constructor paquete-privado, la convención que ya usa
  `AuthRejectionAuditor—: las seis pruebas nuevas (límite, claves separadas,
  ventana deslizante, claves que envejecen sin que nadie las vuelva a tocar,
  techo del mapa y una clave bajo dos límites distintos) no esperan minutos
  reales.

### Corregido — una cuenta suspendida ya no escribe por las rutas que nadie vigilaba

- **La suspensión se aplicaba donde alguien se había acordado**: `WriteAccess`
  solo se llamaba en cuatro servicios —hilos, mensajes, conversaciones y muro—.
  Medido sobre la API arrancada con una cuenta suspendida y su sesión viva:
  reaccionar a un mensaje (200), seguir a un miembro (201), ignorarlo (204),
  marcar un favorito (200), **editar la biografía y la firma que lee todo el
  foro** (200) y registrar el ánimo del día (200). La interfaz enseña al
  suspendido una puerta a pantalla completa; la API no estaba de acuerdo con
  ella, y quien hablara directamente con el backend seguía escribiendo.
- **Denegación por defecto en un único punto**: `SanctionWriteInterceptor`
  rechaza toda mutación de una cuenta suspendida salvo una lista corta y
  nombrada —la apelación (`/api/appeals`), la higiene de la cuenta
  (`/api/auth/**`) y lo que la carcasa de la aplicación sigue haciendo por su
  cuenta (`/api/notifications/**`, `/api/presence/**`)—. Las lecturas no se
  tocan: el suspendido puede ver por qué lo está. Un endpoint nuevo nace
  cubierto, en vez de quedar abierto hasta que alguien se acuerde de él.
- **El equipo tampoco**: un moderador suspendido perdía la publicación pero no
  la moderación. La suspensión cierra ahora también las escrituras de staff
  (`/api/moderation/**`, `/api/admin/**`); solo ADMIN queda exento, porque es
  justamente quien puede levantarla.
- **El silencio sigue siendo lo que era**, la vía estrecha: un silenciado no
  publica —hilos, mensajes, muro, conversaciones— pero conserva reacciones,
  seguir a otros y su propio perfil. El interceptor solo mira la suspensión, y
  la prueba fija las dos vías para que nadie las confunda.
- **La fecha del silencio, en español y en cualquier runtime**: el mensaje usaba
  un formato localizado sin locale, que cae en el del servidor. Con el JDK que
  construye este proyecto —cinco locales, y el español no está entre ellos— un
  miembro leía «Estás en silencio hasta el 2026 Sep 20»; en un servidor en
  inglés, «September 20, 2026». Los meses se escriben ahora a mano, como hace ya
  la interfaz con su propia tabla, y la zona sigue siendo la de la comunidad.

### Corregido — la dirección del cliente ya no la escribe quien llama

- **`X-Forwarded-For` se creía a ciegas**: `ClientIp` devolvía la primera entrada
  de la cabecera, que es justamente la que escribe el cliente. Medido sobre la
  API arrancada: catorce intentos de acceso desde una misma conexión, cada uno
  con una cabecera distinta, y ningún 429 —el límite salta en el noveno intento
  cuando la cabecera no cambia—. El mismo agujero permitía elegir la dirección
  que guardan la pista de seguridad, el historial de accesos y la herramienta de
  cuentas relacionadas del equipo, y colar texto en el detalle de auditoría
  (`ip=<lo que yo escriba> · DELETE /api/admin/…`).
- **Política explícita de proxies**: `serenity.security.trusted-proxy-hops`
  declara cuántos proxies inversos de confianza hay delante de la aplicación. Con
  0 —el valor por defecto, y el correcto cuando el proceso se expone
  directamente— la cabecera no se lee y la dirección es el par TCP. Con N se toma
  la entrada contada desde la derecha, la que añadió el proxy de confianza más
  exterior; si la cabecera trae menos saltos que los declarados no se cree nada,
  y el valor resuelto se valida como literal IPv4 o IPv6 antes de usarse en una
  clave de límite o en una fila de auditoría.
- **`ClientAddressPolicy`** aplica la configuración al arrancar. El resolutor
  sigue siendo estático porque también se llama desde contextos estáticos
  (`RequestContext`, y por ahí el diario de eventos) y la política es de
  escritura única: se fija al arrancar y no vuelve a cambiar.
- **Pruebas**: `ClientIpTest` cubre ocho casos —sin proxies, uno, dos, menos
  saltos que los declarados, cabecera ausente, valor que no es una dirección,
  intento de inyección con salto de línea y un literal IPv6— y
  `LoginRateLimitBypassTest` comprueba, con el límite bajado a 3, que rotar la
  cabecera ya no renueva el presupuesto de intentos. `AuthRejectionAuditorTest`
  fijaba el comportamiento antiguo —la cabecera ganaba al par TCP— y ahora fija
  los dos regímenes.

### Corregido — el acceso rechazado no delata qué cuentas existen

- **Oracle de tiempo en el acceso**: un identificador que no correspondía a
  ninguna cuenta se rechazaba sin comparar contraseña, mientras que uno válido
  pagaba un BCrypt completo. Medido sobre la API arrancada: mediana de 9,3 ms
  contra 86,4 ms, los ~77 ms que cuesta un hash a fuerza 10. Bastaban los tiempos
  de respuesta para listar los correos registrados, y el límite de intentos por
  IP no lo impide cuando el sondeo viene repartido. El identificador desconocido
  compara ahora contra un hash fijo (`TIMING_MITIGATION_HASH`) y las dos vías
  cuestan lo mismo.
- **Un solo rechazo para todo**: cuenta inexistente, cuenta borrada y contraseña
  equivocada responden exactamente igual —401 «Credenciales incorrectas.»—; la
  prueba compara los cuerpos de ambas respuestas.
- **El acceso ya no retiene una conexión mientras cifra**: `login` era
  `@Transactional`, así que cada intento mantenía una conexión del pool ocupada
  durante los ~80 ms del BCrypt. Con un pool de diez, ocho accesos simultáneos
  dejaban sin conexiones a toda la aplicación: un amplificador de caída gratuito.
  La verificación de contraseña y de TOTP ocurre fuera de transacción y las
  escrituras de registro —presencia, dirección, historial— van en la suya.
- **La vía con segundo factor no registraba el acceso**: `verifySecondFactor`
  escribía el historial de direcciones pero no `last_seen_at` ni `last_ip`, de
  modo que ningún miembro con TOTP tenía dirección de último acceso, que es
  justo lo que consulta la herramienta de cuentas relacionadas del equipo. Y el
  paso del desafío marcaba el acceso antes de que el segundo factor se
  resolviera: un acceso que quizá nunca ocurrió. Los dos pasos registran ahora
  una sola vez, al completarse, por el mismo `recordSuccessfulAccess`.
- **El segundo factor rechazado queda en la pista**: un código TOTP errado
  devolvía 401 sin dejar rastro, mientras que una contraseña errónea sí dejaba
  `login_failed`. Los intentos contra el segundo factor —los que revelan una
  contraseña robada— ya se registran, con su detalle propio.
- **El registro emitía el token con la versión escrita a mano**:
  `generateToken(…, 0)` en lugar de la versión de la cuenta recién creada.
  Correcto hoy, porque toda cuenta nace en 0, y frágil en cuanto la semilla o
  una política futura cree cuentas con otra versión: la sesión habría nacido
  muerta.

### Corregido — un correo en el acceso ya no convierte un 401 en un 500

- **La pista de seguridad reventaba con lo que el visitante escribía**: el acceso
  admite nombre de usuario *o correo*, y en un rechazo la pista guarda el
  identificador intentado en `audit_log.actor`, columna de 20 caracteres nacida
  en V18. Un correo corriente —`nombre.apellido@empresa.com`, 29— hacía fallar la
  inserción (`DataIntegrityViolationException`) y el endpoint respondía *500
  Error interno del servidor* en lugar de 401. Medido en vivo sobre la API
  arrancada: `nube_tinta` → 401; `correo.largo.de.prueba@ejemplo.com` → 500.
- **V33 ensancha las dos pistas**: `audit_log.actor` y `event_journal.actor`
  pasan a `VARCHAR(120)`, el mismo ancho que `users.email` y que el `@Size` del
  registro. `SET DATA TYPE` conserva el NOT NULL y es la misma sintaxis en H2 y
  en PostgreSQL; ninguna fila existente puede superar los 20 caracteres, porque
  las que lo habrían intentado nunca llegaron a guardarse.
- **La pista acota todo lo que guarda**: `AuditService` recortaba el detalle pero
  no el actor ni la acción. Los tres campos se ajustan ahora al ancho de su
  columna antes de insertar, de modo que ningún llamador —presente o futuro—
  vuelve a convertir un rechazo en un fallo del servidor. El diario de eventos
  sube su `MAX_ACTOR` de 20 a 120 para no mutilar los correos.
- **El identificador tiene tamaño en el borde**: `LoginRequest.identifier` era el
  único campo del acceso sin `@Size`. Admite hasta 120 caracteres y lo que se
  pase de ahí es un 400 de validación, no una cadena arbitraria viajando hasta
  la base de datos y las claves del limitador de intentos.

## [2.20.0] — 2026-09-19

La auditoría técnica sale de la aplicación: módulo externo en Rust con base de datos, autenticación y proceso propios.

### Añadido — `technical-audit-rs`, el módulo externo de auditoría técnica

- **Separación de responsabilidades**: la administración funcional (borrar,
  banear, resolver denuncias) se queda en la aplicación; la técnica (trazas,
  excepciones, 4xx/5xx, correlación, retención) pasa a un servicio aparte —otro
  proceso, otro puerto, otra base de datos, otras credenciales—. La aplicación
  no puede leerla: solo le envía señales.
- **Rust sin crates**: únicamente la biblioteca estándar y `libsqlite3` del
  sistema por FFI. El build no descarga nada (`--offline` lo comprueba en cada
  ejecución), la superficie de suministro es cero y el binario de release pesa
  330 KB con LTO.
- **`unsafe` bajo llave**: la crate lo prohíbe (`#![deny(unsafe_code)]`) y solo
  lo reactiva `src/db`, donde vive el FFI. La frontera la vigila el compilador.
- **Capa de datos verificada**: conexiones en modo serializado
  (`SQLITE_OPEN_FULLMUTEX`), transacciones que revierten solas si no se
  confirman, PRAGMAs con el identificador validado (no se puede enlazar como
  parámetro) y lectura UTF-8 permisiva para que un volcado raro no tire el
  servicio. 19 pruebas, incluida una que mueve la conexión a otro hilo: Debian
  compila libsqlite3 en modo multi-hilo, no serializado, y la bandera de
  apertura es justo lo que lo compensa.
- **Toolchain reproducible sin red de Rust** (`scripts-agent-ai/bootstrap-rust.sh`):
  instala 1.88.0 (rustc, cargo, rust-std, rustfmt, clippy) desde el registro de
  npm, ensambla el sysroot y lo comprueba compilando y ejecutando un binario.
  Quien ya tenga `cargo` en el PATH no descarga nada. Objetivos nuevos:
  `make audit-rs-setup|build|test|lint`, incorporados a `make check` (se saltan
  con aviso si no hay toolchain; la CI los exige con `AUDIT_RS_STRICT=1`).
- **Lints al nivel del resto del proyecto**: Clippy con `pedantic` y
  `-D warnings`, más `rustfmt --check`, igual que Checkstyle en la API y ESLint
  en la SPA.

### Corregido — los errores del cliente ya no se cuentan como fallos del servidor

- **4xx en vez de 500**: un parámetro obligatorio ausente (`entity`, `username`),
  un `Accept` que la ruta no puede satisfacer (el RSS y la exportación NDJSON
  pedidos como JSON) y un verbo no implementado caían en el manejador genérico y
  salían como *500 Error interno del servidor*. Ahora responden 400, 406, 405 y
  415, con el parámetro o el motivo en el mensaje. `RestExceptionHandler` cubre
  las excepciones de proceso de petición que faltaban —`MissingServletRequest-
  ParameterException`, `HandlerMethodValidationException`,
  `ConstraintViolationException`, `MethodArgumentTypeMismatchException`,
  `MissingRequestHeaderException`, `HttpMediaTypeNotAcceptableException`,
  `HttpMediaTypeNotSupportedException`, `HttpRequestMethodNotSupportedException`—
  y ninguna se registra como incidente: el canal técnico vuelve a llevar solo
  fallos del servidor y sucesos de seguridad.
- **`/api/members/me/**` exigía sesión y no la exigía**: el prefijo de miembros
  es público para lectura, así que un anónimo llegaba a `me/settings` y
  `me/ignored`, donde el controlador desreferenciaba un principal inexistente
  (NPE → 500). La regla va ahora delante del `permitAll` y el rechazo lo firma el
  punto de entrada: 401 limpio, sin revelar rutas y sin pila en el diario.
- **Documento RFC 7807 único**: las negativas de seguridad se concatenaban a mano
  (`{"title":"401",…}`), sin `type` ni `instance` y sin escapar el detalle ni la
  ruta —una comilla en cualquiera de los dos producía JSON inválido—. Sale todo
  de `common/ProblemResponses`, con Jackson escapando, y la API responde la misma
  forma la rechace la capa que la rechace. El 405 incluye además la cabecera
  `Allow`, que RFC 9110 exige.
- **Clave `title` duplicada**: `ProblemDetail.forStatusAndDetail` ya la rellena, y
  volver a escribirla como propiedad serializaba el miembro dos veces, que los
  clientes JSON estrictos rechazan.
- **`SecurityConfig` declaraba y además informaba**: el rechazo (diario + pista de
  seguridad + cuerpo) vivía en la clase de configuración, que ya pasaba de los
  siete parámetros que permite Checkstyle. Sale a `SecurityRejectionHandler`, con
  los textos de rechazo como constantes nombradas.

## [2.19.0] — 2026-09-17

Ronda de seguridad y estabilidad en ocho fases: observabilidad unificada,
claves públicas en toda la superficie visible, defensas anti-sondeo y
anti-flood, retención pactada de los registros y la frontera de roles
verificada de punta a punta.

### Añadido — el diario de eventos unificado (V29)

- **Diario de la administración** (`/admin/system`): una sola tabla
  `event_journal` recibe todo lo que ocurre —auditores, seguridad,
  moderación y sistema— por canal, nivel, actor, IP y `correlation_id`, con
  búsqueda filtrada y desplegable de canales en la consola. Migración V29:
  `level` con CHECK (`INFO|WARN|ERROR`), `channel` ≤24 y `action` ≤60.
- **Trazabilidad de equipo**: cada acción del staff cae también al diario —
  reportes resueltos/descartados/consolidados, sanciones, renombres de
  etiquetas (`tag_renamed`) y cierres de incidencias (`systemlog_resolved`,
  `systemlog_resolved_all`)— así que el «quién hizo qué» ya no exige cruzar
  consolas.
- **Canal en vivo firmado con tickets**: `POST /api/notifications/stream-ticket`
  emite un ticket efímero (60 s, un solo uso, ligado a la cuenta) y
  `GET /api/notifications/stream?ticket=` lo canjea; el viejo `?token=` ya no
  autentica. El cliente reconecta cada 5 s, compra un ticket nuevo por
  apertura y descarta respuestas tardías de sesiones abandonadas.

### Añadido — defensas alrededor de los formularios

- **Fin del oráculo de nombres** (`C1`): el chequeo de disponibilidad de
  nombre tiene ahora techo por hora e IP (`serenity.security.username-checks-per-hour`, 60 en producción); pasado el cuarto umbral del
  guardias, `429`.
- **Techos anti-flood por cuenta** (`serenity.posting.*`): hilos 5/h,
  respuestas 60/h, acciones de muro 30/h, mensajes privados 120/h y reportes
  10/h —una cuenta dañada no puede ahogar el foro— con sus mensajes
  explicativos al frente del muro, de la conversación y del editor.

### Añadido — identidad externa indescifrable (V30 · V31 · V32)

- Todas las URL de contenido viajan con **claves públicas** (`public_key`,
  UUID con backfill e `UNIQUE`): hilos y conversaciones (V30), posts (V31) y
  mensajes y comentarios del muro de perfil (V32). Los componentes
  `ThreadSurfaceRefs`, `ConversationRefs` y `ProfileWallRefs` aceptan
  referencia dual —clave pública desde el navegador, PK numérico desde las
  consolas del staff— y responden 404 con mensajes amistosos.

### Cambiado — límites de rol revisados y fijados por escrito

- **El administrador lo ve todo; el moderador, solo lo no confidencial.**
  Auditoría de la superficie completa: emails, contraseñas, configuración
  del foro, diario, registros del sistema y rastro de seguridad ya estaban
  del lado ADMIN; la única fuga —el detector de cuentas relacionadas, que
  nace de las direcciones de inicio de sesión— pasa a `hasRole('ADMIN')`
  acompañado del javadoc que explica por qué esa línea existe.
- **Retención pactada** (`ObservabilityMaintenance`, cada hora): el diario
  conserva 180 días y los registros de sistema, 60; el barrido deja su
  propio recibo (`observability_purged`, canal system) solo cuando borró
  algo.
- **Techo de paginación común**: `Pagination.limited` fija toda petición
  paginada al techo duro de 100 filas y página nunca negativa; los doce
  controladores que aceptaban `size` crudo pasan por el mismo ayudante.
- El frontend muestra el detalle concreto del servidor en muro y
  conversaciones (incluido el 429 anti-flood) en lugar del genérico.

### Corregido — la ronda, compilada y ejecutada de verdad

Las ocho fases se escribieron sin JDK en el entorno, así que ninguna llegó a
compilarse y ninguna prueba se ejecutó. Al pasarlas por `javac` y por la suite
aparecieron fallos que la propia ronda debía haber cazado:

- **La aplicación no arrancaba**: `RequestContextFilter` nacía con el nombre de
  bean `requestContextFilter`, el mismo que Spring Boot registra para su propio
  `RequestContextFilter` (el que liga la petición al hilo); el choque
  (`BeanDefinitionOverrideException`) tumbaba el contexto y con él las 191
  pruebas de la suite. El componente pasa a llamarse
  `requestCorrelationFilter`.
- **Los 404 y 401 con estado explícito salían como 500**: el manejador global no
  trataba `ResponseStatusException`, de modo que una clave pública desconocida
  (`PublicRef`) o un ticket de canal quemado caían en el respaldo de «error no
  controlado», respondían 500 y se registraban como incidentes ERROR. Cada uno
  responde ya con su propio estado y su motivo.
- **El 403 de la consola de observabilidad no dejaba rastro correlado**:
  `/api/system/**` se protegía solo dentro del servicio, así que su 403 lo
  firmaba el manejador de errores y no pasaba por `reject()`; el diario perdía
  los dos carriles que promete (el incidente «Permiso insuficiente» y la fila
  `request_forbidden` con la cuenta y su IP). La regla de administrador sube a
  la cadena de seguridad.
- **La compilación no pasaba de la observabilidad**: dos paréntesis de más en la
  búsqueda paginada del diario y de los registros del sistema, y un
  `truncate(valor, techo, respaldo)` que se usaba sin existir.
- **Checkstyle** (corre en `validate`, así que también rompía el build): tres
  registros con líneas de más de 120 columnas, un import duplicado y dos firmas
  con más de siete parámetros, con la supresión que ya usan el resto de
  colaboradores numerosos.
- **Las pruebas de la ronda**, que nunca se ejecutaron: imports ausentes,
  `postAs` sin su cuerpo, el foro `general` (que no existe en la semilla), una
  reacción a un mensaje propio (prohibida), respuestas 201 esperadas como 200,
  un actor comparado con el prefijo en vez del nombre generado, un `created_at`
  que no es actualizable y un reloj fijo que no puede envejecer un ticket.
- El `package-lock.json` de la web se había quedado en 2.18.0 mientras los otros
  cuatro sitios decían 2.19.0: `make version-check` vuelve a cuadrar.

### Verificación

Suite del frontend en **373 pruebas** (+1 del límite de rol; +5 del canal
SSE); flujos Java nuevos/extendidos: stream tickets, retención, sondeo de
nombres, claves del muro (`wallActionsTravelWithPublicKeys`), techo de
paginación y moderador 403 en cuentas relacionadas (API y componente).

Backend ejecutado de verdad con el paquete offline de dependencias:
`scripts-agent-ai/api-build.sh` compila, `scripts-agent-ai/api-checkstyle.sh` no da avisos y
`scripts-agent-ai/api-test.sh` deja **191 pruebas en verde**. Además, con la API
arrancada contra H2 y peticiones reales: health 200, clave pública
desconocida 404 (antes 500), ticket de canal quemado 401 (antes 500) y un 403
de miembro en `/api/system/events` que deja `audit` (`request_forbidden`, con
la cuenta y su IP) y `system` («Permiso insuficiente») bajo el mismo
`X-Request-Id`.

## [2.18.0] — 2026-09-13

Auditoría de registros y borrado lógico: ningún registro sale de la base de datos (ADR 0006)

Ronda completa en cinco fases, cada una verificada y publicada por separado. Desde
ahora cada tabla del foro recuerda quién creó cada fila y cuándo, quién la modificó
por última vez y, si ya no está, quién la borró; el contenido borrado se marca en
vez de destruirse, y la administración puede consultarlo en una pestaña nueva. La
historia completa de cada registro —todas sus versiones con su autor— vive en las
revisiones de Hibernate Envers, que es lo que hace aceptable que el panel sea de
solo lectura: desde él no se restaura ni se purga, pero nada se pierde.

### Añadido — la pista de cada fila

- **V27**: las siete columnas de auditoría (`created_at`, `created_by`,
  `updated_at`, `updated_by`, `deleted`, `deleted_at`, `deleted_by`) en las 43
  tablas vivas, rellenadas desde las fechas naturales que ya existían. La
  migración no inventa fechas: lo que se borró antes sigue sin instante de borrado.
- **`audit.AuditableEntity`**, la superclase con los callbacks que sellan cada
  escritura: `@PrePersist` completa lo que falta sin pisar las fechas fijadas a
  propósito (la semilla escalona las cuentas días atrás) y `@PreUpdate` sella la
  modificación, de modo que `updated_at` queda en `NULL` hasta la primera escritura
  real. El actor sale del contexto de seguridad, que ya lo llevaba, y no cuesta una
  consulta. El invariante es `deleted == (deleted_at != null)` y lo mantienen los
  setters.
- **V28 + Envers**: `revinfo` y 22 tablas `_aud`, con una entidad de revisión propia
  (`audit.AuditRevision`) que guarda el identificador **y el nombre** de quien
  escribió cada versión. Se auditan contenido y gobierno; quedan fuera los
  interruptores y vínculos, las tablas que ya son una pista en sí mismas
  (`audit_log`, `moderation_log`, `system_logs`, `post_edit_history`,
  `user_login_ips`), las preferencias (`tags`, `user_settings`) y, dentro de las
  auditadas, los contadores y la presencia.

### Añadido — las secciones de auditoría, solo ADMIN y solo lectura

- `GET /api/admin/records/entities`, `/deleted`, `/changes`, `/{entity}/{id}` y
  `/{entity}/{id}/history`: qué se puede inspeccionar, qué se borró y quién, qué se
  modificó en una ventana, la ficha de una fila exista o no para la aplicación, y
  todas sus versiones con su autor.
- Leen con SQL nativo las filas que el filtro de visibilidad oculta a propósito.
  `audit.RecordEntity` fija qué tablas se pueden inspeccionar y con qué resumen, así
  que ningún parámetro de la petición acaba dentro del SQL; los resúmenes dejan
  fuera por construcción las columnas sensibles (ni direcciones, ni credenciales, ni
  segundo factor, ni el cuerpo de un mensaje privado, ni el texto de una
  notificación). La puerta es el rol ADMIN, no un permiso delegable del catálogo.
- Pestaña **Auditoría de registros** en el panel: selector de registro alimentado
  por la API, conmutador entre borrados y cambios, filtros por quién borró y desde
  cuándo, tabla con autores y fechas, y ficha lateral con las siete columnas y el
  historial de revisiones.
- Cada borrado deja además un evento en la pista de seguridad (`record_deleted`, y
  `record_restored` al restaurar un hilo), de modo que la consola del panel y
  `tools/audit-viewer` los ven sin cambiar una línea.

### Cambiado — borrar es marcar

- Mensajes, hilos, publicaciones de muro y sus comentarios, mensajes de
  conversaciones, notificaciones, filtros de palabras y notas del equipo declaran
  `@SQLRestriction("deleted = false")`: dejan de cargarse en toda consulta y en toda
  asociación perezosa sin que cada consulta del proyecto tenga que acordarse de
  filtrar. Las 14 tablas de interruptores y vínculos siguen borrándose en físico,
  por decisión del ADR.
- Un hilo que oculta el equipo se va **con sus mensajes**, en un instante compartido,
  y restaurarlo devuelve solo los que se fueron con él, no los que su autor borró
  antes. Los contadores de los autores se **recalculan** desde los mensajes visibles
  en vez de sumar y restar deltas, lo que repara de paso cualquier descuadre
  anterior.
- Los vínculos y preferencias no se borran al ocultar su contenido: se esconden con
  él y vuelven si él vuelve. Los marcadores dejan de listar hilos ocultos —y vuelven
  a listarlos si el hilo vuelve— en vez de fallar al cargar una fila que ya no está.
- Retirar un filtro de palabras lo saca del cribado en el acto, y volver a crear ese
  patrón **resucita la misma fila**, con su contador de aciertos, en vez de chocar
  con la restricción única o apilar duplicados.

### Corregido

- **La cola de moderación perdía las denuncias sobre contenido borrado**: el proxy
  perezoso de una fila oculta falla en vez de devolver nada. Las denuncias y las
  revisiones de edición leen ahora el identificador como columna de solo lectura y
  preguntan al repositorio, así que la denuncia sigue en la cola y se renderiza como
  «contenido eliminado».
- **Eliminar una cuenta no registraba quién la eliminó**: se fijaba el instante de la
  salida pero `deleted_by` quedaba vacío en el borrado más relevante de todos. Ahora
  se sellan las tres columnas a la vez.

## [2.17.0] — 2026-09-13

Auditoría de corrección: borrado de contenido, permisos de moderación y visibilidad pública

Ronda de auditoría sobre el código existente: ninguna función nueva, siete
defectos corregidos y verificados con tests de regresión. El más grave estaba en
el borrado: `DELETE /api/posts/{id}` respondía **500** en cinco situaciones
cotidianas (borrar el único mensaje de un hilo con reacciones, guardado por otro
miembro, con encuesta, denunciado o marcado como solución), así que ese contenido
no se podía borrar. Le siguen cuatro fugas de autorización o de visibilidad y dos
incoherencias menores de contador y de documentación.

### Corregido — el borrado de contenido dejaba de funcionar

- **Borrado de mensajes e hilos** (`PostService`): el hilo que pierde su único
  mensaje se borra como entidad, no con un `DELETE` masivo que dejaba el mensaje
  gestionado en la sesión contra un hilo ya inexistente; las reacciones se limpian
  con el helper que ya existía para eso y la marca de *solución* del hilo se
  retira cuando apuntaba al mensaje borrado.
- **V26 — reglas de borrado en el esquema**: una denuncia sobrevive a su
  contenido (`reports.post_id` y `reports.profile_post_id ON DELETE SET NULL`) y
  la cola de moderación la muestra como **contenido eliminado** en lugar de
  perderla; la encuesta, sus opciones y sus votos, y los marcadores del hilo se
  van con él (`ON DELETE CASCADE`).
- **Rechazo desde la cuarentena** (`PostModerationService`): delega en el borrado
  ordinario, de modo que los contadores del autor y del hilo no se quedan
  descolgados y el hilo vacío desaparece con su único mensaje retenido.

### Corregido — autorización y visibilidad

- **Marcar como spam** exigía estar autenticado y nada más: ahora pide el permiso
  `moderation.posts`, el mismo que fija mensajes, y la documentación de la API ya
  lo describía como acción del equipo.
- **Historial de ediciones** de un mensaje: lo leían todos los miembros
  autenticados; ahora solo su autor y el equipo (403 para el resto), y el hilo
  muestra la nota «Editado (N)» sin el acceso al historial a quien no puede
  leerlo. Restaurar una revisión ya estaba protegido.
- **Búsqueda por autor** (`GET /api/search?author=`) resucitaba las cuentas dadas
  de baja: ahora la tumba es opaca (404), coherente con V15.
- **Listados públicos** (búsqueda por autor y actividad reciente del perfil) ya no
  exponen mensajes retenidos en la cuarentena ni mensajes de hilos borrados.
- **Miembros sancionados** no podían escribir en el foro, pero sí enviar mensajes
  privados y publicar en muros: los tres caminos usan ahora la misma regla
  compartida (`WriteAccess.requireWritable`).

### Corregido — detalles menores

- Documentación colgada sobre el método equivocado en cinco puntos (`AuthService`,
  `ModerationController`, `SearchController`, `ThreadController` y la base de los
  tests de integración) y un `@Transactional` que acababa en la disponibilidad de
  nombre de usuario en lugar de en `currentUser`, donde además se escribía un
  «última visita» sobre una entidad desacoplada que nunca llegaba a la base de
  datos (el filtro de autenticación ya lo actualiza en cada petición).
- Código muerto: la concatenación `Base64` vacía del desafío del segundo factor,
  el `padding` inutilizado del decodificador Base32 y dos consultas del
  repositorio de mensajes que quedaron sin llamadores.
- `Locale.ROOT` en los ocho plegados de mayúsculas que comparan identificadores
  (enums, claves de prefijo, Base32, slugs de etiqueta y patrones de búsqueda):
  su resultado ya no depende de la configuración regional del servidor.

### Verificación

132 tests de la API (7 nuevos: `PostDeletionFlowTest` y los casos de regresión de
permisos, historial, tumbas, sanciones y cuarentena), 91 de la SPA (uno nuevo: la
denuncia sin contenido en la cola), Checkstyle, ESLint, `ng build`, guard
(685 ficheros), Ruff, ShellCheck y las 172 pruebas de las herramientas.

## [2.16.0] — 2026-09-12

Integración continua más rápida y con más gobierno: cachés, artefactos, versión obligatoria y release automático

La aplicación no cambia: cambia lo que cuesta y lo que comprueba la integración
continua. La primera ejecución completa de la CI del ADR 0004 tardó 3 min 52 s y
sumó 445 s de trabajo, con `npm ci` seis veces, el jar de la API empaquetado dos
veces, el navegador de Puppeteer descargado de cero y las ruedas de Zig bajadas
de PyPI en cada push. Ahora todo eso se paga una vez y se reutiliza, y a cambio
la CI comprueba tres cosas que antes no miraba (la vía sin Maven, el suelo de
Python declarado y el estilo de los scripts de shell) y publica la cobertura. El
motivo de cada decisión, lo descartado y las cifras están en
[`docs/adr/0005`](docs/adr/0005-ci-cache-artefactos-y-gobierno.md).

### Añadido — la CI deja de pagar dos veces lo mismo

- **Caché del entorno de herramientas** (`~/.venv-tools`, clave = hash del
  bootstrap y de los `pyproject`): eran ~60 MB de ruedas de Zig, Ruff y
  ShellCheck descargadas en cada push. La clave se invalida sola cuando cambian
  las versiones fijadas, así que nadie tiene que purgar nada a mano.
- **Caché del navegador de Puppeteer** (`/tmp/puppeteer-cache`, clave = hash del
  lockfile de la suite E2E), que hasta ahora se descargaba entero cada vez.
- **Caché del paquete de dependencias de la API** para el trabajo de la vía
  offline (clave = hash del `pom.xml`): el paquete solo se regenera cuando cambia
  el pom.
- **El jar de la API se empaqueta una vez**: el estado `mvn build` lo publica
  como artefacto (7 días) y el E2E lo descarga, en lugar de repetir el
  empaquetado (17 s por push) con el mismo código.
- **Action compuesta [`.github/actions/setup-web`](.github/actions/setup-web/action.yml)**:
  la versión de Node y la instalación desde el lockfile se declaran en un solo
  sitio en lugar de repetirse en cinco trabajos, y con la caché de npm activada.

### Añadido — se verifica más, no menos

- **`Vía offline (sin Maven)`**: un estado que ejecuta
  `scripts-agent-ai/bootstrap-deps.sh` y `scripts-agent-ai/api-test.sh` —compilar con `javac`
  contra el paquete de dependencias y pasar la suite con la consola de JUnit—.
  Es la vía que usa el entorno sin red y podía romperse sin que la CI lo supiera.
- **ShellCheck en la CI** (`make lint-sh`), con `shellcheck-py` añadido a
  `scripts-agent-ai/bootstrap-tools.sh`: vigila `scripts/` y `.github/scripts/` con
  `-x -S warning`. Ruff pasa a revisar también `.github/scripts`.
- **Matriz de Python (`3.10` y `3.13`)**: los tres `pyproject` declaran
  `requires-python >= 3.10` y no se probaba en ningún sitio. Se prueba el suelo y
  una versión alta, no todas.
- **La cobertura de la SPA se mide y se publica**: `Jest --coverage` deja
  `coverage-summary.json`, el estado `Tests Web (Jest)` lo resume en el panel de
  la ejecución (hoy 18,7 % de sentencias) y el informe completo va como
  artefacto. **Sin umbral**: una cifra que aún se mueve no se convierte en
  examen; el día que se quiera exigir que no baje, se discute en un commit.
- **`npm audit signatures`** como aviso: detecta un paquete publicado distinto
  de lo que dice el lockfile. No bloquea mientras no haya claves de confianza
  configuradas.
- **`retention-days: 7`** en los artefactos y `concurrency` por rama: un push
  nuevo cancela la ejecución anterior del mismo commit en curso.

### Añadido — la versión y la release dejan de depender de la memoria

- **Estado `Versión (SemVer)`** en cada push: los cinco sitios siguen cuadrando
  (`make version-check`) y, si el push toca `apps/`, la versión tiene que ir por
  delante de la última etiqueta publicada. Para eso se añade `check
  --require-ahead` a `tools/versioning` (con sus pruebas): quedarse en la versión
  ya publicada es un **error**, que es exactamente lo que había pasado con las
  últimas versiones.
- **Estado `Cambios del push`**: un cambio que no toca la aplicación no necesita
  el navegador. El E2E se omite (`skipped`, que el resumen cuenta como omitido y
  no como fallo) cuando el push solo toca documentación o herramientas; ante la
  duda —rama nueva, historial ausente— se ejecuta. La misma detección decide si
  se exige subir la versión.
- **Release automático al fusionar en `main`**
  ([`.github/workflows/release.yml`](.github/workflows/release.yml)): lee la
  versión, escribe las notas con las del CHANGELOG, crea la etiqueta anotada y
  publica la release. Hasta hoy había etiquetas hasta la `v2.10.0` y **ninguna
  release** en GitHub. Se puede relanzar a mano para republicar una versión
  antigua, y no duplica nada si la etiqueta ya existe.
- **Dependabot** ([`.github/dependabot.yml`](.github/dependabot.yml)): un PR
  semanal agrupado por ecosistema (SPA, suite E2E, API y acciones del flujo),
  que pasa la misma verificación que cualquier cambio.
- **Acciones fijadas por SHA** en todos los flujos, con el `# v5` al lado: una
  etiqueta es un puntero móvil y Dependabot es quien mantiene los SHA al día.

### Cambiado

- `make check` incluye `make lint-sh`; `make tools-setup` instala también
  ShellCheck; el estado `Herramientas (Python y Zig)` pasa a llamarse igual pero
  comprueba más.
- `CONTRIBUTING.md`: tabla de estados actualizada (trece), secciones nuevas
  «Dependencias al día, sin que nadie se acuerde» y «Versión y publicación», y el
  árbol del repositorio con `actions/` y `scripts/` de la CI.
- Las acciones nuevas de la CI (`cambios.sh` y `cobertura.py` en
  `.github/scripts/`) son scripts probados en local con los mismos comandos que
  usa el flujo, no fragmentos de YAML imposibles de ejecutar a mano.

## [2.15.0] — 2026-09-12

Estados de verificación en la CI, política de dependencias y dos fallos de CI corregidos

La aplicación no cambia. Lo que cambia es cómo se comprueba: la integración
continua pasa de tres trabajos enormes a un estado por verificación, con los
nombres que se marcan como obligatorios en la protección de ramas, y los avisos
de seguridad de dependencias dejan de ser un número que nadie mira para
convertirse en una decisión escrita. De paso, se arreglan dos fallos que la CI
anterior tenía escondidos en un rojo sin detalle: uno de ellos hacía fallar el
push de la 2.14.0.

### Añadido — estados de verificación en cada push

- **La CI se lanza en cualquier push**, sea la rama que sea (antes solo en `main`
  y en las ramas `arena/**`, así que una rama cualquiera podía estar roja sin que
  nadie se enterara), y en cada pull request. La única excepción es la rama
  `ci/deps-cache`, que la escribe una máquina y no contiene código.
- **Un estado por verificación**, en lugar de tres trabajos que mezclaban
  compilación, estilo y tests: `mvn build`, `Tests Java (JUnit + MockMvc)`,
  `Tests Web (Jest)`, `Build web (Angular)`, `Lint web (ESLint)`, `npm audit`,
  `Herramientas (Python y Zig)` y `E2E navegable (Puppeteer)`. Los trabajos son
  independientes: un fallo de estilo ya no oculta el resultado de los tests.
- **`Resumen de la verificación`**: un noveno estado que resume los anteriores en
  una tabla, dentro del resumen del flujo, y falla si alguno falló. Es el que
  basta marcar como obligatorio cuando solo se quiere exigir uno.
- **Anotaciones en los fallos**: los tests de la API traducen el informe de
  Surefire a `::error::` con la línea exacta (antes solo lo hacía el paso previo
  de Maven, que no siempre se ejecuta) y muestran el informe aunque pasen. El
  estado del build web se pone rojo si Angular emite warnings, que es lo que
  `CONTRIBUTING.md` promete desde siempre.
- **`make check-all`**: la verificación completa en local, E2E incluida, con los
  mismos comandos que ejecuta la CI.
- El porqué del reparto, y las alternativas descartadas, en
  [`docs/adr/0004`](docs/adr/0004-estados-de-ci.md); cómo exigir los estados en
  la protección de ramas, en [`CONTRIBUTING.md`](CONTRIBUTING.md).

### Añadido — política de dependencias (`tools/deps-audit`)

- El estado `npm audit` ya no publica «29 vulnerabilidades» y se queda ahí: aplica
  [`.deps-audit.json`](.deps-audit.json) mediante la nueva herramienta
  [`tools/deps-audit`](tools/deps-audit/README.md) (Python, sin dependencias).
- **Umbral** (`fail-at: high`): de esa gravedad hacia arriba y sin aceptar, la
  comprobación falla. **Excepciones con nombre y apellidos**: se aceptan avisos
  concretos (`GHSA-…`), nunca un paquete entero — aceptar «`tar`» aceptaría su
  duodécimo aviso sin que nadie lo mirase. **Motivo y fecha de revisión** por
  grupo: al vencer, la comprobación falla aunque no haya nada nuevo, así que una
  excepción no se vuelve eterna. Lo aceptado que ya no aparece se señala para
  poder limpiar la política.
- Hoy quedan aceptados, con su motivo escrito, 8 avisos de Angular 19 (la
  corrección llega en Angular 20, un salto de versión mayor: la excepción caduca
  el 31/12/2026, cuando toque migrar) y los de las herramientas de compilación
  (no se despliegan). Cualquier aviso nuevo y grave bloquea la rama hasta que se
  arregle o se acepte por escrito.
- En la CI, además, un paso informa de la comprobación de firmas de npm y de la
  fidelidad del lockfile (`npm ci`), que es la primera red frente a una
  dependencia colada sin revisión.
- La tabla de avisos aceptados va también al resumen del flujo, en Markdown.

### Corregido — dos fallos de la CI, uno de ellos de la 2.14.0

- **`AuditExportFlowTest.actionHistogramCountsEveryCodeOfTheTrail` fallaba en la
  CI y no en local**: leía el histograma de auditoría y exigía que hubiera algo,
  pero el histograma depende de lo que hayan escrito las demás pruebas; cuando la
  clase se ejecuta la primera (como en el orden de Surefire) contra una base de
  datos recién creada, la tabla está vacía y la prueba medía el azar del orden de
  ejecución. Ahora la prueba deja su propia huella (un alta y dos intentos de
  acceso fallidos), exige encontrarla con su recuento y comprueba que el
  histograma va de más a menos. Verificado ejecutando la clase sola contra una
  base nueva, que es el escenario que fallaba.
- **El flujo del paquete de dependencias fallaba desde el renombrado a `apps/`**:
  las rutas de salida de los plugin de Maven son relativas al directorio del
  `pom.xml`, así que el paquete se generaba en `apps/cache-bundle/` mientras se
  empaquetaba `cache-bundle/`, y el `tar` acababa con un directorio vacío. Las
  rutas pasan a ser absolutas (`$GITHUB_WORKSPACE`), con una comprobación de que
  el classpath existe. Era el único trabajo que seguía usando `actions@v4`;
  también sube a v5, junto con el disparador (cualquier rama que toque el
  `pom.xml`) y un grupo de concurrencia para que dos refrescos no se pisen.
- El estado del build web comprueba de verdad que no haya warnings, en lugar de
  confiar en que no aparezcan.

### Cómo se ha verificado

- API: 125/125 pruebas; la clase que fallaba en la CI, también ejecutada sola
  contra una base de datos nueva. Checkstyle sin avisos.
- Web: build de producción y 90/90 tests (Jest); ESLint sin errores.
- Herramientas: 60/60 (`versioning`), 74/74 (`audit-viewer`), 35/35
  (`deps-audit`), `zig build test` y prueba de oro en verde (`guard`), Ruff limpio.
- Dependencias: la política aplicada al informe real de `npm audit` (45 pares
  aviso×paquete, todos con decisión escrita) y una prueba con un aviso inventado
  comprobando que un aviso nuevo sí bloquea.
- Los dos flujos de trabajo validados como YAML y la lógica del estado de resumen
  ejecutada en local con resultados simulados (todo en verde y con fallos).

## [2.14.0] — 2026-09-12

Reorganización profesional del repositorio, herramientas propias y licencia

La aplicación no cambia: el foro se comporta igual que en la 2.13.1. Lo que cambia es el
repositorio que lo sostiene, que pasa a tener la forma que se espera de un proyecto en
producción: aplicaciones separadas por rol y lenguaje, herramientas propias con pruebas,
política de auditoría escrita, decisiones documentadas y licencia explícita.

### Cambiado — estructura del monorepo

- `backend/` y `frontend/` pasan a **`apps/api-java/`** y **`apps/web-angular/`**. El nombre
  dice primero el rol y después el lenguaje: en un repositorio con cuatro lenguajes, quien
  llega nuevo sabe con qué se compila cada directorio sin abrirlo. Se descartan
  `java-cli`/`angular-cli`: nombran por herramienta (`angular-cli` es además el compilador
  oficial de Angular) y envejecen mal. El razonamiento completo está en `docs/adr/0001`.
- Las rutas se actualizan de una vez en scripts, CI, README, documentación y rutas de datos
  (`apps/api-java/data/`); el artefacto de la API pasa a llamarse `serenity-forum-api`.
- `CONTRIBUTING.md` sube a la raíz, donde se busca, y `docs/adr/` estrena el registro de
  decisiones estructurales (monorepo, lenguajes de las herramientas, licencia).

### Añadido — herramientas propias (`tools/`)

Software del proyecto que no se despliega, todo con biblioteca estándar o binario único y
con pruebas propias:

- **`tools/versioning`** (Python): la versión del proyecto vive en cinco sitios
  (`pom.xml`, `package.json`, `package-lock.json`, `CHANGELOG.md` y la insignia del README)
  y esta herramienta los compara y los escribe de una vez, con SemVer de verdad
  (pre-releases incluidas), notas de release y etiquetado. Órdenes: `show`, `check`, `next`,
  `bump`, `notes`, `tag`, con `--format text|json|github`.
- **`tools/audit-viewer`** (Python + Tkinter): consola de escritorio para el registro de
  auditoría del foro. Lee el volcado de `GET /api/admin/audit/export` o la API en vivo,
  filtra (`actor:`, `action:`, `category:`, `severity>=`, `since:`/`until:`, `id:`), resume,
  exporta a `csv`/`ndjson`/`json`/`md` y **redacta** correos, tokens, IP y códigos de
  invitación antes de compartir un informe. La orden `pii` comprueba que no queda nada.
- **`tools/guard`** (Zig, binario único): auditor estático con ocho reglas (secretos,
  credenciales literales, migraciones destructivas, salida de depuración, pruebas
  enfocadas, presupuesto de deuda, tamaño de fichero y ficheros grandes), salida en
  texto/JSON/GitHub, códigos de salida encadenables y política escrita en `.guard`.
  Incluye pruebas unitarias y una prueba de oro contra un repositorio de ejemplo con
  defectos deliberados.
- **`Makefile`** en la raíz: un solo punto de entrada (`make check`, `make audit`,
  `make api-test`, `make version-check`…) para lo que se hace a diario, llamando a las
  mismas herramientas que usa la CI.
- **`scripts-agent-ai/bootstrap-tools.sh`**: prepara el compilador de Zig y Ruff en un entorno
  aislado y con versiones fijadas, sin tocar el sistema.

### Añadido — licencia y gobierno

- **`LICENSE` con AGPL-3.0**: quien ofrezca el foro como servicio debe publicar también el
  código de la versión que ejecuta (sección 13). En un foro, quien administra y quien
  participa son personas distintas; con una licencia permisiva, un despliegue modificado
  podría cerrarse sin que la comunidad vea los cambios. Motivos y alternativas en
  `docs/adr/0003`.
- **ADR**: el registro de decisiones se documenta en `docs/adr/README.md` y cada decisión
  en su fichero, con contexto, alternativas y consecuencias.

### Corregido

- La documentación describía rutas que ya no eran las del repositorio; ahora README,
  `CONTRIBUTING.md`, `docs/`, plantillas de GitHub y CI coinciden con el árbol.
- El recuento de pruebas de la API en el README (122 → 125) y la URL de clonado, que
  apuntaba a otro repositorio.

### Cómo se ha verificado

- API: 125/125 tests de integración y Checkstyle sin avisos.
- Web: build de producción y 90/90 tests (Jest).
- Herramientas: 60/60 (`versioning`), 74/74 (`audit-viewer`), `zig build test` y prueba de
  oro en verde (`guard`), Ruff sin hallazgos.
- Auditoría: `make audit` sobre el repositorio completo, sin hallazgos.

El propio `bump` de esta versión lo ha ejecutado `tools/versioning` sobre el repositorio
real: es la primera versión que estrena la herramienta.

## [2.13.1] — 2026-09-10

Sin cambios en la aplicación: esta versión cubre la verificación y la
diagnóstico de la 2.13.0.

### Añadido — cobertura E2E del panel de administración

La suite navegable recorría nueve pasos y ninguno entraba en `/admin`, así que
ni la pestaña de automoderación ni el arreglo de las tablas de la 2.13.0
quedaban verificados en navegador. Se añaden dos:

- **Automoderación**: crea una regla con un patrón único, comprueba que aparece
  en la tabla, la borra desde el icono de la fila pasando por el diálogo de
  confirmación y verifica que desaparece.
- **Tablas de administración**: recorre las seis pestañas y exige que toda
  `<table>` tenga `border-collapse: collapse`. Se comprueba el estilo calculado
  y no la clase, que es lo que ve el miembro: justo lo que fallaba con
  `.admin-table`.

El umbral de tablas no es fijo a propósito: viven dentro de `@if`/`@else` y solo
se dibujan cuando hay datos, así que tras borrar la regla la pestaña de
automoderación se queda en su estado vacío y «Configuración» no tiene ninguna.

### Cambiado — el job E2E de la CI informa de sus fallos

El job volcaba pantallazos pero no repetía el fallo como anotación, y el log no
siempre es descargable: cuando falló al añadir los dos pasos anteriores no hubo
forma de saber por qué. Ahora repite las líneas `[FALLO]` como `::error::`,
igual que el job de backend hace con los informes de Surefire.

La suite se ejecuta con `tee` y **`pipefail`**. Sin `pipefail` el pipeline acaba
en `tee` y el job pasaría en verde aunque la suite fallara, que es justo lo que
esta comprobación está para evitar.

### Corregido — las pestañas de consola se pulsaban en todo el documento

`clickButtonText` busca el primer botón o enlace del documento que coincida, y
el pie de página tiene un enlace «Miembros» a `/miembros`. Con la consola aún a
medio renderizar, la pulsación se iba al pie, la página navegaba fuera de
`/admin` y el resto del paso fallaba con un error que no apuntaba a la causa
real —el fallo reportado era «pestaña no encontrada», no «la consola no se
había dibujado».

- Helper `clickTab()`: busca solo dentro de `.tabs` y, si no encuentra la
  pestaña, lista en el mensaje las que sí ve.
- Helper `irAAdmin()`: entra en `/admin`, espera `.tabs button` con
  `waitForSelector` y comprueba que la URL sigue siendo `/admin`.

El paso de moderación se deja con `clickButtonText` a propósito: verificado que
ningún otro elemento del documento tiene el texto exacto «Denuncias», así que
ahí no es ambiguo y cambiarlo sería ruido.

## [2.13.0] — 2026-09-10

### Añadido — automoderación por filtros de palabras

**Nueva pestaña «Admin → Automoderación»**

- La administración describe qué expresiones no deben llegar a la comunidad
  y decide, por regla, qué hacer cuando un mensaje nuevo las contiene:
  `QUARANTINE` lo publica pero lo deja en la cola de cuarentena hasta que el
  equipo lo revise, y `BLOCK` impide publicarlo y avisa a quien escribe.
- Endpoints `GET/POST /admin/word-filters`,
  `PUT /admin/word-filters/{id}/enabled` y `DELETE /admin/word-filters/{id}`,
  todos bajo el permiso nuevo `admin.automod` (solo administración).
- Nueva migración `V25__word_filters.sql` y paquete `automod`.

**Cómo se compara**

- El patrón es texto plano escrito por un administrador y nunca se compila
  como expresión regular: una regla no puede cambiar de significado ni
  provocar retroceso catastrófico contra la entrada de un miembro.
- La comparación es de palabra suelta, sin distinguir mayúsculas, acentos ni
  espacios repetidos: «cafe amargo» atrapa «Café  Amargo», y «spam» no atrapa
  «spamming». El patrón se guarda normalizado, así que lo que se ve en la
  consola es exactamente lo que se compara y no cabe dar de alta la misma
  regla dos veces con otra grafía (409).
- El equipo del foro nunca se filtra: escribe a menudo sobre las mismas
  expresiones que las reglas buscan.
- Cada regla cuenta los mensajes que ha detenido, y el alta, la pausa, la
  reactivación y el borrado quedan en el registro de auditoría.

**Un fallo de diseño detectado y corregido durante la implementación**

- El contador de aciertos se incrementaba dentro de la transacción de la
  publicación. En la ruta `BLOCK` esa publicación se rechaza con una
  excepción y la transacción revierte, así que los bloqueos —justo lo que un
  administrador más necesita medir— nunca se habrían contado. El conteo pasa
  a una transacción propia (`WordFilterHitCounter`, `REQUIRES_NEW`).

### Corregido — tres tablas de administración se dibujaban sin estilo

- `.admin-table` se usaba en cinco tablas del panel de administración y no
  estaba definida en ningún SCSS: era una clase muerta. Dos tablas la
  combinaban con `.console-table` y se veían bien; las otras tres
  (invitaciones, registro de seguridad e incidencias) la llevaban sola y se
  renderizaban sin bordes, sin relleno y sin cabecera. Las cinco usan ahora
  `.console-table`.
- La afirmación de 2.12.0 («las dos consolas comparten un solo lenguaje
  visual») se comprobó sobre el CSS emitido verificando que el parcial
  *llegaba* a ambas consolas, no que todas las tablas lo *usaran*. Este
  fallo es consecuencia directa de aquella comprobación incompleta.
- Nueva suite `console-tables.spec.ts` (5 tests) lo convierte en error de CI:
  toda `<table>` de las dos consolas debe llevar `console-table`, ninguna
  puede arrastrar `admin-table`, y el parcial compartido debe seguir
  definiendo la clase.
- `.invite-generator` y el formulario de automoderación eran dos clases
  idénticas; se unifican en `.console-form-row`.
- Se retira de los dos SCSS de consola el bloque `@media (max-width: 720px)`
  de `.console-table`, duplicado del que ya vive dentro de la clase en el
  parcial.

Backend: 122 tests de integración (8 nuevos en `WordFilterFlowTest`) y
checkstyle en verde. Frontend: build sin warnings, 90 tests Jest (5 nuevos)
y ESLint en verde. La suite E2E de Puppeteer sigue sin poder ejecutarse en
este entorno (no hay Chromium ni se puede descargar), así que el aspecto de
la pestaña nueva no está verificado en navegador.

## [2.12.0] — 2026-09-10

### Cambiado — las dos consolas del equipo comparten un solo lenguaje visual

**Un sitio para lo que ambas consolas tenían repetido**

- Nuevo parcial `frontend/src/styles/_console.scss` con la cabecera
  (`.console-head`, `.console-title`, `.console-glyph`), la tira de pestañas
  (`.console-tabs`) y las tablas (`.console-table`), consumido con `@use`
  desde el centro de moderación y desde la administración. Eran cinco
  bloques copiados a mano en los dos ficheros —220 líneas duplicadas que ya
  habían empezado a separarse— y ahora no pueden divergir: la moderación
  conservaba el desplazamiento horizontal de pestañas en móvil y la
  administración lo había perdido.
- Lo que es propio de cada consola sigue en su fichero: `.console-pills` y
  `.tab-badge` en moderación, `.detail` y `.num` en las tablas.

**Fallos visuales corregidos de paso**

- El resaltado de fila en las tablas usaba `rgb(255 255 255 / 0.02)`: sobre
  el panel blanco del tema claro no se veía nada, así que las tablas no
  daban ninguna respuesta al cursor. Ahora se tinta con `--panel-raised`,
  que funciona igual en los dos temas.
- El contador de pestaña era un bloque naranja macizo con texto `#fff`
  fijado a mano, ajeno al resto de la consola. Pasa a chapa tintada
  (fondo suave, borde y texto en `--orange`) con cifras tabulares, como las
  píldoras de la cabecera.
- Las pestañas de la administración se desbordaban en pantallas estrechas;
  ahora se desplazan en horizontal, con `white-space: nowrap` también en las
  cabeceras de tabla y anillo de foco visible (`:focus-visible`) al navegar
  por teclado.

**Plantillas sin condicionales encadenados**

- Los iconos de pestaña vivían en ternarios anidados dentro del HTML (siete
  ramas en moderación, cuatro en administración). Cada pestaña declara ahora
  su icono como dato en `MODERATION_TABS` y `ADMIN_TABS`, fuera de la clase
  para poder comprobarlos sin instanciar el componente, y el template se
  queda en `[name]="tab.icon"`.
- «Acceso y seguridad» compartía el icono de engranaje con «Configuración»;
  pasa a candado.
- `app-icon` expone `ICON_NAMES` y `hasIcon()`: un nombre de icono mal
  escrito no falla en el build, dibuja un `<path>` vacío y la pestaña se
  queda sin icono en silencio.

**Estado vacío que faltaba**

- La tabla de miembros de la administración se dibujaba con cabeceras y cero
  filas cuando la búsqueda no encontraba a nadie; ahora explica el resultado
  y pide el nombre de usuario exacto.

**Pruebas**: nueva suite `console-tabs.spec.ts` que recorre las pestañas de
las dos consolas y exige que cada icono exista en el catálogo, que ninguna
pestaña quede sin id, etiqueta o icono y que no se repitan identificadores.
**85 tests** de frontend en verde, build de producción sin warnings y ESLint
sin errores; backend intacto (114 tests, Checkstyle OK). Comprobado en el
CSS emitido que el parcial llega a las dos consolas y que los extras
locales no se filtran a la otra.

No verificado en navegador: este entorno no puede descargar Chromium
(`googlechromelabs.github.io` bloqueado) ni tiene navegador instalado, así
que la suite E2E de Puppeteer no se ejecutó y no hay captura de evidencia.
Los cambios son de hoja de estilo y de plantilla, revisados sobre el CSS
generado.

## [2.11.0] — 2026-09-10

### Añadido — cola de denuncias que se lee sin salir de ella

**El contenido denunciado viaja con la denuncia**

- `ReportDto` incorpora un bloque `content` (nuevo `ReportedContentDto`):
  autor de lo denunciado, extracto de hasta 320 caracteres con los saltos
  de línea y espacios aplanados, fecha de publicación y aviso de contenido
  sensible. El moderador ya no tiene que abrir el hilo para saber qué está
  juzgando.
- Nueva utilidad `FormatUtils.excerpt(texto, máximo)`, compartida y con
  prueba unitaria propia: aplana el texto, respeta el límite y marca el
  corte con puntos suspensivos.
- En la tarjeta, el extracto se presenta como cita destacada con su autor
  (con tarjeta flotante de miembro) y el enlace «Ver mensaje» apunta al
  ancla `#post-{id}`, que el hilo ya sabe resaltar.

**Ficha del autor a un clic**

- `GET /api/moderation/users/{u}/context` (permiso de auditoría) devuelve
  el expediente del miembro: rol y antigüedad, puntos y número de avisos,
  notas del equipo, cuántas veces se ha denunciado su contenido (abiertas
  y totales), cuántas denuncias ha presentado, y sus sanciones, silencios
  y aislamientos activos. Nuevo `MemberContextService`, separado de
  `ModerationService` para que los casos de uso de la cola sigan siendo
  legibles.
- En la cola, un botón despliega esa ficha dentro de la propia tarjeta, con
  los contadores que importan resaltados y un enlace al perfil. Se carga a
  demanda y queda en caché: abrir y cerrar no repite la petición.

**Cierre por lotes**

- `POST /api/reports/bulk` `{ids, action, note}` cierra varias denuncias con
  un solo veredicto (`RESOLVE` o `DISMISS`), hasta 50 por lote. Los
  identificadores repetidos se colapsan; las denuncias ya revisadas o
  inexistentes se omiten en lugar de romper el lote, y el resultado informa
  de `requested`, `processed` y `skipped`. Cada veredicto deja su propia
  entrada en el registro de auditoría.
- En la interfaz: casilla por denuncia abierta, «Seleccionar abiertas» para
  toda la página, barra de lote con contador, nota común y acciones; la
  selección se vacía al cambiar de página o de filtro, y al recargar.
- `ModerationService.resolve`/`dismiss` comparten ahora `closeOne`, y el
  moderador se resuelve una sola vez por operación en lugar de una vez por
  denuncia cerrada.

### Corregido — documentación que iba por detrás del código

- `README.md` hablaba de «las 14 migraciones» (son 24), de «100 tests» y de
  «67 tests de integración» (son 114); el árbol del README marcaba `V1–V14`.
- `docs/ARCHITECTURE.md` anunciaba `V15` como siguiente migración (es `V25`)
  y contaba 67 tests de backend y 43 de Jest; se añaden las filas `V18–V21`
  y `V22–V24` que faltaban en la tabla.
- `docs/ROADMAP.md` y `.github/CONTRIBUTING.md` contaban 101/73 tests.

**Pruebas**: 4 tests de flujo nuevos (`ReportQueueFlowTest`: extracto y
autor en la cola, corte del extracto, lote que cierra y omite, validación y
permisos del lote, y ficha del miembro con avisos, notas, denuncias,
silencio y sanción) y 2 tests unitarios de `FormatUtils.excerpt`.
**114 tests** de backend y Checkstyle sin avisos; en el frontend, 5 tests
nuevos de la lógica de selección y lote (`moderation.component.spec.ts`),
**78 en verde**, build de producción sin warnings y ESLint sin errores.

Verificado contra la API en marcha (no solo MockMvc): la cola devuelve el
extracto aplanado (`'Primera linea segunda linea con espacios'`) y el autor;
un lote con una denuncia ya resuelta a mano devuelve
`{requested: 3, processed: 1, skipped: 2}`; ids vacíos y acción inválida
devuelven 400, un miembro 403 y un anónimo 401; la ficha del autor cuenta 2
denuncias sobre su contenido y se cierra con 403 para un miembro y 404 para
un usuario inexistente; la auditoría registra un `RESOLVE_REPORT` por
denuncia. La suite E2E de Puppeteer no pudo ejecutarse en este entorno: la
descarga de Chromium (`googlechromelabs.github.io`) está bloqueada y no hay
navegador instalado en la máquina.

## [2.10.0] — 2026-09-10

### Añadido — módulo de registros del sistema (detección y persistencia de errores y anomalías)

- Nueva tabla `system_logs` (migración V24): cada incidente guarda nivel
  (`ERROR`/`WARN`), origen (`api`/`security`), mensaje, traza recortada,
  miembro implicado, ruta y método HTTP, código de estado, estado de
  revisión y fecha.
- **Detección automática en la API**: el manejador global de errores
  persiste todo error inesperado (500) como `ERROR`, los inicios de
  sesión fallidos y los rechazos de seguridad (401/403, también los del
  filtro de Spring Security, sin sesión iniciada) como `WARN` de
  seguridad, y los límites de frecuencia (429) como `WARN`. Las peticiones
  corrientes rechazadas por validación o permisos no ensucian el registro:
  solo señales de verdad. Las desconexiones del canal de notificaciones en
  vivo (SSE) se reconocen como vida normal del navegador y no se registran.
- **Escritura a prueba de fallos**: cada incidente se persiste en su propia
  transacción; si el registro fallara, la petición original jamás se rompe.
- **API de administración**: `GET /api/system/logs` (filtros por nivel,
  origen y «solo abiertos», paginada), `GET /api/system/logs/stats`
  (errores, avisos, total y abiertos de las últimas 24 h + orígenes
  disponibles), `POST /api/system/logs/{id}/resolve` y
  `POST /api/system/logs/resolve-all`. Todo restringido a administradores.
- **Nueva pestaña «Registros del sistema» en la administración**:
  tarjetas de las últimas 24 h (errores y abiertos resaltados en rojo),
  filtros por severidad y origen, casilla «Solo abiertos», tabla de
  incidentes con insignia de nivel, estado abierto/cerrado, petición y
  tiempo relativo; cada fila se despliega con su traza técnica, y cada
  incidente se cierra al revisarlo (individual o «Cerrar abiertos» con
  diálogo de confirmación). Estados vacíos serenos cuando todo va bien.
- 2 tests de flujo nuevos (panel del administrador: estadísticas, filtros,
  cierre individual y masivo, rechazo a miembros; recorte de payloads
  gigantes sin romper la escritura). **108 tests** de backend, 73 de
  frontend, suite E2E 10/10.

Verificado en navegador: detección real de inicios de sesión fallidos y
accesos anónimos a zonas protegidas, tarjetas con alarmas, despliegue de
trazas, filtros, cierre individual (3 → 2) y masivo con confirmación
(2 → 0), y estados mixtos de abiertos/cerrados en la tabla.

## [2.9.0] — 2026-09-10

### Añadido — herramientas del equipo: notas privadas de miembros y registro filtrable

**Notas del equipo sobre un miembro (nueva herramienta)**

- Nueva tabla `member_notes` (migración V23): notas privadas del staff
  sobre un miembro, con autor y fecha, hasta 1000 caracteres.
- API: `GET/POST /api/moderation/users/{username}/notes` (permiso de
  advertencias) y `DELETE /api/moderation/notes/{id}` (solo el autor de
  la nota o un administrador). Añadir o borrar una nota queda auditado
  en el registro (`MEMBER_NOTE` / `MEMBER_NOTE_REMOVED`).
- En el perfil de cualquier miembro, el equipo ve una tarjeta «Notas del
  equipo» (contexto, patrones, acuerdos) con compositor y borrado; el
  miembro no la ve nunca. 2 tests de flujo nuevos: privacidad entre
  miembros, auditoría y borrado por el autor; filtros del registro.
  **106 tests** de backend.

**Registro de auditoría filtrable (UI/UX)**

- La pestaña «Registro» del centro de moderación añade filtros por tipo
  de acción (15 acciones habituales en desplegable) y por moderador,
  con «Quitar filtros»; el backend filtra en la consulta
  (`GET /api/moderation/log?action=&moderator=`).
- Los nombres de moderador del registro son ahora enlaces con tarjeta
  flotante de miembro, igual que el resto del foro.

Verificado en navegador: tarjeta de notas en perfil de `nube_tinta`
(con compositor y nota de ejemplo), filtros del registro aplicados
(4 filas → 3 de «Fijar/cerrar hilo») y navegación por hover card.

## [2.8.0] — 2026-09-09

### Añadido — contador «Nuevos» por foro, inicios guiados y E2E en CI

**Contador «Nuevos» por foro (F1, XenForo)**

- La API del árbol (`/api/categories`) añade `newThreads`: hilos con
  actividad posterior a la última visita del miembro al foro (o todos, si
  nunca lo abrió). La portada pinta una píldora «N nuevos» junto al
  nombre; invitados no la ven, misma regla que el punto de no leído.
- El test de «marcar como leído» verifica ahora también el contador
  (algún nuevo antes, cero después). 104 tests.

**Inicios guiados en el editor de hilos (F3)**

- Los foros de bienestar (desahogo, ánimo, autoestima, ansiedad, hábitos)
  ofrecen tres plantillas junto al mensaje: «Mi semana», «Lo que aprendí»
  y «Necesito desahogarme», con estructura en markdown para quien no sabe
  por dónde empezar. Reutilizables y acumulables con el texto ya escrito.
- Corregido de paso un fallo latente: el editor de mensajes podía emitir
  `undefined` al inicializar su modelo y el borrador/plantilla dejaba el
  campo en blanco; ahora se normaliza en `onContentInput`.

**E2E navegable integrado en la CI (F0)**

- Nuevo job `e2e` en `.github/workflows/ci.yml`: empaqueta el backend,
  arranca API (:8080) y SPA (:4200) en el runner, espera sus health
  checks y ejecuta la suite de 10 pasos de `scripts/e2e`; sube los
  pantallazos de fallo como artefacto. Se ejecuta tras backend y
  frontend en verde.

Verificado en navegador: píldoras por foro (8 al inicio), «Marcar leído»
las limpia (0/0 sin botón), plantilla «Mi semana» rellena el editor con
su estructura y suite E2E 10/10 en local.

## [2.7.0] — 2026-09-09

### Añadido — bienestar: diario privado de ánimo y modo calma (F3 del roadmap)

**Registro diario de ánimo con racha**

- Nueva tabla `mood_entries` (migración V22): un registro por miembro y
  día, escala 1-5 y nota opcional de 500 caracteres, con única compuesta
  y `CHECK` de escala.
- API privada `/api/mood/me` y `PUT /api/mood/today` (crear o reemplazar
  el registro de hoy): racha actual de días consecutivos, mejor racha
  histórica y los últimos 30 días. Estrictamente privado: cada respuesta
  se limita al llamante y no existe endpoint de lectura ajena (2 tests
  nuevos, uno de ellos de privacidad; 104 en total).
- Widget «¿Cómo estás hoy?» en la portada para miembros: escala circular
  1-5 serena (de pizarra a verde), nota personal, botón que dice
  Guardar/Actualizar según el estado y tira de puntos con el historial
  reciente. Al volver, el registro del día aparece precargado.

**Modo calma**

- Nuevo botón de hoja en la cabecera (junto al de tema): desatura el
  acento a un verde salvia, aplana sombras y elimina animaciones y
  transiciones para momentos sensibles. La preferencia se recuerda por
  navegador (`serenity.calm`) y se aplica antes del primer pintado.
- Icono nuevo `leaf` en el set propio.

Verificado en navegador: precarga del registro del día, guardado y
actualización, racha visible, validación 400 fuera de escala, activación
y restauración del modo calma con cambio de acento comprobado.

## [2.6.0] — 2026-09-09

### Añadido — proyecto mantenible: gobernanza, hoja de ruta y lectura de foros

**«Marcar foros como leído» (clásico XenForo)**

- Nuevo endpoint `POST /api/categories/{slug}/read` que marca un nodo y
  todos sus foros hijos como leídos para el miembro; la portada muestra el
  botón «Marcar leído» solo cuando queda algún punto de no leído y la
  respuesta recarga el árbol sin refresco (102.º test de integración:
  `markForumAsReadClearsTheUnreadMarker`).
- Verificado en navegador: 8 puntos naranjas → 0 y el botón desaparece.

**SEO y títulos de pestaña**

- `SeoService`: meta description + Open Graph que siguen la ruta (tabla por
  sección) con override dinámico; los hilos usan el primer mensaje como
  descripción recortada a 160 caracteres.
- Título de pestaña por página, estilo forero: «{Hilo} — Serenity»,
  «{Foro} — Serenity», «{Miembro} — Serenity».

**Gobernanza del repositorio (respuesta a «cómo lo hacen los expertos»)**

- `docs/ROADMAP.md`: hoja de ruta por fases (F0 cimientos de calidad,
  F1 descubrimiento, F2 comunidad, F3 bienestar, F4 plataforma, F5 escala)
  con estado real por ítem.
- `.github/`: `CONTRIBUTING.md` (flujo, calidad exigida, reglas del
  proyecto), `SECURITY.md` (política y áreas de interés), plantillas de
  issue (bug / propuesta) y de pull request, y `CODEOWNERS`.
- `docs/ARCHITECTURE.md`: nueva sección «Estructura del repositorio y
  nombres de directorio» con la política de nombrado (por qué no
  «angular-cli»/«java-cli» y cuándo migrar a `apps/` según la industria).

## [2.5.1] — 2026-09-09

### Añadido — búsqueda por etiqueta y por foro

- El buscador (completo y el desplegable rápido) ya no se limita al título
  del hilo y al texto de los mensajes: ahora también encuentra hilos por
  **etiqueta** («ansiedad» devuelve el hilo que la lleva) y por **nombre del
  foro** («desahogo» devuelve sus discusiones). Los tres orígenes se fusionan
  sin duplicados y ordenados por última actividad; el total de resultados
  refleja la suma real.
- La página de resultados sin coincidencias estrena un vacío único con las
  **etiquetas más usadas** como sugerencias para seguir explorando (antes
  mostraba tres tarjetas vacías apiladas).
- Nuevo test de integración: búsqueda por etiqueta, por foro y resultados
  rápidos (101/100 → 101 tests de backend).

### Corregido

- La tarjeta flotante de miembro duplicaba el «hace»: «Miembro desde hace
  hace 24 días» → «Miembro desde: hace 24 días».
- Verificado en navegador: búsqueda «ansiedad» con resultado, vacío con
  sugerencias, conversación privada no accesible muestra «Conversación no
  encontrada» con explicación (privacidad correcta) y vista móvil de 390 px
  sin desbordes horizontales en portada, hilo y moderación.

## [2.5.0] — 2026-09-09

### Añadido — suite E2E navegable y auditoría de bundle (cierra R31)

- **Suite E2E** (`scripts/e2e`, Puppeteer): diez pasos contra un entorno
  real — portada, registro de cuenta nueva, login, hilo con encuesta,
  marcadores (guardar/quitar), Escape en diálogos, centro de moderación,
  tema claro/oscuro y cierre de sesión. Reejecutable (cuentas con marca de
  tiempo) y con pantallazo automático de cada paso que falla.
  Documentada en `scripts/e2e/README.md`. Ejecución verificada:
  **10/10 pasos correctos**.
  Nota del desarrollo: el login por UI pincha en el botón «Buscar» de la
  cabecera si se usa el primer `button[type=submit]` del DOM; la suite usa
  `.btn-block`.
- **Auditoría de bundle** (`docs/BUNDLE-AUDIT.md`): initial ≈ 447 kB crudos
  / **121 kB transferidos**, 51 chunks (todas las rutas perezosas; la mayor,
  el perfil, con 74,6 kB crudos), CSS global de 16 kB y **cero dependencias
  de runtime fuera del stack Angular** (markdown e iconos in-house).
  Presupuestos de Angular holgados y build sin warnings.
- README: nuevas secciones referenciadas en «Calidad y CI» y estructura del
  repositorio actualizada (`scripts/e2e`, `docs/`).

## [2.4.6] — 2026-09-09

### Corregido — Escape también cierra «Gestionar» en el hilo

- El panel de herramientas del hilo («Gestionar»: renombrar, mover,
  eliminar) quedaba abierto tras pulsar Escape; se añade al manejador
  global del hilo. Verificado en el navegador: abierto tras Escape =
  false. Con esto, todos los diálogos y paneles del hilo responden a
  Escape. Revisión de la pestaña «Registro» del centro de moderación:
  correcta.

## [2.4.5] — 2026-09-09

### Corregido — barrido profundo: rutas internas y calidad de build

Barrido de las rutas internas (pestañas de moderación, administración y
ajustes, nueva conversación, registro, 404, hilo con encuesta) con captura
y revisión una a una.

- **Diálogos del hilo cerrables con Escape**: «Prefijo y etiquetas» seguía
  bloqueado tras pulsar Escape (el arreglo anterior solo cubría el perfil);
  ahora también se cierran la denuncia de un mensaje, la advertencia y el
  historial de ediciones. Verificado en el navegador.
- **Centro de moderación**: la pestaña «Sanciones» mostraba el mensaje
  vacío **encima de la cabecera de la tabla** (MIEMBRO/MOTIVO/…), que
  quedaba huérfana debajo; con la lista vacía ya no se pinta la tabla.
  Apelaciones queda igualmente limpio y la cuarentena vacía estrena el
  disco de icono del sistema.
- **Marcadores**: el disco de icono anunciado en 2.4.4 no llegó a
  insertarse (quedó como import sin uso, atrapado por el lint de
  compilación); ahora sí acompaña al vacío.
- **Calidad de build**: el presupuesto de estilos por componente sube a
  20 kB (el SCSS del perfil, la página más completa del foro, lo excedía
  por 80 bytes y ensuciaba cada build con un warning); build de producción
  otra vez sin ningún warning.

## [2.4.4] — 2026-09-09

### Corregido — barrido pantalla por pantalla (hilo, vacíos y tema claro)

Segunda ronda del barrido visual completo, esta vez con verificación captura
a captura de las catorce pantallas del foro.

- **Hilo: moderación separada de las acciones de miembro**, como en el
  perfil. «Fijar», «Cerrar», «Gestionar» y «Eliminar hilo» dejan la barra
  superior (donde conviven con «Guardar», «Vigilar hilo» y «Prefijo y
  etiquetas») y pasan a una **franja propia bajo el título** con etiqueta
  «Moderación» a la izquierda; «Eliminar hilo» se tiñe de peligro solo al
  hover.
- **Portada del perfil legible en tema claro**: la portada es oscura en los
  dos temas, pero heredaba el color de texto del tema claro (nombre casi
  invisible y botón «Contenido» ilegible). Ahora el nombre, la cita, la
  nota de «Te sigue» y los botones fantasma de la portada fuerzan tinta
  clara propia.
- **Diálogos cerrables con Escape**: el aviso formal, la denuncia de una
  publicación del muro, el diálogo social y el diálogo de confirmación
  global ya responden a Escape; abrir el aviso cierra el menú de
  moderador que queda detrás.
- **Vacíos con disco de icono**: «Conversación no encontrada», los tres
  bloques vacíos de la búsqueda (hilos, mensajes, miembros, en variante
  compacta), «No vigilas ningún hilo» y los marcadores vacíos estrenan el
  disco con icono del sistema de vacíos.
- **Pestañas de orden en Miembros**: la activa pasa de un borde cuadrado
  heredado a una píldora tintada coherente con el resto del foro.

## [2.4.3] — 2026-09-08

### Corregido — barrido del resto de pantallas

- **Miembros**: filas con el hover de degradado del sistema y cifras
  alineadas a la derecha (puntos, mensajes, me gusta).
- **Ajustes**: el panel de contenido limita su ancho de lectura (54 rem) y
  la rejilla respeta el estrechamiento (`minmax(0,1fr)`).
- Limpieza Sass: transición de la fila de miembros reubicada, build otra
  vez sin ningún warning.

## [2.4.2] — 2026-09-08

### Corregido — página de perfil y capa flotante

La página de miembro se veía rota: los desplegables se abían cortados y el
staff veía sus herramientas mezcladas con las acciones de cualquier miembro.

- **Menús de la portada ya no se cortan**: la portada tenía
  `overflow: hidden` y decapitaba cualquier desplegable (p. ej. «Encontrar
  contenido»). Ahora la portada no recorta y los menús suben de capa.
- **Moderación separada de las acciones de miembro**: «Herramientas de
  moderador» deja la portada y pasa a una **franja propia bajo la portada**
  (estilo mod-bar de XenForo) con etiqueta «Moderación» a la izquierda. Su
  menú se reorganiza en secciones (motivo, contenido del perfil, cuenta),
  mide 22 rem, hace scroll si desborda y expone los silencios como chips
  (1 h / 24 h / 7 d / 30 d).
- **Clic fuera cierra los menús** del perfil (antes solo se cerraban al
  volver a pulsar).
- **Tarjeta de miembro (hover) sin recortes**: se ancla por el borde que
  corresponda según el espacio real (antes una estimación fija la sacaba
  fuera de la pantalla junto al borde superior) y hace scroll interno si el
  contenido no cabe.
- **Perfil en móvil**: la portada pasa al principio (antes quedaba bajo las
  fichas laterales), se eliminaba el desbordamiento horizontal de la página
  (pista `minmax(0,1fr)`, cita y visitas envueltas, franja envolvente) y el
  compositor del muro apila editor y botón «Publicar» en dos líneas.
- **Otros desbordes móviles detectados por barrido automático**: cabecera
  del listado de hilos (prefijo/orden caen a segunda línea), cifras de la
  clasificación (fila envolvente) y pestañas del centro de moderación
  (desplazables). El barrido de 20 rutas en 390 px y 1440 px queda sin
  desbordes.
- Limpieza: transición Sass reubicada (sin warnings de deprecación).

## [2.4.1] — 2026-09-08

### Corregido — segunda pasada del rediseño

- **Listado de hilos**: la columna de estadísticas recortaba la palabra
  «respuestas» (120 px era poco para las píldoras nuevas); ahora mide 160 px
  y la de último mensaje 118 px. Los hilos fijados añaden una barra lateral
  cálida además del tinte. Título con subrayado al hover.
- **Editor de hilo nuevo**: el formulario quedaba a media anchura con un
  vacío asimétrico a la derecha; la tarjeta se centra ahora con ancho de
  lectura (56 rem) y los campos la aprovechan por completo.
- **Mensajes privados**: filas con hover de degradado, avatar con escala
  sutil e insignia de no leídos redonda con números tabulares.
- **Novedades**: filas del feed con el mismo hover de degradado que la
  portada.
- **Autenticación**: el fondo del portal entra con brillos radiales serenos,
  el punto de marca resplandece y la tarjeta sube a radio grande con sombra.

## [2.4.0] — 2026-09-08

### Rediseño de interfaz — fase de fundación

Primera ronda del lavado de cara integral: mismos colores serenos, mucha más
profundidad, movimiento contenido y corrección de dos defectos estructurales
que llevaban tiempo ocultos.

### Añadido

- **Sistema de elevación y foco** (`styles.scss`): nuevos tokens de sombra
  (`--shadow-soft/lift/pop`), radio grande (`--radius-lg`), anillo de foco
  (`--ring`) y curva de aceleración (`--ease-out`) compartidos por todo el
  front; las tarjetas ganan sombra suave y las interactivas se elevan al
  pasar el cursor; los estados vacíos estrenan disco de icono; los modales
  son algo más anchos (34 rem) y entran con una animación propia.
- **Botones rehechos por completo**: altura única de 34 px (40 px en móvil),
  variante primaria con degradado, fantasma, peligro y enlace; tamaños
  `sm`/`lg`; botón de icono circular; y **estado de ocupado** (`.busy`) que
  sustituye la etiqueta por un spinner durante la petición. Lo usan ya
  «Entrar», «Verificar» (2FA), «Publicar respuesta» y «Publicar hilo», sin
  saltos de texto.
- **Cabecera viva**: sombra al desplazar la página, botones de icono
  circulares con presión táctil (`:active`), desplegables con animación
  `pop-in` y borde marcado.
- **Pestañas con subrayado animado**: el subrayado de la pestaña activa crece
  desde el centro (y se insinúa en el hover); el menú móvil pasa a filas de
  altura táctil con la activa tintada.
- **Campana expresiva**: insignia de contador redonda con latido suave y
  **disco de color por tipo de aviso** (me gusta, respuesta, mensaje,
  moderación, resolución, social), también en la lista desplegable, con
  escala al pasar el cursor. Todo anulable por `prefers-reduced-motion`.
- **Avisos globales afinados**: disco tintado por gravedad en lugar de
  relleno sólido, mensaje con más presencia, acciones redondeadas y cierre
  circular.
- **Página de notificaciones** alineada con la campana: tarjetas con sombra
  y elevación, disco tonal compartido, no leídas con degradado de acento y
  vacío con icono.
- **Mensajes del hilo**: entrada `fade-up`, elevación al hover, chips de
  reacción redondeadas con rebote al elegir, aviso CW con velo radial y
  firma con separador tintado de acento.
- **Perfil**: hilo de luz al pie de la portada, estadísticas laterales con
  hover y números tabulares, publicaciones del muro con hover limpio.

### Corregido

- **Rejilla de la portada reparada**: la fila de nodo tenía cinco hijos para
  cuatro columnas y el punto de no leídos desplazaba el auto-colocación, de
  modo que el «último mensaje» caía a una segunda fila imposible y los foros
  sin mensajes mostraban el texto en vertical. Ahora cada hijo ocupa una
  posición explícita: el punto comparte celda con el icono, las estadísticas
  son píldoras compactas y el último mensaje siempre tiene su columna.
- **Desplegables de la cabecera**: con el nuevo subrayado, las pestañas
  pintaban por encima del desplegable de notificaciones; la zona de acciones
  se sitúa ahora por delante (`z-index`) y el panel se ve opaco.

## [2.3.0] — 2026-09-08

### Añadido — segunda ola de mejoras de comunidad

- **Avisos en vivo (SSE)**: el backend emite los eventos por un canal
  `GET /api/notifications/stream?token=…` (texto de evento, latidos cada 25 s) y la campana se
  refresca al instante cuando alguien responde, reacciona o escribe; nada de esperar al sondeo
  de 30 s. El canal se abre con la sesión y se cierra al salir.
- **Búsqueda rápida desplegable**: al escribir en el buscador de la cabecera aparecen hasta
  4 hilos y 4 miembros coincidentes (`GET /api/search/quick`, público), con teclado
  (flechas/Enter/Escape) y la entrada «Buscar «…» en todo el foro» que lleva a la búsqueda
  completa.
- **Contenido sensible (CW)**: el autor puede marcar un hilo o una respuesta como contenido
  sensible; al lector se le muestra un aviso colapsado hasta pulsar «Mostrar»
  (`sensitiveContent` en `POST /api/categories/{slug}/threads` y
  `POST /api/threads/{id}/posts`).
- **Nodos leídos/no leídos**: cada nodo del árbol de la portada enciende un punto ámbar cuando
  tiene contenido más nuevo que tu última visita (`unread` en el DTO, migración `V20`,
  `POST /api/categories/{slug}/visit` al leer el foro).
- **Medallas por puntos de trofeo**: bajo el avatar de cada mensaje, bronce (5), plata (25) y
  oro (100) puntos, en fila y sin ruido.
- **Cuarentena anti-spam**: los primeros mensajes de una cuenta nueva (umbral configurable,
  `app.moderation.quarantine-first-posts`, 3 por defecto) no se publican hasta que el staff los
  revisa en la nueva pestaña «Cuarentena» del centro de moderación (aprobar publica; rechazar
  elimina y avisa al autor, todo auditado). Las cuentas semilla nunca se cuarentenan.
- **Verificación en dos pasos (TOTP propio)**: RFC 6238 hecho en casa, sin dependencias —
  `POST /api/auth/2fa/setup|enable|disable`, código manual de 6 dígitos sin QR, desafío de 180 s
  de un solo uso en el login (`POST /api/auth/login/verify`) y sección nueva en
  Ajustes → Seguridad.
- **Cuentas relacionadas v2**: además del último acceso, el staff ve cuántas direcciones
  comparten las cuentas sospechosas (`sharedAccesses`), y el historial de IPs de login se purga
  a los 90 días (migración `V21` + trabajo programado horario).
- **Perfil estilo XenForo 1.x** (réplica de la página de miembro clásica): **portada-banner**
  con degradado según el estilo del miembro, nombre grande, galones, estado y última visita;
  barra lateral con estadísticas en filas (incluidos **puntos de advertencia**) y seguidores;
  pestañas «Mensajes del perfil · Actividad reciente · Publicaciones · Información».
- **Muro con acciones por publicación**: cada mensaje del perfil lleva su fila «fecha · Me
  gusta · Editar · Eliminar · Denunciar … Comentar» (Me gusta y Comentar integrados en la fila,
  como en la captura de referencia), edición en línea del autor o el staff
  (`PUT /api/profile-posts/{id}`, auditada), **denuncia de publicaciones del muro**
  (`profilePostId` en `POST /api/reports`, tarjeta «MURO» en la cola con enlace al perfil,
  veredicto notificado) y comentarios plegados («Ver comentarios anteriores (N)»).
- **Accesibilidad**: enlace «Saltar al contenido principal» como primer tabulador, ancla en el
  `main`, combobox ARIA en el buscador y `aria-selected` en los desplegables.

### Cambiado

- La pestaña «Mensajes» del perfil pasa a llamarse **«Publicaciones»** (la de hilos y mensajes
  del miembro), para no confundirse con los «Mensajes del perfil».
- CORS por patrones (`localhost`, `127.0.0.1` y el dominio de previsualización `*.e2b.app`).
- El presupuesto de estilos por componente sube a 16 kB (el del perfil, ahora completo).

## [2.2.0] — 2026-09-07

### Cambiado — rediseño visual con estructura XenForo

- **Paleta serena propia en lugar del azul de Stack Overflow**: el acento del tema pasa a un
  **verde calmado** (enlaces, pestaña activa, acciones primarias) sobre superficies
  grafito-verdeadas; el ámbar queda reservado a avisos y trofeos, y el corazón a los me gusta.
  La barra de votos de las encuestas, las reacciones elegidas y las selecciones usan el acento.
- **Tema oscuro sereno por defecto** (`data-theme="dark"` en el HTML inicial, sin parpadeo al
  cargar); el tema claro disponible es también nueva paleta (fondo claro verdoso, mismo acento).
  La preferencia se recuerda como hasta ahora.
- **Tira de navegación estilo XenForo**: las pestañas (Foros, Novedades, Miembros, Conectados,
  Etiquetas, Clasificación, Trofeos, Ayuda y las de equipo) salen de la fila de cabecera a su
  propia franja oscura a lo ancho; la pestaña activa queda unida al contenido. Con poco ancho
  solo quedan las pestañas esenciales y el resto vuelve a partir de 1180 px. La altura de la
  cabecera se expone en `--nav-height` para que los avisos globales sigan colocados bajo ella.
- **Portada reestructurada**: fuera la barra lateral de secciones (sus enlaces viven en la tira
  de pestañas) y fuera el panel duplicado de buscador y pestañas; el gran héroe verde pasa a un
  **aviso de bienvenida fino** con borde de acento, y las categorías quedan como el bloque
  protagonista: franja de título, nodos con icono destacado al pasar el ratón, contadores y
  último mensaje. La tarjeta «Comunidad» gana el **miembro más reciente**.
- **Móvil**: en pantallas estrechas los contadores y el último mensaje de cada nodo comparten la
  columna del contenido (nada cae bajo el icono); el aviso se apila con sus acciones.
- Portadas de perfil Océano y Aurora con degradados serenos; prefijo «Guía» con el acento del
  tema; base de citas y código alineada con las superficies del tema.

## [2.1.0] — 2026-09-07

### Añadido

- **Sistema global de mensajes**: `FeedbackService` + `feedback-outlet` sustituyen al antiguo
  toast de esquina. Las tarjetas aparecen bajo la cabecera, **arriba y centrada** (banda a lo
  ancho en móvil), con color e icono por gravedad (`success`, `info`, `warning`, `error`,
  `critical`), duración proporcional a la gravedad, acciones integradas («Iniciar sesión»,
  «Reintentar») y las críticas persistentes hasta decidir. Se eliminan `toast.service` y
  `toast-outlet`.
- **Página de notificaciones completa** (`/notificaciones`): listado con **icono por tipo**,
  **tiempo relativo** («ahora mismo», «hace 5 min»…), **no leídas destacadas**, «Marcar todas
  como leídas» y **borrado por fila** con endpoint nuevo `DELETE /api/notifications/{id}`.
- **Campana de notificaciones reactiva**: panel con los mismos iconos y tiempos, contador de no
  leídas, marcado instantáneo sin recarga y sondeo cada 30 s solo con la pestaña visible.
- **Integridad de sesión multi-dispositivo** (migración `V19__session_integrity.sql`): los
  usuarios ganan `token_version` y `last_ip`. Cambiar la contraseña **revoca todas las sesiones
  emitidas** (la versión queda dentro del JWT) y emite una sesión fresca al dispositivo actual;
  el login registra la última IP.
- **Cuentas posiblemente relacionadas (staff)**: `GET /api/moderation/related/{username}`
  compara la última IP de login y avisa de posibles multi-cuentas de una misma persona. Nunca
  expone direcciones crudas —solo una pista de acceso compartido— y cada consulta se audita
  (`RelatedAccountsController`, solo STAFF/ADMIN).
- **Menú «…» por mensaje**: Editar, Eliminar, Copiar enlace y Anclar/Quitar fijado integrados
  en la barra de acciones de cada mensaje, cada entrada con su icono y las destructivas en
  rojo, con confirmación central.

### Cambiado

- **Moderación alineada estilo XenForo**: la barra de herramientas del staff usa la misma fila
  uniforme de iconos que los botones normales del mensaje (reaccionar, citar, compartir, «…»);
  nada de bloques aparte.
- **Todo instantáneo, sin recargas**: voto de encuestas con **actualización optimista** (la
  barra se mueve al instante y revierte si el backend rechaza), fijar/dejar de fijar y
  vigilancia sin recargar, MP y marcado de leídas al momento. Prohibido sincronizar con
  recargas de página.
- **Sesión por pestaña con validación en caliente**: la sesión vive en `sessionStorage`, se
  verifica contra `/api/auth/me` al arrancar y al recuperar el foco, el interceptor HTTP la
  descarta con el primer 401 (aviso con acción «Iniciar sesión») y el evento `storage` cierra
  sesión en todas las pestañas a la vez.
- **«Recuérdame» = solo autocompletado**: guarda usuario y contraseña (ofuscadas con
  `btoa`+`encodeURIComponent`) para rellenar el formulario la próxima vez; la sesión caduca
  igualmente.
- **Cierre de sesión con limpieza total** del almacenamiento del navegador (sesión, recuerdos,
  borradores, contadores).
- **Responsive sin desbordes en 320–2560 px**: pista de rejilla explícita en la portada
  (`minmax(0,1fr)`), títulos de «Tendencias» fuera del cálculo intrínseco, héroe apilado en
  móvil (≤560 px), cabecera compacta a ≤400 px (marca abreviada, botones cortos), pestañas con
  scroll propio y cabecera de página de notificaciones que envuelve. Verificado por barrido
  automático en 7 anchos × 6 rutas.
- **Errores de red centralizados**: `api-error.interceptor` traduce fallos HTTP al sistema de
  mensajes (sesión expirada, servidor caído) sin duplicar manejo por componente.

## [2.0.0] — 2026-09-07

### Añadido — foro privado con llave propia (blindaje de acceso)

- **Modo de acceso PUBLIC/PRIVATE**: interruptor de administración. En PRIVATE toda la API exige
  sesión salvo el arranque (login, registro con invitación, `/site`, `/health`): un visitante solo
  ve la pantalla de entrada. El frontend monta el contenido solo cuando corresponde, así el muro
  no genera ni una petición rechazada.
- **Invitaciones de un solo uso**: códigos `XXXX-XXXX-XXXX` (alfabeto sin caracteres
  confundibles, generados con `SecureRandom`), con nota, caducidad opcional, consumo automático,
  retirada y listado. Solo la administración puede gestionarlos.
- **Muro antifuerza bruta propio**: limitador de ventanas deslizantes en memoria; login limitado
  por IP y por cuenta (8 intentos / 15 min por defecto) y registro por IP. Umbrales
  configurables (`serenity.security.*`).
- **Registro de seguridad**: `audit_log` guarda accesos rechazados, ciclo de vida de las
  invitaciones, registros y cambios de modo de acceso; consulta paginada solo para la
  administración. Cada entrada se escribe en transacción propia (`REQUIRES_NEW`).
- **Cabeceras de endurecimiento**: `nosniff`, `DENY` de frames, CSP `default-src 'none'`,
  política de referente y de permisos en toda la API, y `no-store` en los extremos de sesión.
- **Contraseñas exigentes**: mínimo 10 caracteres con mayúsculas, minúsculas y números, en un
  único `PasswordPolicy` aplicado en registro y cambio de contraseña (frontend y backend).

### Cambiado — cero dependencias de terceros en la autenticación

- **JWT propio (HS256)**: el codec JOSE (cabecera fija, carga útil mínima `sub/role/iat/exp`,
  firma HMAC-SHA256 con `Mac`, comparación en tiempo constante con `MessageDigest.isEqual`) se
  escribe en casa y **se eliminan las tres dependencias jjwt**; la clave de firma exige ahora
  32 bytes mínimos o la aplicación no arranca.
- **CORS estricto**: solo se aceptan las cabeceras `Authorization` y `Content-Type` (antes `*`).
- Panel **Administración → Acceso y seguridad**: interruptor de modo privado, generador y tabla
  de invitaciones, registro de seguridad; el registro muestra el campo de invitación y una
  contraseña exigente solo cuando el modo del foro lo pide.

## [1.6.0] — 2026-09-07

### Añadido — búsqueda de todo el contenido de un miembro (XenForo)

- **«Find all content»**: nueva vista de resultados `/busqueda?author=usuario` que lista las
  discusiones y los mensajes más recientes de cualquier miembro (hasta 10 por sección),
  con su ficha como única coincidencia de la sección de miembros. Endpoint público
  `GET /api/search?author=` (404 si el miembro no existe, 400 si no llega `q` ni `author`).
- Acceso desde el menú «Contenido» de cada perfil («Buscar todo su contenido»), que ahora
  también admite enlaces en el desplegable junto a las opciones de hilos y mensajes.

### Corregido — precisión y pulido de la interfaz

- **Contadores globales exactos**: `GET /api/stats` ya no cuenta los hilos borrados
  blandamente ni sus mensajes; las cifras del foro reflejan solo contenido visible.
- **Pluralización completa**: «1 hilo / 1 respuesta / 1 vista / 1 mensaje / 1 voto» en la
  cabecera de foros, listas de hilos, miniestadísticas de portada y etiquetas, novedades,
  conectados y resultados de búsqueda (antes «1 hilos», «0 resp.»).
- **Hilos similares a ancho completo**: el bloque salía comprimido y centrado al estar
  dentro de la barra de paginación; ahora ocupa todo el ancho del contenido, como en XenForo.
- **Barra superior sin solapes**: con la navegación completa de un miembro del equipo, el
  buscador tapaba los enlaces a 1440 px; los enlaces con homónimo en la barra lateral
  (Trofeos, Ayuda) se retiran en pantallas medianas y vuelven desde 1580 px, y la tagline
  «foro de salud mental» solo se muestra cuando hay espacio de sobra (nunca se parte en
  varias líneas).

## [1.5.0] — 2026-09-07

### Añadido — portada, descubrimiento y reacciones al estilo XenForo/Hypixel

- **Banner de bienvenida en la portada**: cabecera con degradado verde de la marca, eslogan,
  acciones rápidas (Crear hilo o Únete + Qué hay de nuevo) y marcador del foro en tarjetas:
  discusiones, mensajes, miembros y **último miembro registrado** (nuevo campo
  `latestMemberUsername` en `GET /api/stats`).
- **Hilos similares**: bloque bajo las respuestas de cada hilo (`GET /api/threads/{id}/similar`)
  que lista hasta 5 discusiones relacionadas — primero las que comparten etiquetas (por
  actividad), con respaldo a lo último del mismo foro y excluyendo siempre el propio hilo.
- **Reacciones con iconografía propia**: los emojis de las reacciones (chips y selector) se
  sustituyen por iconos SVG del foro con color por tipo (Me gusta azul, Me encanta rojo,
  Jaja ámbar, Guau turquesa, Triste gris, Enfadado naranja), al estilo de la barra de
  reacciones de XenForo 2. Sin emojis en toda la interfaz.

## [1.4.0] — 2026-09-07

### Añadido — configuración del foro al estilo XenForo (popup + preferencias)

- **Popup de cuenta** (menú del nombre en la barra superior, réplica del «visitor tab» de
  XenForo): cabecera con avatar, nombre, título y «Miembro desde: …»; contadores en columnas
  (mensajes, puntos, me gusta) enlazados a tu contenido y clasificación; accesos con icono a tu
  perfil, tu contenido, mensajes privados e hilos vigilados; bloque de preferencias con enlaces
  directos a Preferencias, Firma y Contraseña; «Cerrar sesión» destacado al pie.
- **Enlaces directos a cada pestaña**: `/ajustes?tab=…` (cuenta, perfil, notificaciones,
  privacidad, apariencia) y `/miembros/{usuario}?tab=…` (muro, actividad, mensajes, info) leen
  la pestaña de la URL y la actualizan al navegar, igual que las páginas de cuenta de XenForo.
- Nuevo test: el componente de ajustes abre la pestaña pedida por `?tab=`, aplica la pestaña por
  defecto sin parámetro y cada interruptor envía solo el campo cambiado (52 tests frontend).

## [1.3.0] — 2026-09-06

### Cambiado — identidad por nombre de usuario único

- **El nombre de usuario es el identificador principal**: obligatorio al registrarse, único en
  todo el foro (insensitive a mayúsculas, verificado también a nivel de base de datos) y es el
  nombre que se muestra en publicaciones, likes, sanciones, notificaciones y auditoría. No hay
  nombres reales en ningún punto del sistema.
- **Comprobación de disponibilidad en vivo** al registrarse (`GET /api/auth/username-available`):
  avisa de duplicados, formato inválido y nombres reservados del equipo mientras se escribe.
- Nombres reservados (`staff`, `moderador`, `administrador`, `serenity`, `soporte`…) para que
  nadie suplante al equipo ni a la infraestructura.
- Mundo demo renombrado a apodos seudónimos (`EquipoSerenidad`, `nube_tinta`, `apuntes_y_cafe`,
  `piano_y_lluvia`, `paso_a_paso`) y emojis decorativos sustituidos por iconos SVG del foro.

### Mejorado — consola de moderación y administración

- **Centro de moderación** rediseñado como consola de control: cabecera con contadores en vivo,
  pestañas con icono y conteo, tarjetas de resumen navegables, denuncias y apelaciones con borde
  de estado, filas de sanciones/aislamientos con avatar, diálogos con encabezado dedicado y
  presets de duración (1 h, 24 h, 7 días, 30 días).
- **Administración** rediseñada con el mismo lenguaje: búsqueda con icono, estados de cuenta
  codificados (Activo / Silenciado / Suspendido) con iconografía, acciones por miembro con
  iconos (permisos, suspender, silenciar, eliminar), borrador de sanción destacado, panel de
  configuración en bloques (identidad, altas, normas) y diálogo de permisos con cabecera.
- Corregido: el muro del perfil no cargaba sus publicaciones hasta que se pulsaba la pestaña.

## [1.2.0] — 2026-09-06

### Añadido — R22: página de miembro réplica XenForo (estilo CubeCraft)

- **Maquetación clásica de miembro**: barra lateral (avatar grande, estadísticas en filas,
  rejillas de avatares «Siguiendo»/«Seguidores» con contador y «Mostrar todos», bloque de
  información con género, cumpleaños y ubicación) y columna principal con cabecera de identidad,
  pestañas y muro. Misma estructura que la captura de referencia, con la paleta oscura del foro.
- **Cabecera de identidad**: línea «Título, Género, Edad · desde Ubicación», galones de
  autoridad, **estado** en cursiva (última publicación del propio muro) y línea «Fue visto por
  última vez: viendo …, hace X» alimentada por un latido de presencia (`POST /api/presence/ping`)
  que registra la sección visitada en cada navegación. El botón «Seguir» muestra «Te sigue /
  No te sigue».
- **Comentarios en el muro**: cada publicación admite comentarios anidados (`V17`,
  `profile_post_comments`) con autor, fecha al estilo «Hoy a las 20:15» y **likes propios**
  (`profile_post_comment_likes`); cajas «A X (y N más) les gusta esto.» en publicaciones y
  comentarios, con nombres visibles. Notificaciones al autor del post/comentario.
- **Género** opcional (Femenino/Masculino/Otro) configurable en Ajustes → Perfil, expuesto con
  la edad calculada en la línea de identidad (`users.gender`, `age`).
- Pestañas del perfil renombradas al modelo XenForo: Mensajes del perfil · Actividad reciente
  (feed mezclado por fecha) · Mensajes (hilos/mensajes) · Información (ficha completa y
  edición rápida).

## [1.1.0] — 2026-09-06

### Añadido — R21: autoridad del staff y perfiles por rol

- **Autoridad del equipo**: el staff y la administración no pueden ser ignorados ni recibir
  denuncias, y el equipo no puede ignorar a nadie. Las reglas viven en el backend
  (`IgnoreService`, `ModerationService`) y el perfil expone `viewerCanIgnore`/`viewerCanReport`
  para que la interfaz las refleje siempre.
- **Estética de autoridad en los perfiles**: galones «EQUIPO DE MODERACIÓN» / «ADMINISTRACIÓN»
  en el encabezado y tarjeta «Miembro del equipo» con la explicación de su papel.
- **Denuncias con criterio**: tampoco se pueden denunciar los mensajes propios.
- **Configuración del foro (ADMIN)**: nombre, lema, normas de la comunidad y apertura del
  registro (`GET /api/site` público, `PUT /api/admin/site`), con migración `V16`
  (`site_settings`). El registro cerrado se aplica en el alta; el nombre y el lema se muestran
  en el pie de página y las normas, en la ayuda.
- **Baja de cuentas (ADMIN)**: `DELETE /api/admin/users/{username}` con migración `V15`
  (`users.deleted_at`). La cuenta no puede iniciar sesión (su token deja de autenticar),
  desaparece de directorio/online/cumpleaños/ranking/estadísticas y su perfil responde 404;
  sus mensajes conservan el historial y su nombre queda reservado. Las cuentas del equipo
  no se pueden eliminar.
- Administración → nueva pestaña «Configuración» y acción «Eliminar cuenta» con confirmación.

### Corregido

- El directorio de miembros excluye ahora las cuentas eliminadas y el listado de conectados
  recuperó su ordenación explícita por última actividad al migrar la consulta a JPQL.

## [1.0.0] — 2026-09-06

Primera versión pública completa del foro. Incluye la base (rondas R1–R14, commit inicial del
repositorio) y las rondas R15–R20.

### Añadido — Base del foro (R1–R14)

- Foro XenForo completo: categorías con subforos, hilos fijados/cerrados, respuestas con
  multi-cita, me gusta y paginación.
- Registro/login JWT con roles `MEMBER`, `STAFF`, `ADMIN` y BCrypt.
- Trofeos automáticos por hitos, puntos y escalera de títulos; tabla de líderes.
- Perfiles XenForo con portada, estadísticas, muro con publicaciones y comentarios.
- Seguimiento de hilos («watch»), feed de novedades y buscador global.
- Mensajería privada (conversaciones), menciones `@usuario` y notificaciones.
- Encuestas embebidas en hilos con cierre por fecha.
- Kit de moderación: denuncias con cola, avisos, silencios, baneos, aislamientos, recursos y
  registro; panel de administración con gestión de categorías y permisos.
- Marcadores, presencia («conectados ahora»), estadísticas del sitio y páginas de ayuda.
- Sistema de diseño propio (tema oscuro, tokens SCSS, iconos SVG inline) y editor de textos
  con barra de formato al estilo XenForo.

### Añadido — R15: capa social

- Seguir miembros con muro de actividad, seguidores/seguidos.
- Avisos del staff destacados para toda la comunidad.
- Editor de mensajes enriquecido con previsualización y citas acumulativas entre hilos.

### Añadido — R16: centro de ajustes y privacidad

- «Ajustes» unificado: perfil, preferencias, seguridad y privacidad.
- Privacidad efectiva: los miembros ignorados desaparecen de tu experiencia en ambos sentidos.
- Perfil personalizable (bio, ubicación, firma) con vista previa.

### Añadido — R17: calidad de conversación

- Mejor respuesta: el autor marca la solución; el hilo pasa a «resuelto».
- Borradores automáticos al responder o crear hilos.
- Ordenación de listados (recientes, populares, sin responder) y enlaces permanentes limpios.

### Añadido — R18: usabilidad social

- Tarjeta de miembro al pasar el cursor (avatar, rango, estadísticas, acciones).
- Confirmación modal en todas las acciones destructivas de moderación.

### Añadido — R19: clasificación y comunidad

- Prefijos de hilo por foro con filtrado de listados.
- Etiquetas (máx. 5) con autocompletado, nube de etiquetas y páginas por etiqueta.
- Historial de ediciones: cada edición guarda revisión con motivo; restauración no destructiva.
- Lista de ignorados gestionable y widget de «conectados ahora» con staff destacado.

### Añadido — R20: comunidad y sindicación

- **Cumpleaños**: fecha de nacimiento pública opcional; aviso «¡Hoy es su cumpleaños!» en el
  perfil y widget de próximos cumpleaños en portada (hoy primero, con edad que cumplen;
  29-F se celebra el 28 en años no bisiestos). Migración `V14` con backfill idempotente.
- **RSS**: `GET /api/feed/rss.xml` público con los 20 últimos hilos activos (RSS 2.0, fechas
  RFC 822 GMT, extractos de 280 caracteres); enlace «RSS del foro» en la portada.

### Corregido

- CI: el paso de tests del backend fallaba en GitHub Actions desde R15 por dos motivos
  encadenados: el conflicto entre `junit-platform-console-standalone` (test scope) y Jupiter 5.12
  de `spring-boot-starter-test` bajo Surefire (se retira el lanzador del `pom.xml`; los scripts lo
  toman del bundle de herramientas) y una aserción frágil en `ForumFlowTest` que dependía del
  orden de ejecución de las clases de test (`fix(tests)`). El pipeline además publica el resumen
  de Surefire como anotaciones cuando falla, para diagnosticar sin descargar logs.
- Añadido `scripts-agent-ai/bootstrap-deps.sh` para reconstruir el entorno de dependencias offline.

### Cambiado

- Versionado del proyecto unificado a SemVer con etiquetas Git por versión; políticas de
  dependencias (versiones exactas, `npm ci`, actualizaciones deliberadas) documentadas en
  `README.md`.
- Documentación regenerada: `README.md` (instalación paso a paso y funcionalidades),
  `docs/API.md` (contrato REST completo) y `docs/ARCHITECTURE.md` (decisiones V1–V14).

[1.0.0]: https://github.com/Sergiio12/ARENA-AI/releases/tag/v1.0.0


