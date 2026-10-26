# ui-audit — medir la interfaz real

Cinco guiones de Node sobre un Chromium sin cabeza:

- `npm run audit` — recorre las 45 rutas (28 pantallas y las 17 pestañas de
  Ajustes, Moderación y Administración que no son la primera) en dos anchos (1366 y 390 px) con la
  sesión de un miembro de demostración (las tres de invitado —acceso, alta,
  contraseña olvidada— sin sesión) y lista, en TSV, lo que rompe la
  simetría o el tacto: **botones hermanos con alturas o radios distintos**,
  **objetivos interactivos de menos de 24 px**, **desbordes horizontales**,
  **botones y campos sin nombre accesible** (`a11y-name`; el placeholder no
  cuenta: se va al escribir) y **pistas o errores de campo que el campo no
  anuncia** (`a11y-describe`: un `.field-hint`/`.field-error` dentro de un
  `.form-field` de un solo control exige que ese control lo apunte con
  `aria-describedby`).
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
  `color-mix`), el de los iconos solitarios, el borde de los campos cuando su
  fondo no se distingue del panel (1.4.11) y si el foco deja algún rastro
  visible (2.4.7). Mide a 1366 y 390 px (`SERENITY_STATES_WIDTHS`), con la letra
  por defecto del navegador que se pida (`SERENITY_STATES_FONT=20` para la batería
  entera con la letra ampliada, como en U-49) y la altura de ventana que se pida
  (`SERENITY_STATES_HEIGHT=667`, un teléfono pequeño, como en U-50; `make ui-states-phone`
  junta las tres variables), abre las
  capas que solo existen tras un clic (`LAYERS`: menús de la cabecera, ficha de miembro fijada
  desde el avatar, ficha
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
  cuenta el pie, porque el lector lo lista con los demás, y solo los títulos visibles.
  Al final hace una pasada de **reflujo** (WCAG 1.4.10): a 320 px
  con la letra por defecto, a 390 px con la letra del navegador a 20 px y a 768 px
  con la letra a 24 px, ninguna ruta puede desplazarse en horizontal; si lo hace,
  señala el elemento más externo que asoma fuera de una tira con desplazamiento
  propio. La letra se fija en el navegador (`launch(…, { defaultFontSize })`, flag
  `--blink-settings=defaultFontSize`), no con un estilo en `<html>`: así las
  consultas de medios en `em` responden como en el navegador real de quien sube la
  letra en los ajustes (`SERENITY_STATES_WIDTHS=0` ejecuta solo esa pasada, en
  minuto y medio; `SERENITY_STATES_REFLOW=0` la quita). Conviene
  pasarlo con dos cuentas (`SERENITY_USER=admin` y un miembro): los estados
  «míos» y las capas disponibles cambian con quien mira; un paso de `LAYERS`
  con prefijo `*` prueba cada coincidencia hasta que aparece el siguiente. Nació en
  2.141.2 tras comprobar que la política estática de tokens (`make a11y-check`)
  no veía los tintes de hover ni los bordes de campo; en 2.141.3 encontró que el
  selector de reacciones no se abría con ningún clic; en 2.141.5, que el menú «…»
  quedaba debajo del mensaje siguiente y que en móvil la navegación tapaba el
  menú de la cuenta.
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
