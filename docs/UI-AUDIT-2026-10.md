# Auditoría de interfaz — 2026-10-14 (v2.119.0)

Primera pasada de la interfaz **medida**, no solo mirada: capturas de las 23
rutas de la SPA en escritorio (1366 px) y móvil (390 px), anónimas y con
sesión, y un auditor en Chromium sin cabeza (`tools/ui-audit`) que lista lo
que un ojo tarda en ver: botones hermanos con alturas o radios distintos,
objetivos interactivos por debajo de 24 px, desbordes horizontales y botones
sin nombre accesible. Las cifras de «antes» salen de la primera ejecución; las
de «después», de la misma ejecución tras los cambios.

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
```

`tools/ui-audit/README.md` explica las variables (`SERENITY_CHROME` para usar
un Chrome local). El auditor no está en `make check`: necesita navegador y
las dos aplicaciones, y sus hallazgos piden criterio. Las imágenes de marca se
regeneran a partir de `mark.svg` con el mismo Chromium; si se toca el SVG hay
que regenerar los PNG (icono 512 a tamaño completo; `maskable` con la ficha
al 62 % centrada sobre `#1e7a54`; OG con la ficha a 200 px a la izquierda del
nombre).

## Lo que queda

- Página de miembro (`profile.component.scss`, 1 223 líneas): sigue
  heredada del tema XenForo; es el próximo candidato a esta misma pasada.
- Capturas de referencia por pantalla guardadas en el repositorio para
  comparar visualmente entre versiones (hoy se generan en local y se miran).
- Contraste: `make a11y-check` cubre los tokens; falta medir los estados
  `:hover`/`:focus` de los botones nuevos de 30 px.
