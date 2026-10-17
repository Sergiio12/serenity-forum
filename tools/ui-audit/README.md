# ui-audit — medir la interfaz real

Tres guiones de Node sobre un Chromium sin cabeza:

- `npm run audit` — recorre 23 rutas en dos anchos (1366 y 390 px) con la
  sesión de un miembro de demostración y lista, en TSV, lo que rompe la
  simetría o el tacto: **botones hermanos con alturas o radios distintos**,
  **objetivos interactivos de menos de 24 px**, **desbordes horizontales** y
  botones sin nombre accesible.
- `npm run shots -- ./out [filtro]` — captura cada pantalla (escritorio y
  móvil, anónima y con sesión) para mirarla antes y después de un cambio.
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
```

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
