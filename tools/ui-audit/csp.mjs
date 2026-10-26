// La SPA de producción bajo la Content-Security-Policy real del despliegue
// (S-50): sirve `dist/web/browser` con las cabeceras de deploy/nginx (la CSP
// se lee de default.conf.template, el resto de security-headers.conf), hace
// de proxy de /api hacia la API y recorre todas las rutas —como invitado y
// con sesión— anotando cada `securitypolicyviolation`, cada error de consola
// de la política o de Trusted Types y cada error de página. Además comprueba
// lo que la política podría romper sin que nadie lo viera: que el service
// worker queda registrado (su URL va firmada) y que el texto enriquecido de
// un hilo se pinta (pasa por el saneador de Angular, que firma con `angular`).
//
// Requiere el build de producción (`make web-build`) y la API levantada; el
// servidor estático propio escucha en SERENITY_CSP_PORT (4310). Sale con 1
// ante cualquier violación, error o comprobación fallida.
//
// Uso: node csp.mjs [filtro]   (SERENITY_USER para la cuenta con sesión)

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { GUEST_ONLY, PAGES, PRIVATE, launch, signIn, spanish } from './browser.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const dist = process.env.SERENITY_DIST ?? path.join(repo, 'apps', 'web-angular', 'dist', 'web', 'browser');
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const port = Number(process.env.SERENITY_CSP_PORT ?? 4310);
const user = process.env.SERENITY_USER ?? 'nube_tinta';
const password = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';
const filter = process.argv[2];
const base = `http://localhost:${port}`;

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error(`csp: no hay build de producción en ${dist} (make web-build)`);
  process.exit(2);
}

// ── Cabeceras: las mismas que nginx pone, leídas de su configuración ──────────
const template = fs.readFileSync(path.join(repo, 'deploy', 'nginx', 'default.conf.template'), 'utf8');
const csp = /set \$serenity_csp "([^"]+)";/.exec(template)?.[1];
if (!csp) {
  console.error('csp: default.conf.template no fija $serenity_csp');
  process.exit(2);
}
const headers = { 'Content-Security-Policy': csp };
for (const line of fs.readFileSync(path.join(repo, 'deploy', 'nginx', 'security-headers.conf'), 'utf8').split('\n')) {
  const m = /^add_header\s+(\S+)\s+("([^"]*)"|(\S+))\s+always;/.exec(line.trim());
  if (m && m[1] !== 'Content-Security-Policy') headers[m[1]] = m[3] ?? m[4];
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, base);
  if (url.pathname.startsWith('/api/')) {
    const upstream = new URL(url.pathname + url.search, api);
    const proxied = http.request(upstream, { method: req.method, headers: { ...req.headers, host: upstream.host } }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    proxied.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(proxied);
    return;
  }
  let file = path.join(dist, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(dist, 'index.html');
  }
  res.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((ready) => server.listen(port, '127.0.0.1', ready));

// ── Recorrido ────────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));
const findings = [];
const browser = await launch();

async function visit(page, routes, who) {
  for (const route of routes) {
    const before = findings.length;
    await page.goto(base + route, { waitUntil: 'domcontentloaded' });
    await sleep(1800);
    const violations = await page.evaluate(() => {
      const list = window.__cspViolations ?? [];
      window.__cspViolations = [];
      return list;
    });
    for (const v of violations) findings.push({ who, route, kind: 'violation', detail: v });
    const added = findings.length - before;
    console.log(`${who}\t${route}\t${added === 0 ? 'ok' : added + ' hallazgo(s)'}`);
  }
}

async function newPage(who) {
  const page = await browser.newPage();
  await spanish(page);
  await page.evaluateOnNewDocument(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__cspViolations.push(`${e.violatedDirective} ← ${e.blockedURI || e.sample || '(en línea)'} @ ${e.sourceFile || ''}:${e.lineNumber || ''}`);
    });
  });
  page.on('console', (m) => {
    const text = m.text();
    if (m.type() === 'error' && /Content Security Policy|TrustedType|Trusted Type|trusted-types/i.test(text)) {
      findings.push({ who, route: page.url().replace(base, ''), kind: 'console', detail: text.slice(0, 200) });
    }
  });
  page.on('pageerror', (e) => findings.push({ who, route: page.url().replace(base, ''), kind: 'pageerror', detail: e.message.slice(0, 200) }));
  return page;
}

const wanted = (list) => list.filter((r) => !filter || r.includes(filter));

// Invitado: portada, acceso y lo público.
const guest = await newPage('invitado');
await visit(guest, wanted(PAGES.filter((r) => !PRIVATE.some((p) => r.startsWith(p)))), 'invitado');

// El service worker se registra con una URL firmada: sin la política no quedaría registrado.
await guest.goto(base + '/', { waitUntil: 'domcontentloaded' });
await sleep(2500);
const sw = await guest.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return 'sin soporte';
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? 'registrado' : 'no registrado';
});
if (sw === 'no registrado') findings.push({ who: 'invitado', route: '/', kind: 'worker', detail: 'el service worker no quedó registrado bajo la CSP' });
console.log(`service worker: ${sw}`);

// El índice no debe llevar scripts en línea: `script-src 'self'` los bloquearía
// (lo harían `inlineCritical` o `subresourceIntegrity`, que inyecta un importmap
// en línea; por eso ninguno está activo en angular.json).
const index = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const inline = (index.match(/<script(?![^>]*\ssrc=)[^>]*>/g) ?? []).length;
if (inline > 0) {
  findings.push({ who: '-', route: '/index.html', kind: 'inline-script', detail: `${inline} script(s) en línea en el índice: la CSP los bloquea` });
}
console.log(`scripts en línea en el índice: ${inline}`);
await guest.close();

// Con sesión: todo lo demás, y el texto enriquecido de un hilo pintado.
const member = await newPage(user);
await signIn(member, base, api, user, password);
await visit(member, wanted(PAGES.filter((r) => !GUEST_ONLY.includes(r))), user);
await member.goto(base + '/t/4', { waitUntil: 'domcontentloaded' });
await sleep(2000);
const rich = await member.evaluate(() => {
  const nodes = [...document.querySelectorAll('main .rich-text')];
  return { blocks: nodes.length, withMarkup: nodes.filter((n) => n.children.length > 0).length };
});
if (rich.blocks === 0 || rich.withMarkup === 0) {
  findings.push({ who: user, route: '/t/4', kind: 'rich-text', detail: `texto enriquecido sin pintar (${rich.withMarkup}/${rich.blocks} bloques con marcado)` });
}
console.log(`texto enriquecido: ${rich.withMarkup}/${rich.blocks} bloques con marcado`);
await member.close();

await browser.close();
server.close();

console.error(`\nCSP en vigor: ${csp}`);
if (findings.length === 0) {
  console.error('csp: sin violaciones ni errores en ' + PAGES.length + ' rutas.');
  process.exit(0);
}
console.error(`csp: ${findings.length} hallazgo(s):`);
for (const f of findings) console.error(`  [${f.kind}] ${f.who} ${f.route}: ${f.detail}`);
process.exit(1);
