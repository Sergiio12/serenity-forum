# ui-audit — medir la interfaz real

Guiones de Node sobre un Chromium sin cabeza:

- `npm run audit` — recorre las 45 rutas (28 pantallas y las 17 pestañas de
  Ajustes, Moderación y Administración que no son la primera) en dos anchos (1366 y 390 px) con la
  sesión de un miembro de demostración (las tres de invitado —acceso, alta,
  contraseña olvidada— sin sesión) y lista, en TSV, lo que rompe la
  simetría o el tacto: **botones hermanos de una misma fila con alturas distintas o radios distintos**,
  **objetivos interactivos de menos de 24 px**, **desbordes horizontales**,
  **texto para lectores que se ha hecho visible o se ha ocultado por completo** (`visually-hidden`),
  **botones y campos sin nombre accesible** (`a11y-name`; el placeholder no
  cuenta: se va al escribir) y **pistas o errores de campo que el campo no
  anuncia** (`a11y-describe`: un `.field-hint`/`.field-error` dentro de un
  `.form-field` de un solo control exige que ese control lo apunte con
  `aria-describedby`). `SERENITY_AUDIT_PAGES=/,/moderacion` limita el recorrido a esas rutas.
- `npm run shots -- ./out [filtro]` — captura cada pantalla (escritorio y
  móvil, anónima y con sesión) para mirarla antes y después de un cambio.
- `npm run snapshots -- write|check [./snapshots] [filtro]` — regresión
  visual: `write` guarda una captura de página completa de cada pantalla con
  sesión (25 rutas × 1366 y 390 px) y `check` vuelve a capturarlas y las
  compara píxel a píxel con la referencia; por cada cambio deja un
  `*.diff.png` (en rojo lo que difiere) y termina con código 1. Para que dos
  capturas de la misma interfaz sean iguales congela el reloj
  (`SERENITY_SNAPSHOT_CLOCK`, por defecto `2027-01-01T12:00:00Z`), anula
  animaciones y transiciones, oculta cursor de texto, barras de desplazamiento
  y avisos efímeros, y tolera el tramado de los degradados
  (`SERENITY_SNAPSHOT_THRESHOLD`, diferencia por canal, por defecto 8) además
  de un puñado de píxeles sueltos por pantalla (`SERENITY_SNAPSHOT_TOLERANCE`,
  por defecto 4: el antialias de un glifo). Las referencias viven fuera de git (`snapshots/` está en
  `.gitignore`): se escriben antes de tocar estilos y se comprueban después.
- `npm run states -- [filtro]` — contraste **por estado**: para cada control
  distinto de cada pantalla (botones, enlaces-botón, pestañas, campos, chips;
  hasta 40 firmas por ruta) mide en reposo, con el puntero encima y con el
  foco, en light y en dark, el contraste del texto frente al fondo que se
  pinta de verdad (compositando tintes translúcidos, degradados y
  `color-mix`), incluidas las pistas `placeholder` visibles de esas firmas;
  también mide los iconos solitarios y el borde de los campos cuando su
  fondo no se distingue del panel (1.4.11) y si el foco deja algún rastro
  visible (2.4.7). Mide a 1366 y 390 px (`SERENITY_STATES_WIDTHS`), con la letra
  por defecto del navegador que se pida (`SERENITY_STATES_FONT=20` para la batería
  entera con la letra ampliada, como en U-49) y la altura de ventana que se pida
  (`SERENITY_STATES_HEIGHT=667`, un teléfono pequeño, como en U-50; `make ui-states-phone`
  junta las tres variables), abre las
  capas que solo existen tras un clic (`LAYERS`: menús y búsqueda móvil de la cabecera, barra de
  selección de categorías, ficha de miembro fijada desde el avatar, ficha
  de reacciones, selector, menú «…», denuncia, aviso, prefijo y etiquetas,
  herramientas de moderación, y los diálogos de las consolas: nueva sanción,
  ficha de una sanción del historial —`semilla-demo.py` deja una levantada— y
  permisos de un miembro) y pasa además por **todo el texto estático**
  visible que no sea un control. Lista en TSV lo que baja de AA (4.5:1 texto,
  3:1 texto grande, iconos y bordes) y resume por stderr. Las casillas, radios
  y deslizadores los pinta el navegador y no se miden. `SERENITY_STATES_PAGES`
  sustituye la lista fija de rutas (p. ej. un perfil del equipo);
  `SERENITY_STATES_THEMES=calm-light,calm-dark` mide el modo calma (por defecto
  `light,dark`). También comprueba que el **centro de cada control visible recibe
  el clic** (`covered`: un menú bajo la tarjeta siguiente, una capa sobre otra);
  para eso congela con `animation-duration: 0s`, no con `animation: none`, de modo
  que lo que deja `animation-fill-mode` (un `transform` que crea contexto de
  apilamiento) siga presente. Y en cada capa abierta prueba el **teclado**: en un
  modal, doce Tab no salen de él (`tab-trap`); Escape la cierra (`escape`) y el
  foco vuelve al botón que la abrió o, si ese botón era una opción de menú que ya
  no existe, al botón del menú (`focus-return`). Los diálogos y los **paneles en
  línea** que sustituyen a su botón (editar un mensaje del hilo o del muro, «Editar
  perfil», editar un foro, renombrar o añadir sinónimo a una etiqueta) tienen además
  que recibir el foco al abrirse (`focus-enter`); los paneles se cierran con su
  «Cancelar» (`close`, buscado dentro del panel o de `closeIn`; si falta, `close`) y el
  foco debe volver al botón que indica `returnTo` (U-61). Las capas incluyen los diálogos
  que preceden a una acción (eliminar mensaje, suspender cuenta): medirlos no la
  ejecuta, porque nunca se pulsa Enter y Escape cancela. A 390 px mide además el
  **tamaño de los objetivos** (`target-size`, WCAG 2.5.8): un control de menos de
  24×24 px con otro a menos de 12 px de su centro; los enlaces dentro de una frase
  quedan exentos. Para «cubierto» y tamaño cuentan también los enlaces sueltos, no
  solo los botones. «Cubierto» señala también el control que ni desplazando llega a
  la pantalla (una capa fija más alta o más ancha que la ventana). A lo ancho de móvil
  recorre además cada ruta con Tab (**`focus-obscured`**, WCAG 2.4.11): el control que al
  recibir el foco queda bajo la cabecera pegajosa o bajo la barra inferior; se eximen las
  áreas de texto (el navegador trae el cursor, no la caja) y lo más alto que el hueco libre.
  Al primer ancho mira el **esquema de títulos** de cada ruta (**`outline`**, WCAG 1.3.1,
  2.4.6): un solo `h1`, que va el primero, y ningún salto de nivel hacia abajo (`h2 → h4`);
  cuenta el pie, porque el lector lo lista con los demás, y solo los títulos visibles. El resumen
  también indica cuántas pistas `placeholder` se midieron por estado y su contraste mínimo,
  distinguiendo texto normal y grande; cero muestras no significa que todas hayan superado la prueba.
  Al final hace una pasada de **reflujo** (WCAG 1.4.10): a 320 px
  con la letra por defecto, a 390 px con la letra del navegador a 20 px y a 768 px
  con la letra a 24 px, ninguna ruta puede desplazarse en horizontal; en rutas públicas
  se comprueba tanto con sesión como de invitado. Si alguna falla, señala el elemento más
  externo que asoma fuera de una tira con desplazamiento propio. La letra se fija en el navegador (`launch(…, { defaultFontSize })`, flag
  `--blink-settings=defaultFontSize`), no con un estilo en `<html>`: así las
  consultas de medios en `em` responden como en el navegador real de quien sube la
  letra en los ajustes (`SERENITY_STATES_WIDTHS=0` ejecuta solo esa pasada, en
  minuto y medio; `SERENITY_STATES_REFLOW=0` la quita). Conviene
  pasarlo con dos cuentas (`SERENITY_USER=admin` y un miembro): los estados
  «míos» y las capas disponibles cambian con quien mira; un paso de `LAYERS`
  con prefijo `*` prueba cada coincidencia hasta que aparece el siguiente. Para medir la nota
  privada y su confirmación sin modificar la API: `SERENITY_USER=admin
  SERENITY_STATES_STAFF_NOTES_FIXTURE=1 SERENITY_STATES_PAGES=/miembros/nube_tinta make ui-states`;
  la nota es simulada y las escrituras se bloquean durante la medición. Con
  `SERENITY_STATES_BANS_FIXTURE=1 SERENITY_STATES_PAGES='/moderacion?pestana=sanciones'`
  se miden la tabla y la ficha de sanción con datos simulados, sin modificar ninguna cuenta.
  `SERENITY_STATES_PROFILE_POINTS_FIXTURE=1` permite medir también el error y reintento de los
  puntos de advertencia del perfil, sin emitir ningún aviso real. Nació en
  2.141.2 tras comprobar que la política estática de tokens (`make a11y-check`)
  no veía los tintes de hover ni los bordes de campo; en 2.141.3 encontró que el
  selector de reacciones no se abría con ningún clic; en 2.141.5, que el menú «…»
  quedaba debajo del mensaje siguiente y que en móvil la navegación tapaba el
  menú de la cuenta.
- `npm run guest-reflow` — comprueba de invitado la cabecera, el enlace de salto con y sin foco,
  botones con contorno, icono, texto visible y centro pulsable, y un cumpleaños con nombre largo
  a 320–768 px con letra normal y ampliada, en español e inglés. Añade pasadas táctiles desde
  320 × 240 con letra de 28 y 32 px: la cabecera no cambia de escala, reserva su altura real para
  el desplazamiento del foco y, al abrir la búsqueda con el dedo, su botón sigue alcanzable con
  `Tab` y el foco vuelve a una acción visible al cerrar. Intercepta un GET y bloquea escrituras;
  también `make ui-guest-reflow`.
- `npm run moderation-regression` — usa una cuenta con acceso a moderación y ensaya en escritorio
  y móvil filtros desordenados, confirmaciones desfasadas, fallos 503, foco, envío único y borradores
  de denuncias, cuarentena, apelaciones, sanciones, aislamientos y señales. Comprueba también que
  cerrar una sanción pendiente no cancela su solicitud, que el borrador se recupera tras un error
  y que los avisos transitorios contrastan en los cuatro temas; también el reintento de página y el
  nombre accesible del contador de mensajes. Las colas, el contador y las mutaciones de prueba se interceptan en Chromium:
  **no realiza acciones de moderación reales**. El resto de la navegación y la sesión usan la API;
  requiere la SPA y la API levantadas. `SERENITY_MODERATION_WIDTHS=390` permite limitar la pasada
  a un ancho. También `make ui-moderation-regression`.
- `npm run report-batch-regression` — recorre una cola larga en español e inglés con teclado: alcance
  de la selección, casilla parcial, barra y foco al desplazarse, Escape por capas, errores, envío único,
  selección y nota conservadas ante respuestas tardías, y vuelta desde una última página vacía. Mide
  reflujo, texto largo, contornos, iconos y contraste de la barra en cuatro temas. La sesión usa la API
  de demo; datos y respuestas son simulados y **ninguna escritura posterior al acceso llega a la API**.
  Requiere SPA y API; también `make ui-report-batch-regression`. Para probar letra y ventana exigentes:
  `SERENITY_REPORT_WIDTHS=320 SERENITY_REPORT_FONT=24 SERENITY_REPORT_HEIGHT=240`.
- `npm run queue-pagination-regression` — recorre denuncias, sanciones, apelaciones, señales y registro
  en español e inglés: anuncia la página recibida, mantiene el foco y recupera la última página válida
  cuando la cola cambia. Ensaya reintentos, respuestas tardías, teclado, posición real del foco,
  iconos, contornos y contraste en cuatro temas. Comprueba las fichas activas e históricas con un
  usuario de 20 caracteres, motivo y nota largos sin espacios, controles pulsables y retorno del foco
  incluso en ventanas muy bajas. Comprueba que el historial no atenúa texto ni botones y distingue
  levantamientos manuales de expiraciones automáticas. Simula la caducidad mientras la ficha o la
  confirmación tienen el foco: el estado se actualiza, la acción no se ejecuta ni pierde el foco y
  no se envía el POST.
  La sesión usa la API de demo; datos y respuestas se simulan y **ninguna escritura posterior al acceso
  llega a la API**. También
  `make ui-queue-pagination-regression`. Para una ventana muy baja con letra ampliada:
  `SERENITY_QUEUE_PAGING_WIDTHS=320 SERENITY_QUEUE_PAGING_FONT=24 SERENITY_QUEUE_PAGING_HEIGHT=240`.
- `npm run feedback-regression` — prueba avisos largos y múltiples, lectura y desplazamiento por
  teclado, pausa del temporizador, cierre y acciones sin perder el foco, contraste de botones en los
  cuatro temas y convivencia con el diálogo de sanción y el dock. Usa la SPA en modo desarrollo para
  emitir avisos simulados mediante su servicio real; la sesión usa la API y **las escrituras se
  bloquean**. También `make ui-feedback-regression`. Para una ventana baja y texto ampliado:
  `SERENITY_FEEDBACK_WIDTHS=320 SERENITY_FEEDBACK_FONT=24 SERENITY_FEEDBACK_HEIGHT=240`. Se puede
  repetir con `SERENITY_FEEDBACK_FONT=32` para texto al 200 %. En ventanas muy bajas con texto
  ampliado el dock pasa al final de la página, accesible por teclado y puntero, para dejar sitio
  al campo, los avisos y sus botones. Con la letra al 200 % la barra se reparte en tres columnas y
  dos filas: comprueba que cada acceso sigue midiendo 44 px, que los rótulos conservan palabras
  completas (ajuste `break-word`, nunca `anywhere`) y que `--dock-h` coincide con la altura medida.
- `npm run forced-colors-regression` — emula colores forzados claros y oscuros en Chromium y verifica
  foco y contraste del contorno, selección de navegación, pestañas, botones, radios, sugerencias y
  estados del interruptor; incluye avisos y diálogos. Recorre 1366 × 900 y 390 × 844 con letra normal,
  y 320 × 240 con letra al 200 %, en español e inglés. Usa una sesión de administrador y **bloquea las escrituras**;
  requiere SPA en desarrollo y API. También `make ui-forced-colors-regression`. La emulación no
  sustituye pruebas con Alto contraste de Windows ni con lectores de pantalla.
- `npm run reflow-regression` — espera a que portada y perfil del miembro de demostración hayan
  cargado sus contenidos, y verifica texto, controles y títulos largos sin desbordes ni recortes
  a 1366 × 900, 390 × 844 y 320 × 240 con letra del navegador de 24 y 32 px, en español e inglés.
  Los títulos compactos de escritorio conservan el texto completo en su `title`; en móvil se ven
  completos. Comprueba además que las filas de estadísticas y de datos del perfil no se solapan ni
  salen de su tarjeta cuando la ubicación trae 100 caracteres sin espacios, y que el valor conserva
  un ancho legible en vez de partirse letra a letra. La ubicación larga se inyecta en la respuesta
  del GET y **se bloquean las escrituras**. Requiere la SPA y la API con datos de demostración;
  también `make ui-reflow-regression`.
- `npm run queue-session-regression` — ensaya en español e inglés cambios de cuenta y permisos,
  limpieza de borradores, confirmaciones caducadas, navegación durante un POST, bloqueo de duplicados y
  foco en reintentos lentos. Comprueba contornos, iconos y reflujo. Utiliza la SPA en modo desarrollo
  y una sesión de administrador de prueba; permisos, datos y respuestas se simulan y **todas las
  escrituras API se bloquean**. Requiere SPA y API; también `make ui-queue-session-regression`.
  Opcionalmente `SERENITY_MODERATION_WIDTHS=320 SERENITY_QUEUE_FONT=24` amplía la letra.
- `npm run sanction-gate-regression` — recorre la puerta de cuenta suspendida en español e inglés:
  errores dentro del formulario, foco y reflujo, cambio de sanción y descarte del borrador, lecturas
  y envíos pendientes al cambiar de sesión, bloqueo de duplicados y revalidación al volver a la misma
  cuenta. Comprueba también la revalidación al volver a la pestaña, el fin del reloj, el fallo de
  comprobación y su reintento, sin enviar una apelación vencida. Una respuesta HTTP 204 y un observable
  vacío simulado verifican que no se dé por confirmado el envío ni se quite una sanción sin datos;
  el único botón de comprobación queda junto al reloj y conserva el foco incluso al vencer.
  La cuenta es de demostración; las respuestas se simulan y **todas las escrituras posteriores
  al acceso se bloquean**. Requiere SPA en desarrollo y API; también `make ui-sanction-gate-regression`.
  Para ventana baja y letra ampliada: `SERENITY_SANCTION_WIDTHS=320 SERENITY_SANCTION_FONT=24
  SERENITY_SANCTION_HEIGHT=240 make ui-sanction-gate-regression`.
- `npm run staff-notes-regression` — ensaya notas privadas del perfil en español e inglés:
  revocación de permisos durante una confirmación, borradores solo en memoria, edición multilínea
  con Ctrl+Enter, navegación durante escrituras pendientes, bloqueo de duplicados, reintentos y foco.
  Comprueba botones con texto,
  icono y contorno, y reflujo de notas y diálogos con texto largo. La sesión usa la API de demo;
  notas y permisos se simulan y **todas las escrituras API se bloquean**. Requiere SPA y API y
  también puede ejecutarse con `make ui-staff-notes-regression`. Para letra ampliada:
  `SERENITY_STAFF_NOTES_WIDTHS=320 SERENITY_STAFF_NOTES_FONT=24`.
- `npm run profile-moderation-regression` — verifica en español e inglés la moderación del perfil:
  confirmaciones de suspensión, cambio de sesión, avisos pendientes al navegar, bloqueo de duplicados,
  actualización de puntos, errores y reintentos con foco, y formularios conservados al cancelar. Comprueba iconos, contornos y reflujo de
  menús, historiales y diálogos con texto largo. Usa una sesión de demostración y respuestas simuladas;
  **todas las escrituras API se bloquean después del acceso**. Requiere SPA y API y también se ejecuta
  con `make ui-profile-moderation-regression`. Para letra ampliada:
  `SERENITY_PROFILE_WIDTHS=320 SERENITY_PROFILE_FONT=24`.
- `npm run profile-wall-regression` — comprueba el muro en español e inglés: permiso granular y
  revocación durante una confirmación, sesiones y borradores aislados, publicación pendiente al
  navegar, comentarios y denuncias sin duplicados, lectura pública y acceso silencioso, reintento,
  foco, botones con icono y contorno y reflujo con textos largos. La cuenta es de demostración;
  los datos del muro y las respuestas de las acciones se simulan y **todas las escrituras se
  bloquean**. Requiere SPA y API; también `make ui-profile-wall-regression`. Para letra ampliada:
  `SERENITY_WALL_WIDTHS=320 SERENITY_WALL_FONT=24`.
- `npm run thread-report-regression` — comprueba denuncias y acciones del hilo en español e inglés:
  bloqueo sin duplicados, dos denuncias simultáneas, resultado diferido, errores dentro del diálogo
  y reintento con foco, navegación y cambio de sesión, contorno, iconos y reflujo. Un visitante puede
  leer e intentar las acciones: va al acceso sin POST ni aviso y conserva el destino. Se emplea una
  cuenta de demostración; los mensajes y las respuestas se simulan y **todas las escrituras se
  bloquean**. Requiere SPA y API; también `make ui-thread-report-regression`. Para letra ampliada:
  `SERENITY_THREAD_WIDTHS=320 SERENITY_THREAD_FONT=24`.
- `npm run thread-interactions-regression` — prueba con teclado citas entre páginas y aislamiento entre
  hilos, reacción y agradecimiento simultáneos, bloqueos accesibles, foco al retirar un chip, respuestas
  pendientes, borradores editados y cambio de cuenta. También verifica el selector de reacciones tras
  la animación y al redimensionar la ventana: seis opciones visibles, pulsables y de al menos 44 × 44 px.
  Usa datos simulados y **bloquea todas las escrituras**; requiere SPA y API. También
  `make ui-thread-interactions-regression`, con las mismas variables `SERENITY_THREAD_WIDTHS` y
  `SERENITY_THREAD_FONT` para reflujo y letra ampliada.
- `npm run thread-moderation-regression` — ensaya herramientas del hilo y lotes con teclado: selección
  correcta del foro, reintento de destinos, respuestas tardías, permiso delegado y revocado, bloqueos,
  fallos parciales y recuperación del foco. Verifica además que Escape cierre solo la capa superior sin
  perder la selección, que el menú permanezca pulsable sobre la barra y que esta se pueda desplazar en
  ventanas de solo 240 px de alto. Comprueba iconos, contornos y reflujo en español e inglés. Usa datos
  simulados y **bloquea todas las escrituras**; requiere SPA y API. También
  `make ui-thread-moderation-regression`. Para letra ampliada:
  `SERENITY_THREAD_MOD_WIDTHS=320 SERENITY_THREAD_MOD_FONT=24`.
- `npm run category-moderation-regression` — recorre categorías como visitante y moderador en español
  e inglés: acceso silencioso al crear un hilo, reflujo con títulos largos, casillas de 24 px, capas
  y foco, búsqueda sobre la barra en ventanas bajas, fallos parciales, bloqueo compartido con el hilo,
  limpieza de la búsqueda al cambiar de sesión y una acción elegida antes del autofocus de confirmación.
  Usa datos simulados e **intercepta todas las escrituras**; requiere SPA en desarrollo y API. También
  `make ui-category-moderation-regression`. Para letra ampliada:
  `SERENITY_CATEGORY_WIDTHS=320 SERENITY_CATEGORY_FONT=24`.
- `npm run shell-search-regression` — prueba la búsqueda pública con teclado, sugerencia activa y
  destino correcto, lecturas canceladas, desplazamiento en ventanas bajas, cambios entre móvil y
  escritorio, capas, foco e historial del navegador. Reproduce el desenfoque que puede ocurrir antes
  del evento de cambio de tamaño y comprueba que un traslado voluntario del foco no abra otra capa.
  Recorre español e inglés con letra normal y ampliada y **bloquea las escrituras**; requiere SPA
  en desarrollo y API. También `make ui-shell-search-regression`.
- `npm run ime-regression` — simula composición de texto en Chromium mediante CDP para búsquedas,
  filtros de moderación y administración, etiquetas y el muro en español e inglés. Comprueba que Enter
  y Ctrl+Enter no ejecuten una acción al confirmar candidatos, que Escape no cierre un editor durante
  la composición, y que un clic explícito confirme el texto antes de enviarlo. Verifica formularios,
  nombres accesibles, iconos, contornos, foco y envíos únicos; también prueba Enter, Espacio y puntero
  sobre botones ocupados. La sesión usa la API de demo, pero **todas las escrituras posteriores al acceso
  se interceptan** y las respuestas de prueba se simulan. Requiere SPA y API; también
  `make ui-ime-regression`. Por defecto recorre 1366 y 390 px; para una pantalla estrecha y muy baja
  con letra ampliada: `SERENITY_IME_WIDTHS=320 SERENITY_IME_FONT=24 SERENITY_IME_HEIGHT=240 make ui-ime-regression`.
  Los avisos de los fallos simulados se cierran antes del caso independiente de clic en composición.
  CDP usa `Input.insertText` para emular la confirmación: esta prueba no sustituye una comprobación
  manual con un IME real ni con Safari o lectores de pantalla.
- `npm run ime-pointer-regression` — en 320 × 240 px y letra de 24 px, acumula dos errores 503 a través
  de las acciones reales, desplaza con la rueda hasta el botón y mantiene la pulsación con ratón y
  tacto tanto sin composición como durante ella. Comprueba cambios de tamaño, arrastre del tirador del
  editor, foco, texto y envío único
  en español e inglés, sin cerrar los avisos. **Intercepta todas las escrituras**; requiere SPA y API.
  También `make ui-ime-pointer-regression`. La composición y el tacto son simulados por Chromium, no
  sustituyen las pruebas con dispositivos o IME físicos.
- `npm run ime-replay-regression` — fuerza una confirmación posterior al clic y comprueba en Chromium
  el modelo de Angular, el `submitter` y la validación nativa (incluido `formnovalidate`), la cancelación
  del clic y de otra activación sin puntero, el estado deshabilitado, un campo retirado y el plazo de
  espera. Recorre 1366 × 900 y 320 × 240, en español e inglés; **bloquea todas las escrituras**. Para
  comprobar la validación se activa explícitamente en la prueba, ya que Angular añade `novalidate`.
  También `make ui-ime-replay-regression`; los eventos sintéticos no prueban un IME real ni lectores
  de pantalla.
- `npm run dossiers-regression` — con una sesión de administrador comprueba identidad del inspector,
  errores 404/503 en español e inglés, reintentos, foco, fichas concurrentes y retirada/restitución
  de permisos, además del contraste de los mensajes y el estado de sanción en los cuatro temas.
  Las fichas, colas y cambios de permisos son respuestas simuladas; **todas las escrituras API se
  bloquean** después de abrir la sesión, incluidas las comprobaciones de presencia, el ticket de
  notificaciones y el guardado de la preferencia de idioma. Requiere SPA y API; también
  `make ui-dossiers-regression`. Se puede elegir `SERENITY_ADMIN`, limitar anchos con
  `SERENITY_MODERATION_WIDTHS=320` y ampliar la letra con `SERENITY_DOSSIER_FONT=24`.
- `npm run overview-regression` — prueba la actualización conjunta de resumen y actividad,
  errores y reintentos con foco, carreras entre contadores, retirada y restitución de permisos,
  señales independientes y destinos de las colas en español e inglés. Comprueba contorno, icono,
  reflujo y contraste de los mensajes en cuatro temas. Usa una sesión de administrador y respuestas
  simuladas; **bloquea todas las escrituras API** después del acceso. Requiere SPA y API; también
  `make ui-overview-regression`. Opcionalmente `SERENITY_MODERATION_WIDTHS=320` y
  `SERENITY_OVERVIEW_FONT=24` prueban una pantalla estrecha con letra ampliada.
- `npm run safety-regression` — comprueba cola e historial de señales, errores y reintentos sin
  perder el foco, borradores sin almacenamiento, retirada de permisos, navegación durante una revisión,
  bloqueo de envíos repetidos y actualización del distintivo tras salir. Verifica español e inglés,
  iconos, contornos, contraste de estados y reflujo. Usa una sesión de administrador, pero las señales,
  los permisos y las revisiones son simulados; **no realiza escrituras reales**. Requiere SPA y API;
  también `make ui-safety-regression`. Opcionalmente `SERENITY_MODERATION_WIDTHS=320` y
  `SERENITY_SAFETY_FONT=24` prueban letra ampliada en pantalla estrecha.
- `npm run log-regression` — prueba el registro en español e inglés: nombres de objetivos y orden
  localizado de acciones, filtros aplicados y pendientes, retirada y recuperación de permisos,
  respuestas tardías, paginación fuera de rango y foco durante el reintento. Comprueba iconos,
  contornos, contraste en cuatro temas y geometría interna (no solo el ancho del documento),
  también en las tarjetas compartidas de sanciones, avisos y aislamientos con textos largos.
  Usa una sesión de administrador y datos simulados; **bloquea todas las escrituras API** después
  del acceso. Requiere SPA y API; también `make ui-log-regression`. Opcionalmente
  `SERENITY_MODERATION_WIDTHS=320 SERENITY_LOG_FONT=24` ensaya letra ampliada en pantalla estrecha.
- `npm run stepup-regression` — ensaya el diálogo de confirmación de identidad en español e
  inglés, foco y Tab, contraseña borrada al cancelar, respuesta tardía ignorada, reintento exitoso
  que conserva los borradores y caducidad de sesión si el reintento recibe 401. Comprueba iconos,
  contornos y geometría interna del campo y los botones, incluida la opción de llave simulada.
  Las sanciones, el requisito de reautenticación y las respuestas se simulan; **todas las escrituras
  API se bloquean** después del acceso. Requiere SPA y API; también `make ui-stepup-regression`.
  `SERENITY_MODERATION_WIDTHS=320 SERENITY_STEPUP_FONT=24` amplía la letra en pantalla estrecha.
- `npm run outages -- [filtro]` — qué ve quien llega a cada página **cuando la
  API no responde**: abre cada ruta navegando desde la portada (como un clic) con
  todos los `GET /api/*` en 503 —salvo la sesión, que ya estaba en memoria— y
  clasifica lo que queda en `<main>`: `retry` (hay «Reintentar»), `message` (lo
  explica sin botón: formularios), `static` (no pidió nada), `notfound` (dice «no
  encontrado» ante un fallo de servidor) y `silent` (falló y no dice nada). Los
  sondeos de la cabecera y las peticiones accesorias de una página (`ACCESSORY`:
  sugerencias de apodo, normas propias del foro en Ayuda) no cuentan como fallo
  suyo. Falla con `notfound` o `silent` (`SERENITY_OUTAGES_ALLOW` para excepciones
  justificadas; `SERENITY_OUTAGES_PAGES` para otras rutas). `make ui-outages`
  (U-72/U-73).
- `npm run csp -- [filtro]` — la SPA **de producción bajo la Content-Security-Policy
  real** del despliegue: sirve `dist/web/browser` con las cabeceras de
  `deploy/nginx` (la CSP se lee de `default.conf.template`, así que probar un
  cambio de política es editarla y volver a correr), hace de proxy de `/api` y
  recorre las 45 rutas como invitado y con sesión anotando cada
  `securitypolicyviolation`, cada error de consola de la política o de Trusted
  Types y cada error de página. Comprueba además lo que la política podría romper
  en silencio: el service worker registrado (su URL va firmada por la política
  `serenity`), el texto enriquecido de un hilo pintado (firma `angular`) y que el
  índice no lleve scripts en línea. Requiere `make web-build` y la API; escucha en
  `SERENITY_CSP_PORT` (4310). `make ui-csp` (S-50).
- `npm run passkeys` — las llaves de acceso de extremo a extremo (B-82, ADR 0043)
  con el **autenticador virtual de Chromium** (dominio CDP `WebAuthn`, CTAP2,
  interno, con verificación de usuario): registra una llave desde Ajustes, comprueba
  que la contraseña sola devuelve el reto `{totp: false, passkey: true}`, entra por
  la SPA con el botón «Usar llave de acceso», prueba que una contraseña incorrecta no
  retira la llave y la retira con la buena, dejando la cuenta como estaba. Requiere
  la SPA (`:4200`) y la API; `SERENITY_USER` (por defecto `paso_a_paso`). Si una
  ejecución anterior quedó a medias, retira el factor con la cuenta `admin` antes de
  empezar. Cuenta contra el muro de login (8 intentos/15 min por IP): no encadenar
  más de una ejecución seguida. `make ui-passkeys`.
- `npm run brand [-- ./salida]` — regenera los ficheros de marca a partir de
  `assets/brand/mark.svg`: iconos de la PWA 192/512 (transparentes y
  `maskable`) y la imagen social `og-default.png` con las tipografías del
  repositorio. No necesita la API ni la SPA levantadas (`docs/DESIGN.md`, 4b).

## Uso

```sh
# API y SPA en marcha (make api-run / make web-serve, o el compose)
cd tools/ui-audit && npm install
SERENITY_BASE=http://localhost:4200 SERENITY_API=http://localhost:8080 npm run audit > audit.tsv
npm run shots -- ./out
SERENITY_USER=admin npm run snapshots -- write     # antes de un cambio de estilos
SERENITY_USER=admin npm run snapshots -- check     # después; make ui-snapshots-write / -check hacen lo mismo
SERENITY_USER=admin npm run states -- /admin       # contraste por estado de una ruta; make ui-states ROUTE=/admin
make ui-states-phone                               # 390×667 con letra a 20 px: menús, fichas y diálogos caben o se desplazan
SERENITY_USER=admin npm run outages                # cada ruta con la API en 503: «Reintentar», nunca «no encontrado» ni silencio; make ui-outages
make web-build && SERENITY_USER=admin npm run csp  # el build de producción bajo la CSP real (Trusted Types): sin violaciones en 45 rutas; make ui-csp
```

Las capturas dependen del estado de los datos (hilos leídos, avisos
pendientes, quién está conectado, contadores): `write` y `check` deben correr
contra la misma base sin navegar entre medias con la misma cuenta ni iniciar
sesión con otras (aparecerían en «Conectados»), y `check` tarda unos dos
minutos. La sesión se guarda en el directorio temporal del sistema y se
reutiliza entre ejecuciones (se valida con `/api/auth/me`;
`SERENITY_SESSION_CACHE=` vacío la desactiva), porque el limitador de inicio
de sesión de la API admite 8 por cuarto de hora y una tanda de auditoría,
capturas y regresión los agotaba.

Variables: `SERENITY_BASE` (SPA), `SERENITY_API` (API), `SERENITY_USER` /
`SERENITY_PASSWORD` (cuenta con la que navegar; por defecto una de
demostración) y `SERENITY_CHROME` (ruta a un Chrome local, por ejemplo
`C:\Program Files\Google\Chrome\Application\chrome.exe`; sin ella se usa el
Chromium empaquetado de `@sparticuz/chromium`, que en Linux necesita extraer
sus bibliotecas: `browser.mjs` lo hace solo).

## Qué no es

No es una puerta de `make check`: necesita un navegador y las dos aplicaciones
levantadas, y sus hallazgos piden criterio (un enlace de texto de 19 px dentro
de un párrafo no es un botón pequeño; la tarjeta de una notificación junto a
su botón de cerrar no son «hermanos» que deban medir igual). Se usa en cada
ronda de interfaz y sus resultados se recogen en `docs/UI-AUDIT-2026-10.md`.
