// Qué ve quien llega a cada página cuando la API no responde: cada ruta se abre
// navegando dentro de la SPA desde la portada (como un clic) con todos los
// `GET /api/*` respondiendo 503 —salvo la sesión (`/api/auth/me`), que ya estaba
// en memoria— y se clasifica lo que queda en `<main>`. Los sondeos de la
// cabecera (contadores, sanción) y las peticiones accesorias de una página
// (ACCESSORY: sugerencias que no impiden usarla) no cuentan como fallo suyo.
//
//   retry    hay un botón «Reintentar» (app-load-error o panel propio)      → correcto
//   message  no hay botón pero sí un texto que explica el fallo              → aceptable (formularios)
//   notfound la página dice «no encontrado» ante un fallo de servidor        → hallazgo (U-72)
//   static   la ruta no pidió nada a la API                                   → correcto
//   silent   la API falló y la página no dice nada (ni botón ni mensaje)      → hallazgo
//
// TSV en stdout (ruta, clase, peticiones fallidas, extracto); resumen en stderr;
// sale con 1 si hay `notfound` o `silent` fuera de SERENITY_OUTAGES_ALLOW (rutas
// separadas por coma, para las que el fallo solo quita algo accesorio).
//
// Uso: node outages.mjs [filtro]   (SERENITY_USER para la cuenta; SERENITY_OUTAGES_PAGES=/ruta,/otra)

import { GUEST_ONLY, PAGES, launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const user = process.env.SERENITY_USER ?? 'nube_tinta';
const password = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';
const filter = process.argv[2];
const ROUTES = (process.env.SERENITY_OUTAGES_PAGES ? process.env.SERENITY_OUTAGES_PAGES.split(',') : PAGES)
  .filter((r) => !GUEST_ONLY.includes(r) && (!filter || r.includes(filter)));
const ALLOW = new Set((process.env.SERENITY_OUTAGES_ALLOW ?? '').split(',').filter(Boolean));
/** Lo que una sesión viva ya tiene y una caída no toca. */
const KEEP = ['/api/auth/me'];
/** Sondeos de la cabecera: fallan en todas las rutas y no son de la página. */
const SHELL = [/\/unread-count$/, /\/pending-count$/, /\/api\/me\/sanction$/, /\/api\/notifications\/stream$/];
/** Peticiones que solo añaden comodidad: la página funciona sin ellas. */
const ACCESSORY = {
  // El directorio alimenta el `datalist` de sugerencias; el apodo se puede escribir igual.
  '/mensajes/nueva': [/\/api\/members\?/],
  // Las líneas de ayuda y las normas base son estáticas; `/api/site` solo añade las normas propias del foro.
  '/ayuda': [/\/api\/site$/],
};
const isShell = (url) => SHELL.some((rx) => rx.test(url.split('?')[0]));
const isAccessory = (route, url) => (ACCESSORY[route.split('?')[0]] ?? []).some((rx) => rx.test(url));
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));

const browser = await launch();
const page = await browser.newPage();
await spanish(page);
await signIn(page, base, api, user, password);

let outage = false;
const failed = [];
await page.setRequestInterception(true);
page.on('request', (req) => {
  const url = req.url();
  if (outage && req.method() === 'GET' && url.includes('/api/') && !KEEP.some((k) => url.includes(k))) {
    failed.push(url.replace(/^https?:\/\/[^/]+/, ''));
    return req.respond({ status: 503, contentType: 'application/problem+json', body: '{"title":"Servicio no disponible"}' });
  }
  return req.continue();
});

function classifyInPage() {
  const main = document.querySelector('main') ?? document.body;
  const text = main.textContent.replace(/\s+/g, ' ').trim();
  const buttons = [...main.querySelectorAll('button')].map((b) => b.textContent.trim());
  const retry = buttons.some((b) => /^reintentar$/i.test(b));
  const notfound = /no encontrad[oa]/i.test(text);
  const message = /no pudimos|no se pudo|no se pudieron|no está disponible|inténtalo|vuelve a intentarlo/i.test(text);
  return { retry, notfound, message, excerpt: text.slice(0, 90) };
}

const rows = [];
for (const route of ROUTES) {
  outage = false;
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await sleep(900);
  failed.length = 0;
  outage = true;
  await page.evaluate((href) => { history.pushState({}, '', href); dispatchEvent(new PopStateEvent('popstate')); }, route);
  await sleep(1800);
  const seen = await page.evaluate(classifyInPage);
  const requests = [...new Set(failed)].filter((url) => !isShell(url) && !isAccessory(route, url));
  let kind = 'silent';
  if (requests.length === 0) kind = 'static';
  else if (seen.retry) kind = 'retry';
  else if (seen.notfound) kind = 'notfound';
  else if (seen.message) kind = 'message';
  rows.push({ route, kind, requests, excerpt: seen.excerpt });
  console.log([route, kind, requests.length, seen.excerpt].join('\t'));
}
outage = false;
await browser.close();

const bad = rows.filter((r) => (r.kind === 'silent' || r.kind === 'notfound') && !ALLOW.has(r.route.split('?')[0]) && !ALLOW.has(r.route));
const count = (k) => rows.filter((r) => r.kind === k).length;
console.error(`outages: ${rows.length} rutas — retry ${count('retry')}, message ${count('message')}, static ${count('static')}, notfound ${count('notfound')}, silent ${count('silent')}; hallazgos ${bad.length}`);
for (const r of bad) console.error(`  ${r.kind}\t${r.route}\t${r.requests.join(' ')}`);
process.exit(bad.length ? 1 : 0);
