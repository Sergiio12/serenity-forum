// Los datos, permisos y mutaciones de las colas son simulados en Chromium.
// La sesión inicial es de demo; después de entrar se bloquean todas las escrituras API.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_MODERATION_WIDTHS ?? '1366,390').split(',').map(Number);
const font = Number(process.env.SERENITY_QUEUE_FONT ?? 16);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(font) || font < 12) {
  throw new Error('Anchos o tamaño de letra inválidos');
}
const browser = await launch({ width: widths[0], height: 900 }, { defaultFontSize: font });
const page = await browser.newPage();
const errors = [];
const unexpectedWrites = [];
page.on('pageerror', (error) => errors.push(error.message));
const reply = (request, status, body) => request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const grants = ['moderation.reports', 'moderation.bans', 'moderation.warnings', 'moderation.isolation'];
const warning = (reason) => ({ id: 6, username: 'persona_demo', issuedByUsername: 'equipo', reason,
  points: 1, createdAt: '2026-01-01T00:00:00Z' });
const report = (reason) => ({ id: 1, postId: 11, threadId: 8, threadTitle: 'Caso simulado',
  reporterUsername: 'persona_demo', reason, category: 'RULE_BREAK', status: 'OPEN', resolutionNote: null,
  handledByUsername: null, createdAt: '2026-01-01T00:00:00Z', handledAt: null,
  content: { authorUsername: 'otra_persona', excerpt: 'extracto sensible simulado', sensitive: true, createdAt: '2026-01-01T00:00:00Z' } });
const pageOf = (items) => ({ items, page: 0, size: 15, totalElements: items.length, totalPages: items.length ? 1 : 0 });
let fakeUser;
let account = 'A';
let reportMode = 'normal';
let warningMode = 'normal';
let reportReads = 0;
let reportPosts = 0;
let heldRead, heldWarning, heldPost;
let onRead, onWarning, onPost;
const gates = () => {
  const gate = {};
  gate.promise = new Promise((resolve) => { gate.resolve = resolve; });
  return gate;
};

async function navigate(url) {
  await page.evaluate((path) => window.ng.getComponent(document.querySelector('app-root')).router.navigateByUrl(path), url);
}
async function applyAccount(user, token) {
  fakeUser = user;
  return page.evaluate(({ next, bearer }) => {
    const component = window.ng.getComponent(document.querySelector('app-moderation'));
    component.auth.applyResponse({ token: bearer, user: next });
    return { visibleImmediately: component.canShowQueue('reports'), epoch: component.auth.sessionEpoch() };
  }, { next: user, bearer: token });
}
async function changePermissions(user) {
  fakeUser = user;
  return page.evaluate((next) => {
    const component = window.ng.getComponent(document.querySelector('app-moderation'));
    component.auth.updateUser(next);
    return component.canShowQueue('reports');
  }, user);
}
async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function checkControl(selector) {
  const result = await page.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect();
    return { width: rect.width, height: rect.height, left: rect.left, right: rect.right,
      border: parseFloat(getComputedStyle(element).borderTopWidth), icon: !!element.querySelector('app-icon svg') };
  });
  assert(result.width >= 24 && result.height >= 24 && result.left >= -1 && result.right <= widthNow() + 1
    && result.border >= 1 && result.icon, `Control recortado o sin icono/contorno: ${JSON.stringify(result)}`);
}
let currentWidth = widths[0];
const widthNow = () => currentWidth;
async function noOverflow() {
  const result = await page.evaluate(() => ({ viewport: innerWidth, width: document.documentElement.scrollWidth }));
  assert(result.width <= result.viewport + 1, `Desborde horizontal: ${JSON.stringify(result)}`);
}

try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
  fakeUser = session.user;
  await page.evaluateOnNewDocument(() => {
    const write = Storage.prototype.setItem;
    window.__queueStorageWrites = [];
    Storage.prototype.setItem = function (key, value) {
      window.__queueStorageWrites.push([key, String(value)]);
      return write.call(this, key, value);
    };
  });
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.pathname === '/api/auth/me') { void reply(request, 200, fakeUser); return; }
    if (request.method() === 'GET' && url.pathname === '/api/reports') {
      reportReads++;
      if (reportMode === 'fail') { reportMode = 'normal'; void reply(request, 503, { detail: 'Fallo simulado' }); return; }
      if (reportMode === 'hold') { heldRead = request; onRead?.(); return; }
      if (reportMode === 'watch') { reportMode = 'normal'; onRead?.(); }
      void reply(request, 200, pageOf([report(account === 'A' ? 'Razón privada anterior' : 'Razón actual simulada')])); return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/bans') { void reply(request, 200, pageOf([])); return; }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/warnings') {
      if (warningMode === 'hold') { heldWarning = request; onWarning?.(); return; }
      void reply(request, 200, [warning('Aviso anterior simulado')]); return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/quarantine') { void reply(request, 200, []); return; }
    if (request.method() === 'POST' && url.pathname === '/api/reports/1/resolve') {
      reportPosts++; heldPost = request; onPost?.(); return;
    }
    if (url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
      if (!['/api/presence/ping', '/api/notifications/stream-ticket', '/api/members/me/settings'].includes(url.pathname)) {
        unexpectedWrites.push(`${request.method()} ${url.pathname}`);
      }
      void reply(request, 503, {}); return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) {
    currentWidth = width;
    await page.setViewport({ width, height: width < 500 ? 844 : 900 });
    for (const lang of ['es', 'en']) {
      account = 'A'; reportMode = 'normal'; warningMode = 'normal';
      fakeUser = { ...session.user, username: 'turno_anterior', role: 'STAFF', permissions: grants, lang };
      await page.evaluate((saved) => sessionStorage.setItem('serenity.session', JSON.stringify(saved)), { token: session.token, user: fakeUser });
      await page.goto(base + '/moderacion?pestana=denuncias', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.report-card .resolution input');
      await page.waitForFunction((language) => document.documentElement.lang === language, {}, lang);
      await page.$eval('.report-card .resolution input', (input) => { input.value = 'borrador_privado'; input.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.$eval('.report-card .pick', (input) => input.click());
      await activate('.report-card .reveal-report');
      assert((await page.$eval('.report-card', (node) => node.textContent)).includes('extracto sensible simulado'));
      await activate('.report-card .resolution button.btn-primary');
      await page.waitForSelector('.confirm-dialog');
      account = 'B';
      const nextUser = { ...fakeUser, username: 'turno_actual' };
      const snapshot = await applyAccount(nextUser, session.token);
      assert.equal(snapshot.visibleImmediately, false, 'No debe verse el ámbito anterior antes del efecto');
      await page.waitForSelector('.confirm-dialog', { hidden: true });
      await page.waitForFunction(() => document.querySelector('.report-card')?.textContent.includes('Razón actual simulada'));
      assert.equal(reportPosts, 0, 'Una confirmación anterior no puede enviar el POST');
      assert.equal(await page.$eval('.report-card .resolution input', (input) => input.value), '');
      assert.equal(await page.$eval('.report-card .pick', (input) => input.checked), false);
      assert(!(await page.$eval('.report-card', (node) => node.textContent)).includes('extracto sensible simulado'));

      // Leaving and returning must not cancel or duplicate the already-sent request.
      const post = gates(); onPost = post.resolve;
      await activate('.report-card .resolution button.btn-primary');
      await page.waitForSelector('.confirm-dialog');
      await activate('.confirm-actions button:last-child');
      await post.promise;
      const sent = reportPosts;
      await navigate('/');
      await page.waitForSelector('app-moderation', { hidden: true });
      await navigate('/moderacion?pestana=denuncias');
      await page.waitForSelector('.report-card .resolution button.btn-primary');
      const resolveButton = '.report-card .resolution button.btn-primary';
      await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-busy') === 'true', {}, resolveButton);
      await activate(resolveButton);
      assert.equal(reportPosts, sent, 'El POST pendiente debe impedir el duplicado');
      const before = reportReads;
      const refreshed = gates(); onRead = refreshed.resolve; reportMode = 'watch';
      await reply(heldPost, 200, { ...report('respuesta anterior'), status: 'RESOLVED' }); heldPost = null;
      await refreshed.promise;
      await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-busy') !== 'true', {}, resolveButton);
      assert(reportReads > before, 'La nueva vista debe consultar el resultado al servidor');
      assert(!(await page.$eval('body', (node) => node.textContent)).includes(lang === 'es' ? 'Denuncia resuelta.' : 'Report resolved.'));

      // A slow retry remains focused, visibly busy and cannot be sent twice.
      reportMode = 'fail';
      await activate('.console-main > .filter-row .chip:nth-of-type(2)');
      await page.waitForSelector('app-load-error button');
      reportMode = 'hold';
      const read = gates(); onRead = read.resolve;
      await activate('app-load-error button');
      await read.promise;
      await page.waitForFunction(() => document.querySelector('app-load-error button')?.getAttribute('aria-busy') === 'true');
      const beforeRetry = reportReads;
      await page.keyboard.press('Enter');
      assert.equal(reportReads, beforeRetry, 'El reintento ocupado no se duplica');
      assert(await page.$eval('app-load-error button', (button) => document.activeElement === button && !button.disabled));
      await checkControl('app-load-error button'); await noOverflow();
      reportMode = 'normal';
      await reply(heldRead, 200, pageOf([report('Razón actual simulada')])); heldRead = null;
      await page.waitForSelector('app-load-error', { hidden: true });
      await page.waitForFunction(() => document.activeElement && document.activeElement !== document.body);

      // Warnings have an independent permission while the sanctions tab stays open.
      await changePermissions({ ...fakeUser, permissions: ['moderation.bans', 'moderation.warnings', 'moderation.isolation'] });
      await page.waitForSelector('.console-side a[href*="pestana=sanciones"]');
      await page.$eval('.console-side a[href*="pestana=sanciones"]', (link) => link.click());
      await page.waitForSelector('.warn-panel');
      await page.waitForFunction(() => document.querySelector('.warn-panel')?.textContent.includes('Aviso anterior simulado'));
      await changePermissions({ ...fakeUser, permissions: ['moderation.bans', 'moderation.isolation'] });
      await page.waitForSelector('.warn-panel', { hidden: true });
      warningMode = 'hold';
      const warningGate = gates(); onWarning = warningGate.resolve;
      await changePermissions({ ...fakeUser, permissions: ['moderation.bans', 'moderation.warnings', 'moderation.isolation'] });
      await warningGate.promise;
      assert(!(await page.$eval('body', (node) => node.textContent)).includes('Aviso anterior simulado'));
      warningMode = 'normal';
      await reply(heldWarning, 200, [warning('Aviso nuevo simulado')]); heldWarning = null;
      await page.waitForFunction(() => document.querySelector('.warn-panel')?.textContent.includes('Aviso nuevo simulado'));
      await noOverflow();
      const stored = await page.evaluate(() => window.__queueStorageWrites ?? []);
      assert(!stored.some(([, value]) => value.includes('borrador_privado') || value.includes('extracto sensible simulado')),
        'Los borradores y extractos no se guardan en Storage');
      reportPosts = 0;
    }
    console.log(`${width}px/${font}px: sesión, permisos, POST pendiente, reintento, foco y reflujo en ES/EN OK`);
  }
  assert.deepEqual(unexpectedWrites, [], 'No se envían escrituras de moderación reales');
  assert.deepEqual(errors, [], 'Sin errores JavaScript');
} finally {
  await browser.close();
}
