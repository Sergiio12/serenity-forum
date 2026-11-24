# Guía visual — «Refugio editorial»

Versión 2.120.0 (§7 añadido en 2.139.0) · ADR 0032 · complementa `docs/UI-AUDIT-2026-10.md` (medidas) y
`.a11y-audit.json` (contraste).

Serenity es un foro de salud mental: un lugar cuidado para conversar, no una aplicación
clínica. La dirección **refugio editorial** conserva la identidad botánica del jardín y la
lleva a una interfaz más clara: superficies cálidas y planas, tipografía de lectura, acento
verde contenido y espacio para las personas. La navegación lateral en escritorio se convierte
en menú y barra inferior en móvil; los textos, la ayuda y las acciones siguen siendo reales.
La portada y el acceso comparten una fotografía decorativa sin texto, no una promesa de salud.

## 1. Tipografía

| Uso | Familia | Fichero | Ajustes |
|---|---|---|---|
| Interfaz (texto, botones, formularios) | **Instrument Sans** (variable `wght` 400–700) | `assets/fonts/instrument-sans*.woff2` | `--font-text` |
| Titulares `h1`/`h2`, marca, cifras grandes, énfasis | **Fraunces** (variable `opsz` 9–144, `wght` 300–900; `SOFT` fijado a 50, itálica con `WONK` 1) | `assets/fonts/fraunces*.woff2` | `--font-display` |

- Ambas bajo **SIL Open Font License 1.1** (`assets/fonts/OFL-*.txt`), autohospedadas
  (CSP `font-src 'self'`), subconjunto latino y `font-display: swap`. Las dos romanas se
  precargan desde `index.html` y las cuatro las cachea el service worker.
- Fraunces se usa **con eje óptico**: `"opsz" 144` en la marca del portal, 72 en el pie,
  el valor automático en el resto. A tamaños pequeños vuelve a la sans: ninguna etiqueta,
  ayuda ni mensaje de error va en serif.
- Cifras editoriales grandes (`.display-number`, posición en tendencias) van en Fraunces
  con `tabular-nums`. Los contadores de tableros e hilos usan la sans para leerse como datos.
- Énfasis editorial: `.display-em` (Fraunces itálica, color acento). Solo una palabra por
  pantalla, como en la portada («…escuchar y *mejorar*.»).
- Medida de lectura: el cuerpo de un mensaje tiene `max-width: 72ch`, 1.02 rem, interlineado
  1.7. Las descripciones de los vacíos, 42 ch centradas.
- **Ningún `font-size` en píxeles** (U-47). El cuerpo es `0.9375rem` (15 px con la raíz por
  defecto) y los tamaños de componente van en `rem` (11 px → `0.6875rem`, 12 px → `0.75rem`,
  13 px → `0.8125rem`) o en `em` cuando deben seguir al padre. Así la letra crece con el tamaño
  que la persona elige en los ajustes del navegador, no solo con el zoom; la pasada de reflujo
  de `states.mjs` (raíz a 20 px) lo comprueba. `letter-spacing`, bordes y radios sí pueden ir en px.

## 2. Forma y superficie

La hoja se conserva en la marca, avatares, ánimo y algunos indicadores; las superficies
principales usan radios sencillos y una línea fina, sin acumular sombra y borde.

| Token | Valor | Dónde |
|---|---|---|
| `--radius-leaf` | `52% 14% 52% 14%` | marca y detalles de identidad |
| `--radius-leaf-soft` | `1.4rem 0.5rem 1.4rem 0.5rem` | avisos y componentes heredados señalados |
| `--radius-btn` | `8px` | botones de acción |
| `--radius`, `--radius-sm`, `--radius-lg` | `14px`, `8px`, `18px` | tarjetas, campos, menús |

Los chips y puntos de presencia siguen siendo redondos cuando representan una etiqueta o luz.

## 3. Color

Los acentos verdes (`--accent #1c724e`, `--brand #2a722e`; en oscuro `#5ab48b` / `#46ad78`)
son la marca. Desde 2.141.1 se eligen para cumplir AA **también en hover**: un acento sobre
su propio tinte (`--accent-soft`, mismo tono) pierde contraste frente al panel desnudo
(4.17:1 con el verde anterior sobre el lienzo), así que la política mide los pares
«acento sobre tinte sobre superficie» con `under` y los tokens se fijaron por ellos. Lo que
cambia entre temas es el **papel**:

- Tema claro: superficies cálidas y planas (`--bg #f3f1ea`, `--panel #fffdf8`, `--line #e4dfd3`).
- Tema oscuro: verde-gris profundo y plano (`--bg #131815`) en lugar de gris neutro.
- `--warm` y `--warm-soft` se reservan a los detalles y tonos de aviso; como texto solo sobre `--panel`/`--bg` (par verificado en
  `.a11y-audit.json`, ≥ 4.5:1 en los cuatro temas).
- **Modo calma** (`html.calm-mode`) desatura los acentos a `#55675b`/`#a7b8ad` y apaga
  todo movimiento; la identidad se sostiene en forma y tipografía, no en color.
- **Reacciones**: un color por tipo (`--reaction-like … --reaction-angry`, estilo XenForo),
  con valor propio en cada tema porque los seis originales eran hexadecimales fijos y en
  claro solo uno llegaba a 4.5:1 (el amarillo de «Me divierte» se quedaba en 2.35:1). Los
  nuevos cumplen como texto sobre panel, panel elevado y lienzo.
- **Campos de formulario**: el borde es `--field-border` (`#8f8775` claro, `#6b7a71`
  oscuro), no `--line-strong`: como el fondo del campo es el del panel, el borde es el único
  límite visible y 1.4.11 le pide 3:1 (la línea decorativa se queda en 1.6:1). Al pasar el
  puntero sube a `--text-faint` y con el foco al anillo `--ring` sobre `--accent-bright`.
- **Pestañas y filtros activos** escriben con `--accent` sobre `--accent-soft`;
  `--accent-bright` es el verde de CTA (fondo con texto blanco) y de los anillos de foco, y
  como texto solo vale sobre panel o panel elevado (4.5:1 en claro por poco), nunca sobre
  un tinte. `tools/ui-audit/states.mjs` mide esto en la SPA real (`make ui-states`).
- **Tintes que no se apilan**: el hover de los botones fantasma usa `--accent-soft-opaque`,
  el tinte del acento ya compuesto sobre el panel (por tema y en calma). Un tinte translúcido
  dentro de una fila que ya está tintada (marcadores, «mi puesto») se sumaba y el acento caía
  a 4.18:1 en oscuro; con el valor opaco el resultado no depende de lo que haya debajo.
- **Placas e insignias** (`_badges.scss`): las placas de rango, la del equipo y el nombre de
  administrador tienen tokens por tema (`--rank-*`, `--rank-team-*`, `--role-admin`); hasta
  2.141.3 eran hexadecimales de tema oscuro y en claro desaparecían (1.83:1). La portada del
  perfil es oscura en los dos temas y lleva `.dark-plate`, que activa la paleta oscura de las
  placas dentro de ella. Los prefijos de hilo con tono fijo escriben en blanco sobre fondos
  ≥ 4.5:1; el prefijo por defecto y «Guía» usan `--on-accent`. `--info`/`--info-soft` es el
  azul informativo (mensaje privado, silenciado), el único azul semántico fuera de las reacciones.
  Desde 2.158.0 cada peldaño de la escalera (`core/member-titles.ts`, espejo de `MemberTitle.java`)
  tiene glifo propio —hoja, mensaje, personas, medalla, estrella, corona— y la placa es
  plana y estática, con tooltip que explica el umbral y lo que falta. La tarjeta de miembro, el bloque «Rango» del perfil y las filas de la lista de
  miembros tiñen su fondo o su filete con el mismo tono: la terna RGB sale de
  `styles/_rank-tints.scss` (mixin `tint-classes`, clases `tint-rank--*`, `tint-team`,
  `tint-admin`), para que rango y color se asocien en todos los sitios sin repetir la paleta.
  El directorio de miembros ofrece además una fila de **chips de rango** (`.rank-chip`, uno por
  peldaño más «Equipo», con el icono de su placa y el mismo tinte) que acotan la lista vía
  `?rango=`; el activo rellena el fondo con su color y repulsarlo quita el filtro. La escalera de
  `/trofeos` usa los mismos chips como enlaces a ese directorio acotado, y la tarjeta de miembro
  enlaza «Ver quién tiene este rango» junto a su barra de progreso.

## 4. Ilustración

Componente `app-illustration` (`shared/illustration/`), SVG en línea con `aria-hidden`,
trazo 1.6 en `currentColor` (toma `--accent`), tamaño por CSS desde el contenedor.

| Nombre | Qué es | Dónde |
|---|---|---|
| `sprig` | rama con hojas (160×200) | recurso disponible, sin uso en portada ni acceso |
| `seedling` | brote con dos hojas y un arco de tierra (160×180) | vacíos «aún no hay nada» (marcadores, vigilados, mensajes, miembros, etiquetas, notificaciones) |
| `calm` | círculo con hoja (160×160) | «Todo leído»; aviso de crisis de Ayuda |

Reglas: una ilustración por bloque; nunca sustituye al texto; los vacíos de error
(`warn`) y de permisos mantienen su icono. No se añaden ilustraciones con rostro ni con
metáforas médicas.

La portada y el acceso usan `assets/brand/serenity-editorial.webp`: imagen editorial
generada con IA y optimizada (140 KB), decorativa y sin texto; el texto de bienvenida
permanece en HTML. El service worker la guarda tras la primera visita como cualquier imagen.
En móvil, el acceso prescinde de ella para priorizar el formulario.

## 4b. Marca fuera de la página

`assets/brand/mark.svg` conserva la versión de la ficha para iconos: la silueta de hoja
(`--radius-leaf`), el degradado verde con brillo y la hoja blanca. En la interfaz la ficha
se simplifica a un verde plano. De
ella salen el favicon (SVG + PNG 192), los iconos de la PWA (`icons/icon-192|512.png`
transparentes; `-maskable` con fondo `#1e7a54` y la ficha al 60 %, margen seguro del
20 %) y la imagen social `og-default.png` (1200 × 630: fondo `#131815`, «Serenity» en
Fraunces `opsz 144`, descripción en Instrument Sans, una hoja grande al 16 % como marca de
agua). No se retocan a mano: `cd tools/ui-audit && npm run brand` los regenera con el
Chromium del ui-audit y las fuentes del repositorio. Si cambia la ficha, cambia
`VERSION` en `sw.js` para que la cáscara instalada refresque los iconos.

## 5. Movimiento

- Entre rutas: fundido de 180 ms (View Transitions API vía `withViewTransitions`, sin
  transición inicial). Al entrar, salir o cambiar de mensajes privados se omite el fundido:
  la instantánea de una conversación no debe superponerse a la siguiente. Donde el navegador
  no soporta la API se navega sin transición.
- La imagen de portada es estática; no hay movimiento decorativo mientras se lee.
- Todo movimiento muere con `prefers-reduced-motion` **y** con el modo calma, incluidos los
  pseudoelementos `::view-transition-*` (reglas explícitas en `styles.scss`; el comodín
  `*` no los alcanza).
- Nada parpadea, nada rebota, nada se mueve mientras se lee.
- Las entradas (`fade-up`, `page-in`) usan `animation-fill-mode: backwards`, nunca `both`,
  en cualquier elemento que contenga capas absolutas (tarjetas de mensaje, menús): con
  `both` el `transform` final se queda aplicado, crea un contexto de apilamiento y el menú
  «…» de un mensaje se pintaba debajo del mensaje siguiente (U-43).

## 6. Cómo añadir una pantalla sin romper la identidad

1. Un `h1` en Fraunces, el resto en sans; cifras grandes con `.display-number`.
2. Superficies principales con `--radius` y líneas discretas; reservar la hoja para la marca
   y los detalles que realmente identifiquen la comunidad.
3. Vacío con `app-illustration name="seedling"` + `h3` + `p` + una acción.
4. Comprobar los cuatro temas (`make a11y-check`), medidas (`make ui-audit`) y que el modo
   calma deja la pantalla quieta.

## 7. Móvil y diálogos (v2.139.0)

- Por debajo de 720 px existe la **barra inferior** (`.mobile-dock`, `styles/_dock.scss`): cinco destinos con
  icono y rótulo, nunca más. Todo lo fijo al borde inferior suma `--dock-h` a su `bottom`
  para no quedar debajo.
- En móvil los contadores de los listados son una **línea de texto** («1 hilo · 3
  mensajes»); en escritorio siguen siendo datos planos, no cajas anidadas.
- Un **modal** es un host con `aria-modal="true"` y `appFocusOnShow`: con eso recibe foco al
  abrirse, atrapa Tab, bloquea el desplazamiento de la página y devuelve el foco al cerrarse.
  Escape lo cierra (cada diálogo lo cablea). No hace falta nada más para un diálogo nuevo.
- Una **capa no modal** (menú, campana, cuenta, selector) devuelve el foco a su botón al
  cerrarse con Escape o al elegir una opción: `restoreFocus('.boton', capa)`
  (`shared/focus-on-show/restore-focus.ts`) lo hace solo si el foco estaba dentro o se perdió.
  Si una opción del menú abre un diálogo, cerrar el menú **antes** de abrirlo: el diálogo
  registra entonces el botón del menú como origen y vuelve ahí.
- En móvil la hamburguesa (`navOpen`) y el avatar (`menuOpen`) son capas distintas y
  excluyentes; nunca dos capas de la cabecera a la vez.
- **Reflujo**: a 320 px nada desplaza la página en horizontal (1.4.10). Un `<input>` en un
  flex lleva siempre `min-width: 0` (si no, no encoge por debajo de su `size`) y la fila
  admite `flex-wrap`. Las tiras que de verdad son más anchas que la pantalla (barra del
  equipo, pestañas, laterales de consola, tablas) se desplazan ellas, con `overflow-x: auto`.
- **Enlace de salto**: fuera de pantalla sin foco mediante una traslación de su propia altura, no
  una distancia fija; así no asoma sobre la interfaz al ampliar la letra. Sigue siendo la primera
  parada de Tab y se muestra entero al enfocarlo. `make ui-guest-reflow` lo comprueba en ES/EN.
- **Puntos de corte en `em`** (U-48): toda consulta de medios de anchura va en `em`
  (`45em` = 720 px con la letra por defecto, `53.75em` = 860 px, `61.25em` = 980 px). Los
  `em` de una consulta de medios se miden sobre la letra por defecto del navegador, no sobre
  `html`, así que quien la sube en los ajustes (a 24 px, por ejemplo) ve la disposición de una
  pantalla un 50 % más estrecha, que es la que le cabe; con la letra por defecto el corte cae
  en el mismo píxel que antes. `states.mjs` lo comprueba a 768 px con letra a 24 px.
- **Capas flotantes pequeñas** (selector de reacciones y similares): centradas en su botón por
  CSS y con `appKeepOnScreen`, que al abrirse mide si asoman por un borde y publica la corrección
  en `--keep-on-screen-shift` (la hoja la suma a su `transform`). Cuando caben no cambia nada (U-50).
- **Foco nunca oculto** (2.4.11): `html { scroll-padding-top: cabecera + 0.5rem; scroll-padding-bottom:
  barra + 0.5rem }` reserva las franjas fijas en todo desplazamiento programado (Tab, foco de un
  campo, anclas, `scrollIntoView`), así que un control enfocado no queda bajo la cabecera ni bajo la
  barra inferior (U-52). Nada más necesita `scroll-margin` propio. Las dos alturas ya no son solo el
  token de `:root`: `FeedbackPositionDirective` mide la cabecera y la barra reales y publica
  `--nav-height` y `--dock-h` en la raíz. Con la letra al 200 % la cabecera de visita envuelve
  «Entrar» y «Registro» en dos filas, y la barra inferior pasa a tres columnas y dos filas para no
  partir los rótulos letra a letra; sin esa medición, el desplazamiento del foco y los menús seguían
  reservando la altura antigua. Solo reserva la cabecera cuando es `sticky`/`fixed` y la barra cuando
  está fija: si vuelven al flujo (ventanas muy bajas), no tapan nada y no se reservan (U-86).
- **Objetivos táctiles en la cabecera**: con `pointer: coarse` los botones de icono y las acciones
  públicas miden 44 × 44 px; si aun así no caben en una fila, el bloque de acciones envuelve sin
  cambiar la escala de la página. `make ui-guest-reflow` lo comprueba a 320 × 240 con letra de 28 y
  32 px, incluido abrir la búsqueda con el dedo y recorrerla con `Tab` (U-86).
- **Campos con nombre y pista anunciada** (1.3.1, 4.1.2): todo campo lleva `<label for>`, o
  `aria-label` cuando no hay etiqueta visible (`<app-post-editor [label]>` para respuestas, muro y
  firma); el placeholder nunca es el nombre. La pista (`.field-hint`) y el error de un campo llevan
  `id` y el campo los apunta con `aria-describedby`; cuando el valor es inválido, `aria-invalid="true"`
  (U-54; `audit.mjs` lo vigila con `a11y-name` y `a11y-describe`, y `make a11y-check` corre
  `serenity_a11y_audit fields` sobre las plantillas, capas cerradas incluidas: U-55). Lo mismo vale
  para los botones sin texto (icono, pomo de un interruptor) y para todo `role="dialog"`: nombre por
  `aria-label` o `aria-labelledby` hacia el texto que ya se ve (U-56). Toda **tabla** lleva nombre
  (`aria-label` con el rótulo de su pestaña o sección, o `caption`): el lector las lista por él (U-71).
- **Enlaces repetidos** (2.4.4): cuando el mismo texto de enlace apunta a destinos distintos en una
  lista («Ver hilos», «Publicar» por cada foro), `aria-label` empieza por el texto visible y añade
  el destino («Ver hilos de Ansiedad»). No hace falta si la frase que lo contiene ya da el contexto
  («nube_tinta respondió en {hilo}» en Novedades) (U-71).
- **Carga fallida ≠ no encontrado**: un 404/410 muestra el estado «no encontrado» de la página (con
  su título); cualquier otro fallo de una carga esencial (red, 5xx) muestra `app-load-error` en el
  sitio de lo que no llegó —título traducido («No pudimos cargar el hilo»), pista y «Reintentar» que
  repite la misma petición sin recargar— además del aviso. Nunca una pantalla vacía ni un aviso solo
  (U-72). `make ui-outages` lo comprueba ruta a ruta. Un **formulario que edita valores existentes**
  (configuración del foro) no se muestra hasta tenerlos: guardarlo a ciegas los borraría (U-73).
  Cuando el reintento funciona, el bloque se va con el botón enfocado: `app-load-error` **entrega el
  foco al título de lo que llegó** (o a su primer control), esperando a que se pinte y sin tocar nada
  si alguien movió el foco entre tanto; nunca `<body>` (U-77).
- **Las pestañas de consola son hijos**: cada panel con estado propio (filtros, carga, fallo) vive
  en su componente (`app-moderation-log`, `app-admin-security`, `app-admin-records`…) que carga al
  mostrarse; el padre solo guarda la pestaña activa y lo que comparte con otras pestañas (el modo
  de acceso pertenece a la configuración del foro, no a la seguridad). Un formulario que guarda
  valores existentes no se pinta hasta tenerlos, **en todas las pestañas que lo editen** (S-47,
  S-49): sin configuración cargada, `app-load-error` con «Reintentar» y el guardado se rehúsa.
- **Ocupado, no deshabilitado**: el botón que envía lleva `[appBusy]="sending()"` (giro, `aria-busy`,
  clic tragado) y nunca `[disabled]` por el envío: un botón deshabilitado suelta el foco al `<body>` y,
  si la petición falla, quien usa teclado o lector pierde el sitio. `[disabled]` queda para la
  validación («nada que enviar»). Los botones secundarios que comparten la bandera (Cancelar, Cerrar)
  sí se deshabilitan: dos giros a la vez confunden. Los atajos (Ctrl+Enter) comprueban `sending()`
  antes de repetir (U-74). Cuando dos acciones comparten la bandera, gira solo la pulsada y la otra
  espera deshabilitada (`bulkBusy() === 'RESOLVE'`, `restoringId() === revision.id`). Un diálogo
  que delega el envío en su padre recibe `[busy]` del padre: sin ese enlace, el botón no espera y
  un doble Enter duplica la petición (U-75). El giro usa la tinta del botón (`--busy-ink`); los
  botones sin sitio para el giro (`row-action`, `icon-button`, `btn-link`) se atenúan.
- **Un filtro sin coincidencias no esconde los filtros**: el estado vacío dice que son los filtros
  («Ninguna acción coincide con los filtros.») y «Quitar filtros» sigue a mano (U-74). En un `<select>`
  el valor se fija con `[selected]` en cada `<option>`, no con `[value]` en el `select` (U-74).
- **Precarga medida, no por defecto**: solo las rutas del camino de lectura (`data.preload`: portada,
  foro, hilo, perfil) se descargan en un rato libre del navegador, y nunca con ahorro de datos, 2G o
  `prefers-reduced-data`; lo que solo ve una parte de la gente (puerta de sanción) va en `@defer`.
  Antes de partir un trozo, medir en producción con gzip: en desarrollo los tamaños engañan (U-73).
- **Paneles de consola encapsulados**: todo componente que pinte una tabla de consola trae
  `@use 'styles/console'` en su propio SCSS y usa `.console-table` dentro de `.table-wrap`; los
  estilos del padre no entran en el hijo (`console-tables.spec` lo exige). Texto sobre un degradado va
  en una pastilla con fondo propio, nunca con sombra sola (U-57).
- **Moderación sin duplicados y por permiso**: la barra global evita repetir las colas dentro de la
  consola; su navegación son enlaces con `aria-current`, y las cifras solo aparecen tras una carga
  real y con permiso de auditoría. Las tarjetas del resumen sin destino autorizado no son botones.
  Quien solo tiene permiso de avisos dispone de esa lista sin abrir sanciones; si también puede
  gestionar sanciones, los avisos viven allí para no duplicar secciones. Los errores se distinguen
  de los historiales vacíos y ofrecen reintento.
- **Resumen y actividad coherentes**: el contador global y el resumen ordenan sus lecturas como
  una sola secuencia; las cifras de las colas son las mismas en tarjetas, pestañas y barra. Perder
  auditoría o cambiar de sesión oculta y cancela las lecturas anteriores; las señales mantienen su
  permiso independiente. Una concesión nueva vuelve a consultar. La navegación abre la primera cola
  pendiente autorizada y, si se fuerza un cambio de sección por permisos, la URL lo refleja. El
  botón «Actualizar» recarga también la actividad; si falla conserva los datos anteriores, indica
  que están desactualizados y ofrece reintento sin soltar el foco. Al recuperarse, el foco pasa al
  título solo si seguía en el botón o en una fila retirada. `make ui-overview-regression` verifica
  estas carreras, permisos, reintentos y destinos con respuestas simuladas y sin escrituras reales.
- **Fichas identificadas y confidenciales**: el inspector nombra la ficha devuelta por la API y
  conserva el nombre enviado en su carga o error aunque se edite el campo; distingue un 404 de un
  fallo temporal. Las fichas de la cola permiten reintentar en el lugar sin perder el foco. Una
  lectura pendiente se comparte por miembro entre inspector y cola, y distintas personas pueden
  cargarse a la vez; cerrar una ficha no descarta una lectura útil. Las fichas y las cuentas
  relacionadas se guardan solo en memoria, con sus propios estados de carga y error: se cancelan y
  borran al cambiar de sesión, perder el permiso correspondiente o salir de la consola. El foco
  pasa al resultado solo si sigue en el botón que desaparece; nunca se recupera si la persona se fue.
  `make ui-dossiers-regression` prueba identidades, fallos, permisos simulados y reflujo sin
  ejecutar escrituras reales.
- **Colas fiables**: cada cola conserva su propia carga y solo la última lectura de su filtro o
  página puede pintar resultados (`LatestRequests`, solo para GET). Al cambiar de estado se ocultan
  las tarjetas anteriores y se anuncia la carga. El registro conserva los filtros y el foco mientras
  carga; reintentar repite los filtros enviados, no el texto aún sin aplicar. Una denuncia no se
  anuncia como resuelta ni desaparece hasta que el servidor confirma; durante el envío conserva su
  nota y bloquea decisiones duplicadas. Las confirmaciones de lotes y borrados se invalidan si cambia
  el filtro, la página o el permiso; los lotes también si cambia la selección. Un segundo diálogo no
  sustituye al primero. Cuarentena, apelaciones, sanciones y aislamientos comparten bloqueos por
  elemento: no se envían acciones incompatibles a la vez y el botón conserva el foco durante la
  petición. Tras confirmar, se vuelve a comprobar el permiso, el elemento y la versión de su cola;
  una recarga invalida el diálogo aunque vuelva a mostrar el mismo elemento. La consola conserva la
  petición de una nueva sanción aunque se cierre su formulario, avisa de que cerrar no la cancela y
  evita otro envío hasta recibir respuesta; si falla, ofrece el borrador al volver a abrirlo, sin
  atribuírselo a otro miembro. Las notas y los formularios de sanción y aislamiento no se guardan en
  el navegador ni se borran por un error. En señales, cola e historial distinguen errores de listas
  vacías y ofrecen reintentos que conservan el foco; al abrir o cancelar una revisión el foco pasa
  al control correspondiente solo si la persona no lo movió. Los borradores sin enviar o fallidos
  sobreviven a la navegación en memoria, nunca en Storage; cambiar de sesión o perder el permiso de
  señales los borra y cancela lecturas sensibles. Una revisión enviada sigue en curso aunque se salga
  de la sección y mantiene la señal bloqueada en esa SPA hasta recibir respuesta: el POST ya enviado
  no se puede deshacer. El resultado anterior no se atribuye a otra sesión o concesión de permiso, y
  al terminar se actualiza también el distintivo de la consola. Una respuesta de un permiso o sesión
  anteriores solo provoca una lectura nueva; si se está editando otra tarjeta, la actualización se
  aplaza y la señal afectada permanece bloqueada hasta refrescar, sin quitar el foco ni el borrador.
  El servidor bloquea la fila mientras comprueba que sigue abierta y registra la decisión, evitando revisiones simultáneas entre clientes.
  `make ui-moderation-regression` y `make ui-safety-regression` ensayan las carreras y los fallos en
  Chromium con respuestas simuladas, sin ejecutar escrituras reales.
- **Texto solo para lectores**: `.visually-hidden` es una utilidad global recortada a un píxel, no
  `display: none`; los contadores de mensajes se anuncian sin ocupar una fila visual en la navegación.
- **Tablas de moderación en móvil**: sanciones, avisos, aislamientos y registro conservan tabla,
  cabeceras y roles explícitos, pero presentan cada fila como tarjeta bajo 45 em con etiquetas de
  columna traducidas (`_mobile-table-cards.scss`). Así siguen siendo tablas para el lector de
  pantalla y dejan las acciones visibles sin desplazamiento horizontal.
- **Cambio de perfil y confirmaciones**: al cambiar de miembro se ocultan los datos anteriores,
  borradores y diálogos; las respuestas tardías no se atribuyen al perfil nuevo. Una confirmación
  de moderación se cancela al cambiar de perfil o salir; cada acción conserva su destinatario y
  motivo, y comprueba los permisos vigentes antes de enviarse. Las notas del equipo solo ofrecen
  borrar al autor o a administración.
- **Conversaciones privadas**: cada ruta muestra solo el contenido autorizado de su conversación;
  al cambiar de ruta o sesión se ocultan de inmediato los datos anteriores. El historial se carga
  hacia atrás por cursor, sin huecos al recibir mensajes en vivo, y quien lee mensajes antiguos decide
  cuándo saltar a los nuevos. Los borradores se conservan por conversación solo en memoria de esta
  página: se borran al recargar o cerrar sesión, nunca se guardan en el almacenamiento del navegador.
  Un envío pendiente no puede duplicarse al volver, y una confirmación tardía no borra otro borrador.
- **Bandeja y nueva conversación**: cambiar de página cancela la consulta anterior y el reintento
  conserva la página solicitada; si esta desaparece, se abre la última disponible. Si se edita el
  formulario mientras se crea una conversación, se conserva el texto, se confirma qué se envió y
  se ofrece abrirla o preparar explícitamente otra, sin repetir el envío por accidente.
- **Búsqueda sin resultados obsoletos**: cada petición sustituye a la anterior; el reintento usa
  la consulta y los filtros que fallaron. Las búsquedas por autor se pueden compartir por URL y, si
  hay más coincidencias que las devueltas, se aclara el límite sin fingir que existe paginación.
- **Paneles que sustituyen a su botón** (2.4.3): un formulario en línea que reemplaza al botón que lo
  abrió («Configurar ahora», «Editar», «Renombrar», «Añadir sinónimo») recibe el foco al aparecer
  (`appFocusOnShow`; `focusSelf` si hay que leer una explicación antes del campo), se cierra con
  Escape y lleva `[appReturnFocus]="'#boton-que-vuelve'"` para que el foco regrese a ese botón —o
  al bloque— en vez de caer a `<body>` (U-59). Vale también cuando el botón sigue a la vista
  («Editar perfil», «Más acciones» de un mensaje): el botón lleva un id estable y, si procede,
  `aria-expanded`. Escape solo cancela paneles sin texto libre: un editor con borrador escrito se
  cierra con su «Cancelar» (U-60). `appFocusOnShow` enfoca el primer campo aunque un botón (barra del
  editor, cierre de cabecera) vaya antes en el DOM; solo cae en un botón si no hay campo. Un
  diálogo no modal de la cabecera (campana, cuenta) lleva `focusSelf`: el foco va al propio
  diálogo y Tab sigue por su primer enlace; nunca al primer botón, que puede ser «Cerrar sesión»
  (U-62).
- **Barras de herramientas y botones de envío** (2.1.1, 2.4.3): un grupo de botones de formato
  (`role="toolbar"`) es una sola parada de Tab con *roving tabindex* (←/→, Inicio/Fin), no una por
  botón. El botón que envía un formulario no se desactiva por casillas o campos sin rellenar —un
  botón `disabled` desaparece del recorrido de Tab y del lector—: se pulsa, explica qué falta con una
  alerta, marca los campos con `aria-invalid` y lleva el foco al primero. Solo se desactiva mientras
  se envía (U-63). Vale desactivarlo cuando el único requisito es el campo inmediatamente anterior
  (responder, publicar en el muro), porque al llegar a él ya está activo.
- **Después de publicar** (2.4.3, 4.1.3): cuando el envío vacía el campo y vuelve a desactivar el
  botón, el foco no puede quedarse en `<body>`: se anuncia el resultado por `FeedbackService`
  («Respuesta publicada.») y el foco va al bloque recién creado con `revealAndFocus(id)`
  (`shared/focus-on-show/reveal-focus.ts`), que también sirve para los saltos a `#post-…`. El
  asistente de foco no altera el orden de Tab de un botón o campo ya enfocable y respeta el modo calma
  y la preferencia de movimiento reducido. Un botón
  no contiene bloques (`<dl>`, `<div>`): si su contenido visual es una tabla de cifras, lleva un
  `aria-label` legible y el contenido `aria-hidden` (U-64).
- **Después de actuar sobre una fila** (2.4.3, 4.1.3): cuando una acción confirmada quita una fila
  de una lista (resolver, descartar, levantar, retirar) o la vuelve a pintar, el botón que tenía el
  foco desaparece y el diálogo no tiene a dónde devolverlo. Se anuncia el resultado por
  `FeedbackService` y el foco va a la misma fila si sigue, a la siguiente o a la anterior
  (`rowNeighbours` + `revealAndFocus(id, { scroll: false })`), y a la pestaña o cabecera de la
  sección si no queda ninguna. Las filas llevan un id estable (`report-<id>`, `ban-<id>`…). La
  pieza reutilizable es `RowFocus` (`shared/focus-on-show/row-focus.ts`): `remember()` antes de
  tocar la lista, `settle()` cuando está pintada. `cancel()` también invalida devoluciones ya
  programadas al cambiar de sección, y no se roba el foco si la persona se ha movido. La usan las
  consolas, el calendario, las notificaciones y el muro del perfil (U-65, U-66).
- **Error de formulario a la vista** (3.3.1): un aviso en línea que vive lejos del botón de envío (cabecera
  de un formulario largo) lleva `[appErrorFocus]="intento()"`: al aparecer, y en cada nuevo intento, recibe
  el foco (`tabindex=-1`, sin desplazar) y se trae al centro de la ventana con `scrollIntoView`, así que
  quien mira la pantalla lo ve y quien usa lector lo oye (U-53). Los errores pegados al botón y los avisos
  fijos de `FeedbackService` no lo necesitan.
- **Ficha de miembro**: flotante y fija; el servicio calcula su altura máxima con el hueco real
  entre el ancla y el borde de la ventana (descontando la barra inferior) y la ficha se desplaza
  dentro; desplazarla no la cierra (sí cualquier otro desplazamiento). Al fijarla con clic, toque
  o teclado, el foco entra en el diálogo; Escape lo devuelve al enlace que la abrió o al del
  nombre junto al avatar (U-51).
- **Capas y altura**: una capa anclada a la cabecera (menú principal abierto, menús desplegables) lleva
  `max-height: calc(100dvh - var(--nav-height) - var(--dock-h))` y `overflow-y: auto`: en un
  teléfono de 667 px de alto, o con la letra ampliada, catorce destinos no caben y los últimos
  quedaban bajo la barra inferior (U-49). Un nombre y su chapa en la misma fila van en columnas
  `minmax(0, max-content)` con `justify-content: start`: la más corta se queda entera y la otra
  se recorta con puntos suspensivos, nunca ensancha la página.
- **Objetivos táctiles**: por debajo de 760 px ningún enlace o botón mide menos de 24 px de
  alto si tiene otro a menos de 12 px (2.5.8). Los enlaces de autor en listas van
  `inline-block` con 4 px de relleno vertical o en una línea con más interlínea;
  los filtros de rango y el acceso a seguidos tienen al menos 32 px de alto en
  ambos formatos. `make ui-states` lo mide (`target-size`).
- Las filas de hilo llevan **vista previa** en dos líneas (`.thread-excerpt` / `.row-excerpt`,
  68 ch, `--text-muted`) cuando la API la da; si no la da, la fila no reserva sitio.
- **Cambiar de página** (2.4.3, 4.1.3): `RouteFocusService` enfoca `<main>` sin desplazar y lee el
  título en `#route-announcer` en cada navegación que cambia de ruta; cambiar solo la consulta o el
  ancla no lo hace. Un componente que enfoca algo concreto al cargar lo hace después y gana (U-68).
- **Título de la página**: `app.routes.ts` declara el nombre en castellano (`title: tk('Miembros')`) y
  `PageTitleStrategy` lo traduce y añade « — Serenity». Una página con secciones (pestaña de consola,
  etiqueta) llama a `pageTitle.setSection({ label })` y queda «Sanciones · Moderación — Serenity»; la
  sección muere con la siguiente navegación. Las páginas con título propio (hilo, perfil, foro) usan
  `Title.setTitle`. **Nunca navegar desde el constructor o `ngOnInit`** hacia la misma dirección: la
  navegación que está activando la página se cancela y la nueva se omite, así que no hay
  `NavigationEnd` (ni título, ni foco, ni meta). Abrir una pestaña desde `?pestana=` fija la señal
  directamente (U-69).
- **Esquema de títulos** (1.3.1, 2.4.6): un `h1` por página, el primero del DOM, y sin saltos hacia
  abajo. Los rótulos del pie son `h2`; el lateral del perfil va después de la portada en el DOM y a la
  izquierda por `order`; un estado vacío es `h1` si es toda la página y `h2` bajo el título;
  los formularios de una consola («Crear subforo», «Nuevo aislamiento») son `h2`. `make ui-states`
  lo mide (`outline`) (U-70).

## 8. Acciones visibles y adaptables

- Los botones y enlaces con aspecto de botón tienen un contorno rectangular visible en reposo,
  no solo al pasar el puntero. `_action-controls.scss` aplica el contrato incluso cuando un
  componente antiguo eliminaba su borde; conserva el color, el relleno, el foco y los estados
  propios de cada control. `--action-border` y `--action-active-border` permiten adaptar el
  contraste a superficies especiales, como la portada oscura del perfil. El estado deshabilitado
  conserva un borde distinguible y no parece una acción disponible.
- Toda acción lleva un icono de la biblioteca propia, decorativo para el lector (`aria-hidden`),
  además de su texto o nombre accesible. Las elecciones numéricas, los interruptores y las
  muestras conservan también su valor o su estado semántico; el icono no sustituye la etiqueta.
- Desde `60em`, las acciones autorizadas de cada mensaje y del perfil aparecen directamente y
  se distribuyen en varias líneas si hace falta. En pantallas estrechas, las mismas acciones
  viven en sus menús con teclado, sin duplicarlas. `ActionLayoutService` y
  `appResponsiveActions` conservan el foco si se cambia el ancho mientras se usa una acción.
  Las herramientas del equipo respetan permisos granulares; abrir la vista amplia no solicita
  historiales de avisos, aislamientos ni auditoría hasta que se pidan expresamente. Las notas
  siguen en su panel autorizado independiente, que se carga al abrir el perfil.
- Una capa que sustituye su disparador devuelve el foco al cerrarse, también en la vista amplia;
  los diálogos conservan sus acciones cancelables. Las acciones de solución no se repiten en
  cada mensaje: la opción de quitarla aparece solo en el mensaje marcado como solución.

## Licencias

- Fraunces © Undercase Type (Phaedra Charles, Flavia Zimbardi) — OFL 1.1.
- Instrument Sans © Rodrigo Fuenzalida, Jordan Egstad — OFL 1.1.
- Ilustraciones y marca: propias del proyecto, misma licencia que el repositorio.
