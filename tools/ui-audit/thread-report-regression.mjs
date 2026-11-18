// Denuncias y acciones de invitado simuladas: no se escribe en el foro.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_THREAD_WIDTHS ?? '1366,390').split(',').map(Number);
const font = Number(process.env.SERENITY_THREAD_FONT ?? 16);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(font) || font < 12) {
  throw new Error('Anchos o tamaño de letra inválidos');
}
const browser = await launch({ width: widths[0], height: 900 }, { defaultFontSize: font });
const page = await browser.newPage();
const errors = [], unexpectedWrites = [], held = new Set();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const respond = (request, status, body) => request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
const finish = async (request, status, body) => { held.delete(request); await respond(request, status, body); };
const gate = (label) => {
  let resolve;
  const promise = new Promise((done, reject) => {
    resolve = done; setTimeout(() => reject(new Error(`No llegó ${label}`)), 15000).unref();
  });
  return { promise, resolve };
};
const navigate = (path) => page.evaluate((destination) =>
  window.ng.getComponent(document.querySelector('app-root')).router.navigateByUrl(destination), path);
async function activate(tab, selector) {
  await tab.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await tab.keyboard.press('Enter');
}
async function fill(tab, selector, value) {
  await tab.$eval(selector, (element, text) => {
    element.value = text; element.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}
async function control(tab, selector) {
  const state = await tab.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
    return { left: rect.left, right: rect.right, width: rect.width, height: rect.height, viewport: innerWidth,
      border: parseFloat(style.borderTopWidth), icon: !!element.querySelector('app-icon svg'),
      label: element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent.trim() };
  });
  assert(state.left >= -1 && state.right <= state.viewport + 1 && state.width >= 24 && state.height >= 24
    && state.border >= 1 && state.icon && state.label, `Control recortado o sin contorno, icono o nombre: ${JSON.stringify(state)}`);
}
async function noOverflow(tab, selector) {
  const state = await tab.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect(), ranges = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(walker.currentNode);
      for (const line of range.getClientRects()) ranges.push({ left: line.left, right: line.right });
    }
    return { left: rect.left, right: rect.right, client: element.clientWidth, scroll: element.scrollWidth,
      page: document.documentElement.scrollWidth, viewport: innerWidth,
      clippedText: ranges.filter((range) => range.left < -1 || range.right > innerWidth + 1) };
  });
  assert(state.left >= -1 && state.right <= state.viewport + 1 && state.scroll <= state.client + 1
    && state.page <= state.viewport + 1 && state.clippedText.length === 0, `Desborde en ${selector}: ${JSON.stringify(state)}`);
}
async function reportButton(tab, id) {
  const trigger = `#post-menu-${id}`;
  if (await tab.$(trigger)) {
    await activate(tab, trigger);
    await tab.waitForSelector(`#post-${id} .post-menu [data-action="report"]`);
  }
  const selector = `#post-${id} [data-action="report"]`;
  await tab.waitForSelector(selector);
  return selector;
}
async function openReport(tab, id) {
  const selector = await reportButton(tab, id);
  await control(tab, selector); await activate(tab, selector);
  await tab.waitForSelector('app-report-dialog textarea');
  await tab.waitForFunction(() => document.activeElement?.matches('app-report-dialog textarea'));
}
async function clearFeedback() {
  for (const button of await page.$$('.feedback-outlet .card-close')) await button.click();
  await page.waitForFunction(() => document.querySelectorAll('.feedback-outlet .card').length === 0);
}

let fakeUser, waitReport, count = 0, data;
try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
  const source = await fetch(`${api}/api/threads/4?page=0&size=15`).then((response) => response.json());
  const sample = source.posts.items[0];
  const author = { ...sample.author, username: 'autora_de_prueba', role: 'MEMBER', staff: false };
  const post = (id) => ({ ...sample, id, publicKey: null, author, content: 'Mensaje simulado ' + id,
    authorSignature: null, reactions: [], reactionScore: 0, myReaction: null, thanksCount: 1, thankedByMe: false,
    pinned: false, quarantined: false, sensitiveContent: false, ignoredByViewer: false });
  data = { ...source, id: 4, author, poll: null, tags: [], locked: false, deleted: false, awaitingReview: false,
    posts: { ...source.posts, items: [post(9101), post(9102)], page: 0, totalElements: 2, totalPages: 1 } };
  const summary = { replies: 1, participants: 1, views: 0, reactions: 0, createdAt: data.createdAt,
    lastPostAt: data.createdAt, topPosters: [], popularPosts: [] };

  async function intercept(tab, guestWrites) {
    tab.on('pageerror', (error) => errors.push(error.message));
    await tab.setRequestInterception(true);
    tab.on('request', (request) => {
      const { pathname } = new URL(request.url()), method = request.method();
      if (method === 'GET' && pathname === '/api/auth/me' && !guestWrites) { void respond(request, 200, fakeUser); return; }
      if (method === 'GET' && pathname === '/api/threads/4') { void respond(request, 200, data); return; }
      if (method === 'GET' && pathname === '/api/threads/4/similar') { void respond(request, 200, []); return; }
      if (method === 'GET' && pathname === '/api/threads/4/summary') { void respond(request, 200, summary); return; }
      if (method === 'POST' && pathname === '/api/reports' && !guestWrites) {
        count++; held.add(request); waitReport?.resolve(request); return;
      }
      if (pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        if (guestWrites) guestWrites.push(`${method} ${pathname}`);
        else if (!['/api/presence/ping', '/api/notifications/stream-ticket', '/api/members/me/settings'].includes(pathname)) {
          unexpectedWrites.push(`${method} ${pathname}`);
        }
        void respond(request, 503, {}); return;
      }
      void request.continue().catch(() => {});
    });
  }
  await intercept(page, null);

  for (const width of widths) {
    await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
    for (const lang of ['es', 'en']) {
      count = 0;
      fakeUser = { ...session.user, id: 101, username: 'lectora_a', role: 'MEMBER', permissions: [], lang };
      await page.evaluate((saved) => sessionStorage.setItem('serenity.session', JSON.stringify(saved)),
        { token: session.token, user: fakeUser });
      await page.goto(base + '/t/4', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((language) => document.documentElement.lang === language, {}, lang);
      await page.waitForSelector('#post-9101 .like-btn'); await pause(250);
      await noOverflow(page, '#post-9101 .post-foot');
      for (const selector of ['.like-btn', '.thanks-btn', '.picker-btn', '.reply-btn']) await control(page, `#post-9101 ${selector}`);
      await openReport(page, 9101);
      await noOverflow(page, 'app-report-dialog .report-dialog');
      await fill(page, 'app-report-dialog textarea', 'Primera denuncia simulada');
      waitReport = gate('primera denuncia');
      await activate(page, 'app-report-dialog .btn-primary');
      const first = await waitReport.promise;
      await page.waitForFunction(() => document.querySelector('app-report-dialog textarea')?.readOnly);
      await page.keyboard.press('Enter');
      assert.equal(count, 1, 'El envío ocupado no debe duplicarse');
      assert((await page.$eval('.report-pending', (item) => item.textContent)).length > 10);
      await activate(page, 'app-report-dialog .btn-ghost');
      await page.waitForSelector('app-report-dialog', { hidden: true });
      await page.waitForFunction(() => document.activeElement?.id === 'post-menu-9101'
        || document.activeElement?.getAttribute('data-action') === 'report');
      const busyButton = await reportButton(page, 9101);
      await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-busy') === 'true', {}, busyButton);
      await activate(page, busyButton);
      assert.equal(await page.$('app-report-dialog'), null);
      assert.equal(count, 1);
      await page.keyboard.press('Escape');

      await openReport(page, 9102);
      await fill(page, 'app-report-dialog textarea', 'Segunda denuncia simulada');
      waitReport = gate('segunda denuncia');
      await activate(page, 'app-report-dialog .btn-primary');
      const second = await waitReport.promise;
      assert.equal(count, 2, 'Otro mensaje debe poder denunciarse sin esperar');
      await finish(first, 201, { id: 1 }); await pause(250);
      assert(await page.$('app-report-dialog textarea'), 'La primera respuesta no debe cerrar el diálogo nuevo');
      assert.equal(await page.$$('.feedback-outlet .card').then((items) => items.length), 0);
      const failure = lang === 'es' ? 'Error simulado. Inténtalo de nuevo.' : 'Simulated error. Please try again.';
      await finish(second, 503, { detail: failure });
      await page.waitForFunction(() => document.querySelector('app-report-dialog textarea')?.readOnly === false);
      assert.equal(await page.$eval('app-report-dialog textarea', (input) => input.value), 'Segunda denuncia simulada');
      const alert = await page.$eval('app-report-dialog .report-error', (item) => ({
        id: item.id, role: item.getAttribute('role'), text: item.textContent.trim(),
      }));
      assert.equal(alert.role, 'alert'); assert.equal(alert.text, failure);
      assert.equal(await page.$eval('app-report-dialog textarea', (input) => input.getAttribute('aria-describedby')), alert.id);
      assert.equal(await page.$$('.feedback-outlet .card').then((items) => items.length), 0);
      assert(await page.$eval('app-report-dialog .btn-primary', (button) => button === document.activeElement));
      waitReport = gate('reintento de denuncia');
      await activate(page, 'app-report-dialog .btn-primary');
      assert.equal(await page.$('app-report-dialog .report-error'), null);
      await finish(await waitReport.promise, 201, { id: 2 });
      await page.waitForSelector('app-report-dialog', { hidden: true });
      await page.waitForFunction(() => document.querySelectorAll('.feedback-outlet .card--info').length === 2);
      const notices = await page.$$eval('.feedback-outlet .card-message', (items) => items.map((item) => item.textContent.trim()));
      assert(notices.some((message) => message.includes(lang === 'es' ? 'denuncia anterior' : 'earlier report')));
      await clearFeedback();

      // Volver a la página no duplica una escritura todavía en curso.
      await openReport(page, 9101);
      await fill(page, 'app-report-dialog textarea', 'Denuncia pendiente al navegar');
      waitReport = gate('denuncia al navegar');
      await activate(page, 'app-report-dialog .btn-primary');
      const navigating = await waitReport.promise;
      await navigate('/'); await page.waitForSelector('app-home');
      await navigate('/t/4'); await page.waitForSelector('#post-9101 .like-btn');
      const locked = await reportButton(page, 9101);
      await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-busy') === 'true', {}, locked);
      await activate(page, locked); assert.equal(await page.$('app-report-dialog'), null);
      await page.keyboard.press('Escape');
      await finish(navigating, 201, { id: 3 }); await pause(250);
      assert.equal(await page.$$('.feedback-outlet .card').then((items) => items.length), 0);

      // Cambiar de cuenta invalida el diálogo y no muestra la respuesta anterior.
      await openReport(page, 9101);
      await fill(page, 'app-report-dialog textarea', 'Denuncia de la cuenta anterior');
      waitReport = gate('denuncia de la cuenta anterior');
      await activate(page, 'app-report-dialog .btn-primary');
      const oldSession = await waitReport.promise;
      fakeUser = { ...fakeUser, id: 102, username: 'lectora_b' };
      const visible = await page.evaluate(({ user, token }) => {
        const component = window.ng.getComponent(document.querySelector('app-thread'));
        component.auth.applyResponse({ user, token });
        return component.reportingPostId();
      }, { user: fakeUser, token: session.token });
      assert.equal(visible, null);
      await page.waitForSelector('app-report-dialog', { hidden: true });
      await openReport(page, 9102);
      await finish(oldSession, 201, { id: 4 }); await pause(250);
      assert(await page.$('app-report-dialog textarea'), 'La cuenta nueva conserva su propio diálogo');
      assert.equal(await page.$$('.feedback-outlet .card').then((items) => items.length), 0);
      await activate(page, 'app-report-dialog .btn-ghost');
      console.log(`hilo ${width}px / ${font}px / ${lang}: denuncias, sesiones, navegación, controles y foco OK`);
    }
  }

  const guest = await browser.newPage(), guestWrites = [];
  await spanish(guest); await intercept(guest, guestWrites);
  for (const width of widths) {
    await guest.setViewport({ width, height: width <= 600 ? 844 : 900 });
    const path = '/t/4?page=0#post-9101';
    for (const action of ['.like-btn', '.thanks-btn', '.picker-btn', '.reply-btn', 'report']) {
      await guest.goto(base + path, { waitUntil: 'domcontentloaded' });
      await guest.waitForSelector('#post-9101 .like-btn'); await pause(250);
      await noOverflow(guest, '#post-9101 .post-foot');
      const selector = action === 'report' ? await reportButton(guest, 9101) : `#post-9101 ${action}`;
      await control(guest, selector); await activate(guest, selector);
      await guest.waitForFunction(() => location.pathname === '/login');
      assert.equal(await guest.evaluate(() => new URLSearchParams(location.search).get('returnUrl')), path);
      assert.equal(await guest.$$('.feedback-outlet .card').then((items) => items.length), 0);
    }
    console.log(`hilo público ${width}px / ${font}px: acciones visibles y acceso silencioso OK`);
  }
  assert.deepEqual(guestWrites, [], 'Un visitante no debe enviar acciones privadas');
  await guest.close();
  assert.deepEqual(unexpectedWrites, [], 'Las escrituras ajenas a la prueba deben quedar bloqueadas');
  assert.deepEqual(errors, [], 'No debe haber errores JavaScript');
} finally {
  for (const request of held) await finish(request, 503, {});
  await browser.close();
}
