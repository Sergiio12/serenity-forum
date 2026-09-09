/**
 * Suite E2E del foro Serenity.
 *
 * Recorre los flujos criticos contra un entorno REAL en marcha:
 *   - backend  Spring Boot en http://localhost:8080  (o E2E_API)
 *   - frontend Angular     en http://localhost:4200  (o E2E_BASE)
 *
 * Uso:
 *   cd scripts/e2e && npm install && npm test
 *
 * Variables de entorno opcionales:
 *   E2E_BASE    URL del frontend (por defecto http://localhost:4200)
 *   E2E_ADMIN   usuario staff para las pruebas de moderacion (por defecto admin)
 *   E2E_PASS    contrasena de ese usuario (por defecto Serenidad2026)
 *   E2E_EXEC    ruta a un ejecutable de Chrome/Chromium ya instalado;
 *               si no se indica, Puppeteer descarga el suyo.
 *
 * Cada paso falla en silencio listo un pantallazo en artifacts/ con el
 * nombre del paso. Sin fallos el proceso termina con codigo 0.
 */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

const BASE = process.env.E2E_BASE || 'http://localhost:4200';
const ADMIN = process.env.E2E_ADMIN || 'admin';
const PASS = process.env.E2E_PASS || 'Serenidad2026';
const ARTIFACTS = path.join(__dirname, 'artifacts');

const results = [];
let page;
let browser;

function ok(name, detail = '') {
  results.push({ name, pass: true, detail });
  console.log(`  [OK]    ${name}${detail ? ` — ${detail}` : ''}`);
}

function fail(name, detail = '') {
  results.push({ name, pass: false, detail });
  console.log(`  [FALLO] ${name}${detail ? ` — ${detail}` : ''}`);
}

async function shot(name) {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  const file = path.join(ARTIFACTS, `${name.replace(/[^a-z0-9]+/gi, '-')}.png`);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

/** Ejecuta un paso: captura pantallazo solo si falla. */
async function step(name, fn) {
  console.log(`\n> ${name}`);
  try {
    await fn();
  } catch (err) {
    fail(name, String(err.message || err).split('\n')[0]);
    try { await shot(name); } catch { /* sin captura disponible */ }
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function goto(url, waitMs = 900) {
  await page.goto(url.startsWith('http') ? url : BASE + url,
    { waitUntil: 'networkidle2', timeout: 45000 });
  await sleep(waitMs);
}

const text = (sel) => page.$eval(sel, (el) => el.textContent.trim()).catch(() => null);

async function clickButtonText(include, exact = false) {
  const clicked = await page.evaluate(({ include, exact }) => {
    const b = [...document.querySelectorAll('button, a')]
      .find((x) => exact
        ? x.textContent.trim() === include
        : x.textContent.trim().includes(include));
    if (b) { b.click(); return true; }
    return false;
  }, { include, exact });
  if (!clicked) throw new Error(`boton/enlace no encontrado: "${include}"`);
  await sleep(500);
}

async function session() {
  return page.evaluate(() => {
    const raw = sessionStorage.getItem('serenity.session');
    return raw ? JSON.parse(raw) : null;
  });
}

/* ---------------------------------------------------------------- pasos */

async function portada() {
  await goto('/');
  if (!await page.$('.notice-banner')) throw new Error('falta el banner de bienvenida');
  const groups = (await page.$$('.group-card')).length;
  const boards = (await page.$$('.board-row')).length;
  if (groups < 1) throw new Error('sin grupos de foros');
  if (boards < 3) throw new Error(`solo ${boards} foros en el arbol`);
  ok('Portada', `${groups} grupos, ${boards} foros, banner presente`);
}

async function registro() {
  const user = `e2e_${Date.now().toString(36)}`;
  await goto('/register');
  const hasInvite = !!(await page.$('#invite'));
  if (hasInvite) {
    // foro en modo privado: la suite no inventa codigos, lo deja anotado
    console.log('  [AVISO] registro privado (campo invitacion presente); paso omitido');
    results.push({ name: 'Registro de cuenta nueva', pass: true, detail: 'omitido: foro privado' });
    return;
  }
  await page.type('#username', user);
  await page.type('#email', `${user}@example.com`);
  await page.type('#password', 'Serenidad2026');
  await page.click('input[name="rules"]');
  await clickButtonText('Crear cuenta');
  await sleep(1200);
  const err = await page.evaluate(() => {
    const el = document.querySelector('.form-error, .error-banner, [role="alert"]');
    return el ? el.textContent.trim() : null;
  });
  if (err) throw new Error(`la registro devolvio: ${err}`);
  const sess = await session();
  if (!sess) throw new Error('sin sesion tras registrarse');
  ok('Registro de cuenta nueva', `${user} autenticado al terminar`);
  // dejar limpia la sesion para los pasos de staff
  await logout();
}

async function login(identifier, password) {
  await goto('/login');
  await page.type('#identifier', identifier);
  await page.type('#password', password);
  // ojo: el primer button[type=submit] del DOM es «Buscar» de la cabecera;
  // el de Entrar se distingue por .btn-block
  await page.click('button[type="submit"].btn-block');
  await sleep(1500);
  const sess = await session();
  if (!sess) throw new Error('login sin sesion resultante');
  return sess;
}

async function logout() {
  if (!(await page.$('.user-btn'))) return;
  await page.click('.user-btn');
  await sleep(300);
  await page.click('.account-logout');
  await sleep(1200);
  const sess = await session();
  if (sess) throw new Error('la sesion sigue tras cerrar sesion');
}

async function loginAdmin() {
  const sess = await login(ADMIN, PASS);
  const name = sess && sess.user && sess.user.username;
  if (name !== ADMIN) throw new Error(`sesion = ${name ?? 'desconocida'}`);
  ok(`Login de ${ADMIN}`, 'sesion en sessionStorage');
}

async function hiloYEncuesta() {
  // el hilo sembrado con encuesta es el id 7
  await goto('/t/7');
  const posts = (await page.$$('.post-card, article.post')).length;
  if (posts < 1) throw new Error('hilo sin mensajes');
  const options = (await page.$$('.poll-option')).length;
  if (options !== 4) throw new Error(`encuesta con ${options} opciones (se esperaban 4)`);
  if (!(await page.$('#reply-composer textarea'))) throw new Error('falta el editor de respuesta');
  if (!await clickButtonTextSilent('Gestionar')) throw new Error('falta la franja de moderacion');
  ok('Hilo y encuesta', `${posts} mensajes, encuesta de 4 opciones, editor y franja staff`);
}

async function clickButtonTextSilent(include) {
  try { await clickButtonText(include); return true; } catch { return false; }
}

async function marcadores() {
  await goto('/t/7');
  await clickButtonText('Guardar');
  await goto('/marcadores');
  const rows = (await page.$$('.bookmark-row')).length;
  if (rows < 1) throw new Error('el hilo guardado no aparece en marcadores');
  ok('Marcadores: guardar', `${rows} hilo(s) listado(s)`);
  await goto('/t/7');
  await clickButtonText('Guardado');
  await goto('/marcadores');
  const after = (await page.$$('.bookmark-row')).length;
  if (after !== 0) throw new Error(`quedan ${after} marcadores tras quitarlo`);
  ok('Marcadores: quitar', 'la lista vuelve a quedarse vacia');
}

async function escapeCierraPrefijos() {
  await goto('/t/7');
  if (!await clickButtonTextSilent('Prefijo y etiquetas')) {
    throw new Error('boton «Prefijo y etiquetas» no encontrado');
  }
  await sleep(400);
  if (!(await page.$('.decorate-dialog'))) throw new Error('el dialogo no se abrio');
  await page.keyboard.press('Escape');
  await sleep(400);
  if (await page.$('.decorate-dialog')) throw new Error('el dialogo sigue abierto tras Escape');
  ok('Escape cierra «Prefijo y etiquetas»');
}

async function moderacion() {
  await goto('/moderacion');
  const tabs = await text('.tabs') || '';
  if (!tabs.includes('Denuncias')) throw new Error('no se ven las pestanas de moderacion');
  await clickButtonText('Denuncias', true);
  const hasTable = !!(await page.$('.log-table'));
  const hasEmpty = !!(await page.$('.empty-state'));
  if (!hasTable && !hasEmpty) throw new Error('sin tabla ni vacio en denuncias');
  ok('Centro de moderacion', hasTable ? 'tabla de denuncias' : 'denuncias vacias');
}

async function tema() {
  await page.evaluate(() => localStorage.setItem('serenity.theme', 'light'));
  await goto('/');
  let t = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  if (t !== 'light') throw new Error(`data-theme=${t} tras fijar claro`);
  await page.evaluate(() => localStorage.setItem('serenity.theme', 'dark'));
  await goto('/');
  t = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  if (t !== 'dark') throw new Error(`data-theme=${t} tras fijar oscuro`);
  ok('Tema claro/oscuro', 'atributo data-theme conmutado');
}

async function cierreSesion() {
  await logout();
  ok('Cierre de sesion', 'sessionStorage limpio');
}

/* ----------------------------------------------------------------- main */

(async () => {
  const exec = process.env.E2E_EXEC;
  browser = await puppeteer.launch({
    ...(exec ? { executablePath: exec } : {}),
    headless: 'shell',
    args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none'],
  });
  page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 960 });

  console.log(`Suite E2E Serenity — frontend ${BASE}`);
  await step('Portada (arbol de foros)', portada);
  await step('Registro de cuenta nueva', registro);
  await step(`Login de ${ADMIN}`, loginAdmin);
  await step('Hilo con encuesta', hiloYEncuesta);
  await step('Marcadores', marcadores);
  await step('Escape en dialogos del hilo', escapeCierraPrefijos);
  await step('Centro de moderacion', moderacion);
  await step('Tema claro/oscuro', tema);
  await step('Cierre de sesion', cierreSesion);

  const failed = results.filter((r) => !r.pass);
  console.log(`\nResultado: ${results.length - failed.length}/${results.length} pasos correctos`);
  if (failed.length > 0) {
    console.log('Pasos con fallo:');
    for (const f of failed) console.log(`  - ${f.name}: ${f.detail}`);
  }
  await browser.close();
  process.exit(failed.length > 0 ? 1 : 0);
})().catch(async (err) => {
  console.error(`No se pudo arrancar la suite: ${err.message}`);
  if (browser) await browser.close().catch(() => {});
  process.exit(2);
});
