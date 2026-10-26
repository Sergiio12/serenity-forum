# ADR 0041 — Trusted Types en la Content-Security-Policy de la SPA

**Estado:** aceptada · **Fecha:** 2026-10-25 · **Versión:** 2.150.0

## Contexto

La SPA ya se servía con una CSP estricta (S-04: `script-src 'self'`, sin scripts en línea,
`object-src 'none'`, `frame-ancestors 'none'`). Esa política detiene la inyección de
scripts *nuevos*, pero no un XSS **por sumidero del DOM**: una cadena hostil que llegue a
`innerHTML`, `eval`, `document.write` o a la URL de un worker se ejecuta dentro de los
scripts propios, que la CSP sí permite. Hoy la SPA pinta HTML en trece puntos
(`[innerHTML]` con el texto enriquecido de hilos, muro, mensajes, firmas, resaltado de la
búsqueda), todos a través del saneador de Angular, y no usa `bypassSecurityTrust*`; pero
la garantía era de revisión de código, no del navegador.

Spring Boot 3.5 está fuera de soporte OSS (S-03) y la migración a Boot 4 sigue bloqueada por
la precondición de red; mientras tanto, la superficie que sí se puede endurecer con la
tecnología actual del navegador es la del cliente.

## Decisión

1. La CSP de producción (`deploy/nginx/default.conf.template`) añade
   `require-trusted-types-for 'script'; trusted-types angular serenity`. Desde ese momento
   ningún sumidero peligroso acepta una cadena: solo valores firmados por una de las dos
   políticas.
2. `angular` es la política del framework: firma lo que ha pasado por su saneador. **No se
   declara `angular#unsafe-bypass`**: si alguien introduce `bypassSecurityTrustHtml` (o
   `Script`, `Url`, `ResourceUrl`), la CSP lo bloquea y `make ui-csp` lo delata. Quien
   necesite saltarse el saneador tiene que venir a este ADR y justificarlo.
3. `serenity` (`core/trusted-types.ts`) es la política propia y solo sabe firmar la URL del
   service worker (`/sw.js`): `serviceWorker.register()` es un sumidero de
   `TrustedScriptURL` y es la única operación de la SPA fuera del cargador de Angular.
   Cualquier otra URL lanza `TypeError`. Sin soporte de Trusted Types (Firefox, Safari,
   jsdom) devuelve la cadena: esos navegadores tampoco la exigen.
4. Un sumidero nuevo (otro worker, un `DOMParser`, una dependencia que escriba HTML) se
   añade a la política con su lista cerrada de valores, no se relaja la directiva.
5. `make ui-csp` (`tools/ui-audit/csp.mjs`) es la prueba: sirve el build de producción con
   las cabeceras reales de `deploy/nginx`, recorre las 45 rutas como invitado y con sesión y
   falla ante cualquier `securitypolicyviolation`, error de Trusted Types o de página; además
   comprueba que el worker queda registrado, que el texto enriquecido de un hilo se pinta y
   que el índice no lleva scripts en línea. Un cambio de política se prueba editando la
   plantilla y volviendo a correrlo.

## Alternativas descartadas

- **`subresourceIntegrity: true`** en `angular.json`. El builder añade `integrity` a los
  scripts del índice **y un `importmap` en línea** con el hash de cada *chunk* diferido;
  ese `<script type="importmap">` es un script en línea y `script-src 'self'` lo bloquea
  (comprobado con `ui-csp`: la SPA no arranca). Permitirlo exigiría calcular su hash en cada
  build e inyectarlo en la CSP de nginx al construir la imagen. Como los bundles son del mismo
  origen, van con nombre *hasheado* y detrás de TLS, la ganancia no paga esa pieza móvil;
  se revisará si los estáticos pasan a una CDN.
- **Nonces para `style-src`** (quitar `'unsafe-inline'` de estilos). Angular inyecta los
  estilos de cada componente en línea; con `ngCspNonce` nginx tendría que generar un nonce
  por respuesta y reescribir `index.html` (`sub_filter`). Un estilo inyectado no ejecuta
  código y la exfiltración por CSS la frena `connect-src 'self'`/`img-src 'self'`; queda
  como mejora posible, no como deuda.

## Consecuencias

- Un XSS por sumidero del DOM necesita ahora un valor firmado: con las dos políticas
  cerradas, la única vía es el propio saneador de Angular. Queda la de siempre —un fallo en
  el saneador— y por eso Angular se mantiene en su último parche (22.2.3 en esta versión).
- Los navegadores sin Trusted Types ignoran las dos directivas y conservan el resto de la
  CSP: no hay regresión.
- El desarrollo con `ng serve` no lleva la cabecera (el dev-server no es nginx): la
  comprobación es `make ui-csp` sobre el build, y debe correr antes de cada versión que
  toque plantillas con `[innerHTML]`, el worker o la política.
