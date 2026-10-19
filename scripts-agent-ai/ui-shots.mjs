// Captura pantallas de la aplicación con el Chromium que prepara
// bootstrap-browser.sh. Es la evidencia visual que pide CONTRIBUTING cuando
// no hay un navegador de escritorio a mano.
//
// Uso (desde scripts-agent-ai/ui-shots.sh, que fija las rutas):
//   ui-shots.sh plan.json
//
// plan.json:
//   {
//     "base": "http://localhost:4200",      // la SPA (ng serve con proxy)
//     "api": "http://localhost:8080",       // la API, para iniciar sesión
//     "password": "Serenidad2026",          // contraseña de la semilla
//     "outDir": "/tmp/ui-shots",
//     "shots": [
//       { "name": "inicio", "path": "/" },
//       { "name": "hilo", "path": "/t/1", "user": "paso_a_paso", "full": true },
//       { "name": "admin-oscuro", "path": "/admin", "user": "admin", "theme": "dark",
//         "width": 1280, "height": 900, "clicks": [".tabs button:nth-child(4)"], "delay": 800 },
//       { "name": "miembros-en", "path": "/miembros", "user": "admin", "lang": "en" }
//     ]
//   }
//
// Cada captura arranca en una página limpia, inicia sesión por la API si
// hay `user` (la sesión se deja en sessionStorage tal como la guarda la
// aplicación), fija el tema y navega. Al final imprime una línea por captura
// con los errores de consola y de página que hubiera, para que un fallo de
// JavaScript no pase por una pantalla bonita, y con los elementos que
// sobresalgan del ancho de la ventana (OVERFLOW), el defecto clásico de una
// pantalla estrecha que una captura recortada disimula. La API limita los
// inicios de sesión por usuario (8 cada 15 minutos): las sesiones se guardan
// en `ui-shots-sessions.json` del directorio temporal y se reutilizan entre
// ejecuciones mientras la API las siga aceptando.
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const planPath = process.argv[2];
if (!planPath) {
  console.error('Uso: node ui-shots.mjs plan.json');
  process.exit(2);
}
const plan = JSON.parse(readFileSync(planPath, 'utf8'));
const base = plan.base ?? 'http://localhost:4200';
const api = plan.api ?? 'http://localhost:8080';
const outDir = plan.outDir ?? '/tmp/ui-shots';
mkdirSync(outDir, { recursive: true });

const sessions = new Map();
// Las sesiones sobreviven entre ejecuciones: la API limita los inicios de
// sesión por usuario y ventana, y una tarde de capturas los agotaba.
const sessionsFile = join(tmpdir(), 'ui-shots-sessions.json');
try {
  for (const [user, session] of Object.entries(JSON.parse(readFileSync(sessionsFile, 'utf8')))) {
    sessions.set(user, session);
  }
} catch {
  // Sin caché previa: se inicia sesión como siempre.
}

function persistSessions() {
  writeFileSync(sessionsFile, JSON.stringify(Object.fromEntries(sessions)));
}

async function sessionStillValid(session) {
  const res = await fetch(api + '/api/auth/me', { headers: { authorization: 'Bearer ' + session.token } });
  return res.ok;
}
async function login(user) {
  if (sessions.has(user)) {
    if (await sessionStillValid(sessions.get(user))) {
      return sessions.get(user);
    }
    sessions.delete(user);
  }
  const res = await fetch(api + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: user, password: plan.password ?? 'Serenidad2026' }),
  });
  if (!res.ok) {
    throw new Error(`login ${user} -> ${res.status}`);
  }
  const body = await res.json();
  sessions.set(user, body);
  persistSessions();
  return body;
}

const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox', '--font-render-hinting=none'],
  executablePath: await chromium.executablePath(),
  headless: true,
});

let failures = 0;
for (const shot of plan.shots) {
  const page = await browser.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push('PAGEERROR ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      problems.push('CONSOLE ' + m.text().slice(0, 200));
    }
  });
  await page.setViewport({ width: shot.width ?? 1280, height: shot.height ?? 900, deviceScaleFactor: 1 });
  const session = shot.user ? await login(shot.user) : null;
  // Una ruta inexistente carga la aplicación sin datos: ahí se deja la sesión.
  await page.goto(base + '/__preparar-captura', { waitUntil: 'domcontentloaded' });
  await page.evaluate((s, theme, lang) => {
    sessionStorage.clear();
    if (s) {
      sessionStorage.setItem('serenity.session', JSON.stringify({ token: s.token, user: s.user }));
    }
    localStorage.setItem('serenity.theme', theme);
    // Sin `lang` manda la cuenta (o el navegador), como en la aplicación.
    if (lang) {
      localStorage.setItem('serenity.lang', lang);
    } else {
      localStorage.removeItem('serenity.lang');
    }
  }, session, shot.theme ?? 'light', shot.lang ?? null);
  await page.goto(base + shot.path, { waitUntil: 'networkidle0', timeout: 60000 });
  if (shot.waitFor) {
    await page.waitForSelector(shot.waitFor, { timeout: 15000 }).catch(() => problems.push('WAIT ' + shot.waitFor));
  }
  for (const selector of shot.clicks ?? []) {
    await page.waitForSelector(selector, { timeout: 10000 }).catch(() => problems.push('NOCLICK ' + selector));
    await page.click(selector).catch(() => problems.push('CLICKFAIL ' + selector));
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  await new Promise((resolve) => setTimeout(resolve, shot.delay ?? 700));
  // Desbordamiento horizontal: la página no debe ser más ancha que la
  // ventana (síntoma clásico en móvil). Se listan los elementos que sobresalen.
  const overflow = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= width + 1) {
      return [];
    }
    const culprits = [];
    for (const el of document.querySelectorAll('body *')) {
      const rect = el.getBoundingClientRect();
      if (rect.right > width + 1 && rect.width > 0 && getComputedStyle(el).position !== 'fixed') {
        const cls = el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '';
        culprits.push(`${el.tagName.toLowerCase()}${cls}@${Math.round(rect.right - width)}px`);
      }
    }
    return culprits.slice(0, 8);
  });
  if (overflow.length > 0) {
    problems.push('OVERFLOW ' + overflow.join(' '));
  }
  const file = `${outDir}/${shot.name}.png`;
  await page.screenshot({ path: file, fullPage: !!shot.full });
  if (problems.length > 0) {
    failures += 1;
  }
  console.log(`${shot.name}: ${file} ${problems.length ? '!! ' + [...new Set(problems)].join(' | ') : 'ok'}`);
  await page.close();
}
await browser.close();
process.exit(failures > 0 ? 1 : 0);
