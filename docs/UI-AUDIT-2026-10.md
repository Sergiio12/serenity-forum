# Auditoría de interfaz — 2026-10-14 (v2.119.0)

Primera pasada de la interfaz **medida**, no solo mirada: capturas de las 23
rutas de la SPA en escritorio (1366 px) y móvil (390 px), anónimas y con
sesión, y un auditor en Chromium sin cabeza (`tools/ui-audit`) que lista lo
que un ojo tarda en ver: botones hermanos con alturas o radios distintos,
objetivos interactivos por debajo de 24 px, desbordes horizontales y botones
sin nombre accesible. Las cifras de «antes» salen de la primera ejecución; las
de «después», de la misma ejecución tras los cambios. La segunda pasada
(v2.139.0) está al final.

| Métrica (filas del TSV, 23 rutas × 2 anchos) | Antes | Después |
| --- | --- | --- |
| Botones hermanos con alturas distintas | 9 (barra del calendario; tarjeta de notificación junto a su botón de cerrar) | 0 (la pareja de la notificación sigue midiendo distinto a propósito: es una tarjeta y su cierre; aparece solo con notificaciones pendientes) |
| Botones hermanos con radios distintos | 8 (los mismos) | 0 |
| Desbordes horizontales en móvil | 1 (barra del calendario) | 0 (las pestañas de Ajustes se desplazan a propósito y el auditor lo reconoce) |
| Objetivos de menos de 24 px | 144: 31 botones (`tool-btn` 22 px, `tag-chip` 20 px, «Marcar leído» 19 px, `icon-button`, «Dar las gracias») y 113 enlaces de acción en rejillas («Ver hilos», «Publicar», últimos títulos) | 0 |
| Botones sin nombre accesible | 0 | 0 |

La primera ejecución contaba también los enlaces de texto dentro de frases
(«paso_a_paso abrió el hilo…»); WCAG 2.5.8 los exime y el auditor los
distingue ahora por su estilo (sin fondo ni borde), no por su etiqueta.

## Hallazgos y cambios

| Id | Dónde | Problema | Cambio |
| --- | --- | --- | --- |
| U-01 | Portada (`.board-stats`) y categoría (`.thread-stats`) | Las cajas «Hilos / Mensajes» de cada foro medían según su contenido: «0» y «1 234» daban anchos distintos y la columna bailaba. | Rejilla de columnas iguales (`grid-auto-columns: 1fr`, mínimo 4,5 rem). |
| U-02 | Portada, bloque de bienvenida (`.notice-actions`) | «Crear hilo», «Qué hay de nuevo» y «Marcar leído» eran tres anchos; en móvil quedaban escalonados. | Rejilla: en escritorio columnas del ancho del más largo; ≤ 720 px, `auto-fit` de 10 rem; ≤ 480 px, una columna a todo el ancho. |
| U-03 | Global | `.btn-brand` tenía su propia paleta y radio, distintos de `.btn-primary`; dos verdes para la misma acción. | `.btn-brand` es un alias (`@extend .btn-primary`). |
| U-05 | Hilo, barra de acciones de cada mensaje | «Dar las gracias» (32 px, radio grande), «Quién reaccionó» (26 px) y el selector de reacciones (34 px, sin borde) convivían con los iconos de citar/responder de otra altura. | Todos a 30 px; los de texto con borde y radio `--radius-sm`, los de icono como `.post-action`. |
| U-06 | Eventos/calendario en móvil | La barra del calendario (mes anterior / siguiente / hoy / suscribirse) desbordaba 390 px. | `flex-wrap`, botones de icono 28 px que no encogen, «Suscribirse» a fila completa ≤ 640 px. |
| U-07 | Editor de texto (`.tool-btn`) | Botones de 22 px de alto en móvil. | Mínimo 28 × 28. |
| U-08 | Portada, «¿Necesitas ayuda urgente?» | Única tarjeta con cabecera propia (sin `.card-header`) y botón `promo-btn` que no existía en ningún otro sitio. | Cabecera estándar con icono `heart`, cuerpo `.card-body`, botón `btn btn-ghost btn-sm`; reglas `.promo-btn*` eliminadas. |
| U-09 | Formularios con casillas | Cada pantalla definía su `.check-label` (tres variantes, una con `!important`). | Regla global en `styles.scss` (inline-flex, casilla de 16 px que no encoge). |
| U-10 | Portada, administración, moderación | Nueve plurales (`hilo/hilos`, `evento/eventos`, `aviso/avisos`…) escapaban a la traducción: el ternario no pasaba por `t`. | `cond ? ('a' \| t) : ('b' \| t)`, el patrón que `i18n-check` reconoce; 6 claves nuevas en `en.json`. |
| U-11 | Marca | El icono de la PWA era un marcador de posición (cuadrados anidados) y el favicon un `data:` distinto de la hoja de la cabecera; no había icono `maskable` ni imagen OpenGraph real. | `assets/brand/mark.svg` (la misma ficha verde con hoja que `.brand-dot`), PNG 192/512 transparentes, 192/512 `maskable` con fondo `#1e7a54` y margen seguro del 20 %, `og-default.png` 1200 × 630; `manifest.webmanifest` con `purpose` separados y entrada SVG; favicon SVG + PNG; el pie muestra la ficha junto al nombre. `sw.js` pasa a la versión 2.119.0 para refrescar la cáscara. |
| U-12 | Portada, enlaces «Ver hilos / Publicar / Marcar leído» y últimos títulos; chips de etiqueta | 19–20 px de alto: por debajo del mínimo de 24 px (WCAG 2.5.8). | `min-height: 1.5rem` / `line-height: 1.5rem` y chip con `min-height: 24px`, sin cambiar el aspecto. |
| U-13 | Alta (`register.component.html`) | El componente guardaba el error del servidor en `error()` pero la plantilla **nunca lo pintaba**: un 409 («Ese nombre de usuario ya está en uso», «Ya existe una cuenta con ese correo»), un 429 o un código de invitación rechazado dejaban el botón otra vez activo y a la persona sin saber qué pasó. La prueba comprobaba la señal, no la pantalla. | `<p class="field-error" role="alert">` bajo las casillas, como en «Recuperar la contraseña»; la prueba consulta ahora el DOM (fallaba sin el cambio). La pantalla «Revisa tu correo» dice además cómo conseguir otro enlace: entrar con usuario y contraseña lo reenvía (ADR 0035). |
| U-14 | Consolas de moderación y administración (`moderation.component.ts`, `admin.component.ts`, `admin-records`, `managed-tags`, `word-filters`) | 51 manejadores de error descartaban la respuesta de la API y mostraban un «No se pudo…» genérico (uno leía `error.message`, un campo que el documento de problema no tiene). Una moderadora sin un permiso delegado, un intento de sancionar a alguien del equipo («Solo un administrador puede…») o un 409 por denuncia ya cerrada quedaban sin explicación, aunque la API la daba. | Todos pasan por `problemMessage(error, genérico)`: el `detail` o el primer error de campo de la API cuando existe, el texto genérico cuando no (y la espera del `Retry-After` en un 429). Prueba en `moderation.component.spec.ts`: una negativa 403 se lee con sus palabras. Las acciones irreversibles ya pedían confirmación (revisado: borrar, rechazar cuarentena, cerrar, levantar, resolver apelación, lote). |
| U-15 | Navegación global del equipo (`shared/staff-bar`) | El trabajo pendiente era un número sumado junto a «Moderación»; no decía de qué cola venía ni llevaba a ella. | Barra del equipo bajo la navegación (solo STAFF/ADMIN, oculta en pausa de bienestar): denuncias, cuarentena y apelaciones con contador y enlace a su pestaña; colas con trabajo teñidas; accesos a las consolas. Se alimenta del desglose nuevo de `pending-count` sin peticiones extra. |
| U-16 | Consolas (`moderation.component.html`, `admin.component.html`, `styles/_console.scss`) | Ocho pestañas horizontales al mismo nivel; el contador vivía en la pestaña y la jerarquía (colas frente a historial) no se veía. | `.console-layout`: columna lateral pegajosa con grupos y contador por sección; por debajo de 900 px vuelve a la tira desplazable. `MODERATION_TABS`/`ADMIN_TABS` llevan `group`; la URL no cambia. |
| U-17 | Hilo (`thread.component.html`, `thread-inline-mod.component.ts`) | Eliminar o marcar spam exigía abrir el menú de cada mensaje; no había selección múltiple. | Casilla por mensaje para el equipo, fila marcada, barra flotante con «Marcar spam» y «Eliminar» por lote (una confirmación; N llamadas auditadas; fallos contados, no abortan). Escape o «Quitar selección» vacían. |
| U-18 | Tablón (`category.component.html`, `category-inline-mod.component.ts`) | Ninguna acción de equipo en el listado: fijar, cerrar o retirar pedía entrar en cada hilo. | Casilla por hilo y barra con fijar, quitar fijado, cerrar, abrir y eliminar por lote; cada llamada conserva el otro indicador del hilo (cerrar no desfija). |
| U-19 | Moderación › Denuncias y Resumen (`moderation.component.html`, `team-activity.component.ts`) | La tarjeta de denuncia mostraba un distintivo solo para spam; normas y preocupación eran indistinguibles, y no decía si el objeto era un mensaje o un muro. El resumen no enseñaba la actividad reciente del equipo. | Chips de categoría (`REPORT_CATEGORIES`: Normas / Spam / Preocupación por la persona, esta en tono sereno) y de tipo (Mensaje / Muro); «Actividad reciente del equipo» con las ocho últimas entradas del registro y enlace al historial. |
| U-20 | Migas de pan y etiquetas de notificación (`features/*/…html`, `core/notification-kinds.ts`, `auth-store.ts`) | En inglés, nueve migas (`Miembros`, `Marcadores`, `Notificaciones`…) y los tipos de notificación («Respuesta», «Mención»…) salían en español: eran literales en atributos o en tablas TS que `i18n-map` no recorre. | `| t` en las migas, `tk()` + `| t` en los tipos, `i18n.t` en el botón del aviso de sesión y en «Todas las acciones»; «en||lugar» y «{points} en {count} avisos» en la consola; +23 claves. |

Descartado a conciencia: **U-04**, separar el campo de búsqueda de su botón
«Buscar» en la cabecera. Forman una cápsula a propósito (el botón remata el
campo) y romperla no gana simetría, la pierde.

## Cómo repetirlo

```sh
make api-run      # en una terminal
make web-start    # en otra
cd tools/ui-audit && npm install && npm run audit > audit.tsv
npm run shots -- ./out            # capturas de todas las pantallas
SERENITY_USER=admin npm run snapshots -- write   # referencias antes de tocar estilos
SERENITY_USER=admin npm run snapshots -- check   # después: píxel a píxel, *.diff.png por cambio
```

`snapshots` (o `make ui-snapshots-write` / `make ui-snapshots-check`) es la
regresión visual: 25 rutas con sesión × 1366 y 390 px a página completa, con
el reloj congelado, sin animaciones, cursor, barras de desplazamiento ni avisos
efímeros, y tolerando el tramado de los degradados (hasta 8 niveles por canal)
y el antialias de un glifo (hasta 4 píxeles sueltos por pantalla).
Una pantalla que cambia sale como `CAMBIÓ` con los píxeles distintos y su
`diff.png`; el comando termina con 1. Las referencias no se guardan en git
(dependen de los datos de la base local): se escriben antes del cambio y se
comprueban después, en la misma sesión y sin navegar entre medias con la
cuenta usada.

`tools/ui-audit/README.md` explica las variables (`SERENITY_CHROME` para usar
un Chrome local). El auditor no está en `make check`: necesita navegador y
las dos aplicaciones, y sus hallazgos piden criterio. Las imágenes de marca se
regeneran a partir de `mark.svg` con el mismo Chromium; si se toca el SVG hay
que regenerar los PNG (icono 512 a tamaño completo; `maskable` con la ficha
al 62 % centrada sobre `#1e7a54`; OG con la ficha a 200 px a la izquierda del
nombre).

## Segunda pasada — 2026-10-19 (v2.139.0)

Primero se arregló la regla: la lista de rutas del auditor venía de una versión
anterior de la SPA y **4 de sus 23 rutas eran 404** (`/registro`, `/buscar`,
`/recursos`, `/u/…`), así que un 17 % de las «23 rutas × 2 anchos» de la
primera pasada medía la página de error. Ahora recorre las **28 rutas reales**
(incluidas `/moderacion` y `/admin` con una cuenta del equipo, `SERENITY_USER=admin`)
y omite las de acceso cuando hay sesión. Con la regla buena aparecieron 15
hallazgos; después de la pasada, 0.

| Métrica (28 rutas × 2 anchos, cuenta de equipo) | Antes | Después |
| --- | --- | --- |
| Objetivos de menos de 24 px | 2 (`button.show-all` del perfil, 21 × 19) | 0 |
| Desbordes horizontales en móvil | 13 (frases de «Actividad reciente del equipo», con `nowrap`) | 0 |
| Alto de la portada con sesión a 390 px | 7 011 px | 6 470 px (−8 %) |
| Diálogos que atrapan el foco y lo devuelven al cerrar | 0 de 13 | 13 de 13 |

| Id | Dónde | Problema | Cambio |
| --- | --- | --- | --- |
| U-21 | Todos los modales (`shared/focus-on-show`) | Tab salía del diálogo hacia la página de detrás (WCAG 2.4.3, APG «modal dialog»); al cerrar, el foco caía en `body` y un lector de pantalla volvía a empezar desde arriba; en el móvil la página seguía desplazándose bajo el fondo oscurecido. | `FocusOnShowDirective`, en los hosts con `aria-modal="true"`: Tab y Shift+Tab ciclan dentro de la tarjeta, `body.has-modal` bloquea el desplazamiento mientras haya un modal (contador: una confirmación sobre un formulario no lo libera antes de tiempo), y al destruirse devuelve el foco a quien lo abrió si sigue en la página y nadie lo movió. Los hosts sin `aria-modal` (buscador, renombrar etiqueta, menú de mensaje) no cambian. Comprobado en vivo: 14 Tab dentro de «Denunciar» no salen; Escape devuelve el foco al botón. +4 pruebas. |
| U-22 | Móvil < 720 px (`app.component.html`, `styles.scss`) | Foros, novedades, buscador, avisos y mensajes vivían detrás del menú o de iconos de 17 px en la cabecera: cada destino diario costaba dos toques. | `.mobile-dock`: barra inferior fija con cinco destinos (Foros · Novedades · Buscar · Avisos · Mensajes; anónimos: Ayuda · Entrar), icono + rótulo, contadores de la campana y del buzón (callados en pausa de bienestar), `aria-current`, área segura. `--dock-h` desplaza hacia arriba lo que estaba pegado al borde (volver arriba, tarjeta de apoyo, aviso de lectura, barra de moderación por lote). No existe por encima de 720 px. |
| U-23 | Listados de hilos (`category`, `tag-threads`; API `ThreadListItemDto`) | Una fila decía título, autor y cifras; ni una palabra del hilo. Para saber de qué iba había que abrirlo. | `excerpt`: primeras palabras del mensaje inicial en texto plano (≤ 160, corte por palabra, sin «8.…»), con **una** consulta por listado (`findPreviewableOpeningsByThreadIds`, presupuestos +1 recalibrados). Nulo —y la fila no lo pinta— si el inicial está en cuarentena, borrado o es **contenido sensible**: la vista previa no salta el aviso. El bloque «Hilos similares» no lo pide. Dos líneas, 68 ch, tono apagado. `ThreadPreviewFlowTest` (4), `category.component.spec` (+1). |
| U-24 | Portada y tablón en móvil (`home`, `category`) | Las cajas «1 / HILO» «3 / MENSAJES» de 4,5 rem se apilaban bajo cada foro: una banda entera por fila, 16 filas, siete pantallas. | Por debajo del punto de corte los contadores son una línea de texto («1 hilo · 3 mensajes»); en escritorio no cambian. |
| U-25 | Centro de moderación en móvil (`moderation.component.scss`, `team-activity`) | Diez tarjetas del resumen de una en una (tres pantallas) y las frases de la actividad reciente cortadas con puntos suspensivos a la altura del nombre («EquipoSerenidad → Me…»). | Rejilla de dos columnas ≤ 600 px; la frase se parte en dos líneas (`line-clamp: 2`) en vez de cortarse. |
| U-26 | Perfil (`profile.component.scss`) | Los contadores pulsables «Seguidores» y «Trofeos» medían 21 × 19 px. | `min-width`/`min-height: 24px`, mismo aspecto. |
| U-27 | `tools/ui-audit` | Rutas obsoletas (4 eran 404), consolas nunca medidas, `/registro` capturada con sesión. | `PAGES` real (28), `PRIVATE` y `GUEST_ONLY` compartidas por `audit.mjs` y `shots.mjs`; `SERENITY_USER=admin` recorre las consolas. |

Descartado a conciencia: las dos acciones secundarias de la portada en una misma fila a
390 px («Qué hay de nuevo» se parte en dos líneas y la pareja deja de medir igual: lo
detectó el propio auditor); se queda la columna única.

## Tercera pasada — 2026-10-19 (v2.140.0 → v2.141.4)

Capturas a 390 px con desplazamiento (no solo la primera pantalla) de perfil,
hilo, novedades y búsqueda, y medición de las cajas con `getBoundingClientRect`.

| Métrica (390 px, sesión de miembro) | Antes | Después |
| --- | --- | --- |
| Alto de la página de miembro | 2 749 px | 2 478 px (−10 %) |
| Filas que ocupa el pie de un mensaje del muro | 3 («Hoy a las 21:11 · Me gusta», «Denunciar», «Comentar») | 1 |
| Viewport disponible al leer un hilo largo | 784 px (barra inferior siempre visible) | 844 px (la barra se retira al bajar y vuelve al subir) |
| ui-audit (28 rutas × 2 anchos, cuenta de equipo) | 0 | 0 |

| Id | Dónde | Problema | Cambio |
| --- | --- | --- | --- |
| U-28 | Perfil en móvil (`profile.component`) | Por debajo de 920 px la columna lateral baja al final y la portada se quedaba sin cara; a mitad de página aparecía una tarjeta de 200 px solo con el avatar de 168 px. | La portada muestra el avatar (64 px) junto al nombre y las chapas (rejilla de dos columnas) y la ficha grande se oculta; en escritorio nada cambia. |
| U-29 | Muro del perfil en móvil (`profile-wall.component`) | El pie de cada mensaje medía 260 px (la columna del avatar se lo comía) y «fecha · Me gusta · Denunciar · Comentar» se partía en tres filas. | ≤ 720 px el pie recupera el hueco del avatar (`margin-left: -56px`, 324 px) y la fecha sube a la cabecera junto al autor; el pie cabe en una fila. |
| U-30 | Barra inferior (`app.component`, `styles/_dock.scss`) | Siempre visible: 60 px menos de lectura en cada pantalla de un hilo largo. | Se retira al desplazarse hacia abajo (más de 160 px y un gesto de más de 12 px) y vuelve con el primer gesto hacia arriba o cerca del inicio; nunca se esconde con el foco del teclado dentro (`:focus-within`); sin transición con `prefers-reduced-motion`. +1 prueba. Comprobado en vivo (`/t/4`: 300 → oculta; 1150 tras 1200 → visible). |
| U-31 | Cabecera del tablón (`category.component`, `.page-head .head-actions`) | «Recursos» y «+ Nuevo hilo» eran hijos sueltos de un `space-between`: el primero flotaba a mitad de la cabecera. | Los dos botones viven en `.head-actions` (regla global de `.page-head`, antes repetida en «Conectados» y «Recursos»). |
| U-32 | Resultados de búsqueda (`search.component.scss`) | El extracto del mensaje iba en una sola línea con puntos suspensivos: en móvil la palabra buscada quedaba fuera del corte. | Dos líneas (`line-clamp: 2`), como en los listados. |
| U-33 | Portada en móvil (`home.component`) | Cada tablón apilaba cuatro bandas: título, descripción (dos líneas), «Ver hilos · Publicar · Marcar leído» y contadores; 16 tablones, 6 505 px con sesión. | `.board-links` es ahora una celda propia de la rejilla: por debajo de 860 px comparte fila con los contadores (contadores a la izquierda, enlaces a la derecha), «Ver hilos» no se pinta (el título ya enlaza), «Marcar leído» queda en su icono de check (`title` y `aria-label` conservan el texto, 24 px) y la descripción va en una línea. En escritorio la rejilla no cambia (los contadores y el último mensaje abarcan las dos filas). Portada con sesión: 6 505 → 5 934 px (−9 %). |
| U-34 | Hilo en móvil (`thread.component.scss`, `.postbit` ≤ 819 px) | La ficha del autor era una fila que envolvía: avatar, nombre y chapa arriba y «visto hace…» en una segunda fila; ~95 px por mensaje. | Rejilla: avatar a la izquierda y, a su derecha, nombre + chapa y debajo la presencia (dos líneas a la altura del avatar; el nombre largo se recorta con puntos suspensivos). 67 px por mensaje; hilo de 3 mensajes 2 979 → 2 928 px. |
| U-35 | Hilo en escritorio (`.postbit-stats`) | Los tres contadores del autor (Mensajes, Me gusta, Puntos) iban apilados: la ficha marcaba la altura mínima del mensaje y toda respuesta corta dejaba un hueco debajo. | Tres contadores en una fila (cifra sobre rótulo, 157 px). Ficha 263 → ~233 px; hilo de 3 mensajes 1 858 → 1 766 px a 1366. |
| U-36 | Novedades en móvil (`whats-new.component.scss` ≤ 600 px) | La puntuación («★ 0») ocupaba una columna propia a la derecha de cada fila: título y extracto perdían ~50 px de ancho y envolvían una línea más. | La puntuación baja a la esquina de la línea de metadatos (misma celda que el cuerpo, colocación explícita; la línea reserva el hueco). |
| U-37 | Chapas del equipo en móvil (`shared/rank-badge`, hilo y tablón) | Un mensaje del equipo lleva dos chapas (STAFF/ADMIN + título de la escalera); en la columna estrecha de la ficha móvil se apilaban y la ficha volvía a crecer 30 px. | Entrada `compact` en `RankBadgeComponent`: por debajo de 820 px el equipo muestra solo su chapa de equipo (el título se lee en el perfil); por encima no cambia nada. Activada en el hilo y en las filas del tablón. Ficha del equipo en móvil 97 → 67 px. +3 pruebas (`rank-badge.component.spec`, nuevo). |
| — | `styles.scss` | Superó las 1 000 líneas de `.guard` con la barra inferior. | La barra y el botón «volver arriba» (que se apoya en ella vía `--dock-h`) viven en `styles/_dock.scss` (cargado con `meta.load-css` para conservar la cascada). |
| U-38 | Pie de cada mensaje del hilo (`thread.component`, `.reaction-chip`, `.edit-note`) | Los contadores de reacción eran píldoras de 23 px junto a botones de 30 px («Dar las gracias», «Quién reaccionó», acciones): por debajo del objetivo mínimo de 24 px y la única pieza de la barra con otro alto y otro radio. «Puntuación: 0» se pintaba en cada mensaje sin reacciones. «Editado (1) · ver historial» era un botón de 18 px de alto. El auditor no lo veía porque recorría `/t/1`, un hilo sin reacciones ni ediciones. | Contadores a 30 px con el radio de la barra; la puntuación solo aparece cuando hay reacciones; el botón del historial mide 24 px (margen negativo: la línea de metadatos no se mueve, mensaje 265 → 265 px). El auditor recorre `/t/4` (reacciones, edición, solución): con él detectaba el botón de 18 px; tras el cambio, 0 hallazgos en 28 × 2. |
| U-39 | Estados `:hover`/`:focus` de los botones del hilo (`styles.scss`, `thread.component.scss`, `reactors-dialog.component.scss`, `.a11y-audit.json`) | Medidos en Chromium (color, fondo compuesto y borde de cada botón en reposo, hover y foco, en claro y oscuro): los **contadores de reacción** usaban seis hexadecimales fijos y en claro solo uno llegaba a AA (azul 3.50:1, amarillo 2.35:1, turquesa 3.0:1, gris 3.44:1, naranja 3.4:1); el **hover del acento sobre su propio tinte** (`--accent` sobre `--accent-soft`) bajaba a 4.17:1 sobre el lienzo en claro (botones fantasma de la cabecera del hilo) y «Solución» en hover a 3.87:1 en oscuro. La política de contraste aproximaba los tintes por el panel desnudo, que para un color sobre su mismo tono no es cota conservadora. El foco (anillo de 2 px) estaba bien: 4.9–7.5:1. | Tokens `--reaction-*` por tema (AA sobre panel, panel elevado y lienzo) en lugar de hexadecimales; `--accent` claro `#1e7a54 → #1c724e`, `--brand` claro `#2e7d32 → #2a722e` y oscuro `#3f9d6d → #46ad78`, calma `#657a6c → #55675b`; la política admite `under` (superficie bajo un tinte) y suma 10 pares (acento y éxito sobre tinte sobre panel y lienzo; seis reacciones). Remedición: todo texto ≥ 4.61:1 en reposo, hover y foco, en ambos temas; `make a11y-check` 96 pares en 4 temas. +3 pruebas en `tools/a11y-audit`. |
| U-40 | Contraste por estado en las 28 rutas (`tools/ui-audit/states.mjs`, `styles.scss`, `pagination.component.ts`, seis hojas de componente, `.a11y-audit.json`) | El guion suelto de U-39 pasa a herramienta (`make ui-states`): 670 controles × reposo/hover/foco × 2 temas, con el fondo real compuesto (tintes, degradados y `color-mix`). Primera pasada: 131 hallazgos. **Bordes de campo** (110): todos los `input`, `textarea` y `select` dibujaban su límite con `--line-strong` (1.67:1 claro, 1.60:1 oscuro) o incluso `--line` (1.16–1.31:1) sobre un fondo igual al del panel, por debajo del 3:1 de 1.4.11; el buscador de la cabecera, el selector de rol de administración, el filtro de prefijo del tablón y el buscador de miembros lo repetían con sus propias reglas. **Texto** (21): la pestaña activa de filtros (búsqueda, notificaciones, orden de miembros, diálogo de aviso, moderación del perfil) usaba `--accent-bright` —el verde de CTA— como texto sobre su tinte (4.37:1 sobre panel, 3.95:1 sobre cabecera de tarjeta); la página actual de la paginación tenía `#fff` fijo sobre el acento también en oscuro (2.72:1); los botones fantasma del calendario en hover sobre barra elevada en oscuro 4.26:1; la tira de moderación en hover (mostaza sobre su tinte) 4.40:1. El foco no falló en ningún control. | Token `--field-border` (`#8f8775` claro, `#6b7a71` oscuro; ≥ 3:1 sobre lienzo y panel elevado) en la regla global y en los siete sitios que la sobrescribían; pestañas activas con `--accent`; paginación con `--on-accent`; `--accent` oscuro `#4fae83 → #5ab48b`; `--warn` `#886d03 → #7c6303` claro y `#bb9f05 → #bda105` oscuro. La política suma 5 pares (borde de campo sobre lienzo y panel elevado; acento sobre tinte sobre panel elevado; mostaza sobre tinte; acento vivo como texto sobre panel elevado): 116 pares en 4 temas, el más ajustado 3.15:1. Segunda pasada: **0 hallazgos en 670 controles**. Dos defectos del propio guion corregidos por el camino: un degradado no tiene `backgroundColor` (medía el CTA primario a 1.02:1) y `color-mix()` devuelve `color(srgb …)` en 0..1 (medía los botones de ánimo a 3.19:1). |
| U-41 | `states.mjs` a 390 px, capas de un clic y todo el texto estático (`tools/ui-audit/states.mjs`, `_badges.scss`, `rank-badge`, `prefix-badge`, `thread.component.ts`, ocho hojas) | La herramienta pasa a medir también a 390 px, abre once capas que solo existen tras un clic (campana, cuenta, menú móvil, ficha de reacciones, selector, menú «…», denuncia, aviso, prefijo/etiquetas, herramientas de moderación) y añade una pasada de **texto estático** (todo nodo de texto visible que no sea un control). 1 414 controles + texto en 2 anchos × 2 temas. Hallazgos: **el selector de reacciones no se abría con ningún clic** —el `document:click` que cierra menús solo exceptuaba `.menu-anchor`, así que el mismo clic que lo abría lo cerraba en el mismo tick; la prueba existente fijaba la señal a mano y nunca lo vio—; las **placas de rango** (`rank-badge`) eran seis hexadecimales de tema oscuro: «Nuevo miembro» 1.83:1 en claro, la placa STAFF 2.97:1 en los dos temas; el prefijo «Guía» en oscuro 2.15:1 (blanco sobre `--accent-bright`), y «Éxito» y «Aviso» con blanco a 3.1 y 2.9:1; «Suspender cuenta…» del menú de moderación `#ef9a9a` fijo (1.94:1 en claro); «Miembro del equipo» de la tarjeta de autoridad 1.77:1 y «Ahora mismo» 1.98:1 en claro (hexadecimales de oscuro); el nombre de administrador `#b75d09` 4.06 claro / 2.88 oscuro; la pestaña de navegación activa 4.43:1 en claro; la pestaña activa del diálogo de reacciones 4.37:1; los puntos del peldaño actual de trofeos 4.30:1 en oscuro; el chip «mensaje» de notificaciones y «silenciado» de administración en azul fijo (3.5 y 2.9:1 en claro). | `onDocumentClick` exceptúa también `.picker-anchor` (+1 prueba con clic real que estaba en rojo antes del arreglo). Partial `_badges.scss` con tokens por tema `--rank-*`, `--rank-team-*`, `--role-admin` (y `.dark-plate` para la portada del perfil, oscura en los dos temas); `--info`/`--info-soft`; prefijos con texto `--on-accent` o blanco sobre tonos ≥ 4.5:1; el resto a tokens existentes. Política: +28 pares (196 en 4 temas); un token sin resolver en un tema pasa de aviso a **fallo** (un selector a dos líneas dejó 17 tokens del oscuro sin leer y la comprobación seguía en verde). Remedición: **0 hallazgos en 1 414 controles, 21 capas, 2 anchos, 2 temas**, también en los perfiles del equipo (`SERENITY_STATES_PAGES`). |
| U-42 | Vista de miembro y pie del mensaje en móvil (`states.mjs`, `styles.scss`, `thread.component.{html,scss}`) | `states.mjs` con la cuenta de un miembro sin permisos (`SERENITY_USER=nube_tinta`): tres hallazgos que la vista de administración no tenía. El **contador de la reacción propia** (`.reaction-chip.mine`) escribía el azul de «Me gusta» sobre el tinte del acento (4.17:1 en oscuro: el color por tipo pisaba al de «mía»); «Quitar» de marcadores en hover 4.18:1 en oscuro porque el tinte translúcido del botón fantasma se **apilaba** sobre la fila ya tintada; y «con quién» en una conversación sin leer 4.30:1 (`--text-faint` sobre fila tintada). Además, el **pie del mensaje a 390 px** seguía en tres filas: «Quién reaccionó» caía solo a la segunda y las acciones a la tercera. Y como miembro, «Denunciar» no está en el menú del primer mensaje que lo tiene para el equipo (el propio no se denuncia): la capa dependía de quién mira. | `.mine` después de los colores por tipo y con `--accent`; `--accent-soft-opaque` (el tinte ya compuesto sobre el panel, por tema y en calma) para el hover de los botones fantasma: no se apila con nada; `--text-faint` `#646e69 → #5d6762` claro y `#8a968f → #a0aaa4` oscuro (AA sobre filas tintadas, incluido el tinte gris de calma); +2 pares. Pie en móvil en **dos filas**: contadores, gracias, selector y «quién reaccionó» (solo icono, con `aria-label` y título) arriba; puntuación a la izquierda y acciones a la derecha abajo (`display: contents` + salto con pseudoelemento, acciones a la derecha haya o no puntuación). `states.mjs`: paso «`*selector`» que prueba cada coincidencia hasta que aparece el siguiente paso (la denuncia se abre en el primer mensaje que la permita, sea quien sea quien mira). Remedición: 0 hallazgos como miembro (1 337 controles) y como administración (1 414); `audit.mjs` 0 hallazgos. |
| — | `tools/ui-audit/snapshots.mjs` | La prueba «capturas idénticas antes y después» de la partición del perfil se hizo con un guion suelto en `/tmp`; no quedaba en el repositorio ni cubría más que cuatro pantallas. | Herramienta de regresión visual (`write`/`check`, 50 capturas, diff en PNG, código de salida). Calibración: dos ejecuciones seguidas daban 48/50 idénticas; las dos restantes eran el tramado de un degradado (un nivel por canal, en franjas diagonales) y el estado de lectura de la portada tras visitar tablones durante la pasada, no la interfaz. De ahí el umbral por canal (8), la tolerancia de 4 píxeles sueltos (una tercera pasada dio 1 px en 50 pantallas: el antialias de un nombre de usuario) y la pasada de calentamiento de `write`. Con eso, `write` + `check` + `check`: 50/50 y 50/50 (±1 px). La sesión de las herramientas se guarda en el directorio temporal y se reutiliza (el limitador de la API admite 8 inicios por cuarto de hora). |

## Lo que queda

- Página de miembro: la hoja se ha partido en `profile.component.scss` (724
  líneas, maquetación) y `profile-moderation.scss` (282, herramientas del
  equipo) con capturas a página completa **byte a byte idénticas** antes y
  después (1366 y 390, dos perfiles); los dos bloques duplicados (`.side-stats`,
  `.side-empty`) quedaron fundidos. El rediseño de escritorio, si llega, parte
  de ahí.
- Regresión visual: `snapshots.mjs` compara en local; las referencias no van
  en git porque dependen de los datos de la base. Si Actions vuelve a correr,
  el paso natural es sembrar la demo en CI y guardar las capturas como
  artefacto de cada ejecución.
- Contraste: reposo, hover y foco de las 28 rutas, a 1366 y 390 px, con once
  capas de un clic y todo el texto estático, dan 0 hallazgos con la cuenta de
  administración y con la de un miembro (U-40–U-42). Fuera
  del guion quedan los diálogos de confirmación (borrar, suspender: no se abren
  sin arriesgar una acción) y los estados que dependen de datos que la demo no
  tiene (muro con publicaciones ajenas, historial de ediciones).
- Barra inferior: se retira al bajar (U-30); medir en uso real si los umbrales
  (160 px / 12 px) molestan en pantallas muy cortas.
- Portada móvil: 5 900 px con sesión tras U-33; el siguiente ahorro sería plegar
  por defecto los grupos de foros que la persona nunca visita.
- Portada: plegar por defecto los grupos no visitados se ha **descartado a
  conciencia**: en un foro de salud mental con cinco grupos la primera visita
  debe ver todo; el plegado manual por grupo ya se recuerda.
