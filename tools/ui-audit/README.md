# ui-audit — medir la interfaz real

Cuatro guiones de Node sobre un Chromium sin cabeza:

- `npm run audit` — recorre 23 rutas en dos anchos (1366 y 390 px) con la
  sesión de un miembro de demostración y lista, en TSV, lo que rompe la
  simetría o el tacto: **botones hermanos con alturas o radios distintos**,
  **objetivos interactivos de menos de 24 px**, **desbordes horizontales** y
  botones sin nombre accesible.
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
