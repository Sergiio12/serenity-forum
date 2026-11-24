// Simula lecturas y escrituras: nunca modifica los hilos del foro real.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_THREAD_MOD_WIDTHS ?? '1366,390').split(',').map(Number);
const font = Number(process.env.SERENITY_THREAD_MOD_FONT ?? 16);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(font) || font < 12) {
  throw new Error('Anchos o tamaño de letra inválidos');
}
const browser = await launch({ width: widths[0], height: 900 }, { defaultFontSize: font });
const page = await browser.newPage();
const errors = [], unexpected = [], held = new Set();
const gates = new Map(), counts = { rename: 0, flags: 0, spam: 0, delete: 0, reads: 0 };
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const respond = (request, status, body) => request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
const finish = async (request, status, body) => { held.delete(request); await respond(request, status, body); };
function gate(name) {
  let resolve;
  const promise = new Promise((done, reject) => {
    resolve = done; setTimeout(() => reject(new Error(`No llegó ${name}`)), 15000).unref();
  });
  gates.set(name, resolve);
  return promise;
}
function hold(name, request) {
  held.add(request);
  const resolve = gates.get(name); gates.delete(name);
  if (resolve) resolve(request); else unexpected.push(`${request.method()} ${request.url()}`);
}
async function navigate(path) {
  await page.evaluate((destination) => window.ng.getComponent(document.querySelector('app-root')).router.navigateByUrl(destination), path);
}
async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function fill(selector, value) {
  await page.$eval(selector, (element, text) => {
    element.focus(); element.value = text; element.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}
async function pick(id) {
  await page.$eval(`#mod-pick-${id}`, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Space');
}
async function control(selector) {
  const value = await page.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
    return { left: rect.left, right: rect.right, width: rect.width, height: rect.height, viewport: innerWidth,
      border: parseFloat(style.borderTopWidth), icon: !!element.querySelector('app-icon svg'),
      label: element.getAttribute('aria-label') || element.textContent.trim() };
  });
  assert(value.left >= -1 && value.right <= value.viewport + 1 && value.width >= 24 && value.height >= 24
    && value.border >= 1 && value.icon && value.label, `Control incompleto o recortado: ${selector} ${JSON.stringify(value)}`);
}
async function reachableShortBar() {
  const bar = await page.$eval('.inline-mod-bar', (element) => {
    const rect = element.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, height: innerHeight, client: element.clientHeight, scroll: element.scrollHeight };
  });
  assert(bar.top >= -1 && bar.bottom <= bar.height + 1, `Barra fuera de una ventana baja: ${JSON.stringify(bar)}`);
  const buttons = await page.$$('.inline-mod-bar button');
  assert(buttons.length >= 3);
  for (const button of buttons) {
    await button.evaluate((element) => element.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    const value = await button.evaluate((element) => {
      const rect = element.getBoundingClientRect(), hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return { text: element.textContent.trim(), top: rect.top, bottom: rect.bottom, height: innerHeight,
        reachable: !!hit && element.contains(hit), hit: hit?.outerHTML.slice(0, 80) };
    });
    assert(value.reachable && value.top >= -1 && value.bottom <= value.height + 1,
      `Acción inaccesible en ventana baja: ${JSON.stringify(value)}`);
  }
}
async function reachableMenu() {
  const items = await page.$$('.post-menu [role="menuitem"]');
  assert(items.length > 0, 'El menú debe ofrecer acciones');
  for (const item of items) {
    await item.evaluate((button) => button.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    const value = await item.evaluate((button) => {
      const rect = button.getBoundingClientRect(), style = getComputedStyle(button);
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return { action: button.dataset.action, top: rect.top, bottom: rect.bottom, height: innerHeight,
        hit: hit?.outerHTML.slice(0, 100), reachable: !!hit && button.contains(hit),
        border: parseFloat(style.borderTopWidth), icon: !!button.querySelector('app-icon svg'), label: button.textContent.trim() };
    });
    assert(value.reachable && value.top >= -1 && value.bottom <= value.height + 1
      && value.border >= 1 && value.icon && value.label, `Acción del menú tapada o inaccesible: ${JSON.stringify(value)}`);
  }
}
async function noOverflow(selector) {
  const value = await page.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect();
    const outliers = Array.from(element.querySelectorAll('*')).map((child) => ({ child, rect: child.getBoundingClientRect() }))
      .filter(({ child, rect: box }) => box.width > 0 && getComputedStyle(child).visibility !== 'hidden'
        && (box.left < -1 || box.right > innerWidth + 1))
      .map(({ child, rect: box }) => ({ node: child.tagName, class: child.className?.toString(), left: box.left, right: box.right }));
    const lines = [], walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(walker.currentNode);
      for (const box of range.getClientRects()) if (box.left < -1 || box.right > innerWidth + 1) lines.push({ left: box.left, right: box.right });
    }
    return { left: rect.left, right: rect.right, viewport: innerWidth, page: document.documentElement.scrollWidth, outliers, lines };
  });
  assert(value.left >= -1 && value.right <= value.viewport + 1 && value.page <= value.viewport + 1
    && !value.outliers.length && !value.lines.length, `Desborde ${selector}: ${JSON.stringify(value)}`);
}
async function confirmAction() {
  await page.waitForSelector('.confirm-dialog');
  await page.waitForFunction(() => document.querySelector('.confirm-dialog')?.contains(document.activeElement));
  await activate('.confirm-actions button:last-child');
  await page.waitForSelector('.confirm-dialog', { hidden: true });
}

let fakeUser, source, categories, state, categoryMode;
try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
  source = await fetch(`${api}/api/threads/4?page=0&size=15`).then((response) => response.json());
  categories = await fetch(`${api}/api/categories`).then((response) => response.json());
  assert(source.posts.items.length && categories.length, 'Faltan datos de demostración');
  const sample = source.posts.items[0];
  const author = { ...sample.author, username: 'autora_simulada', role: 'MEMBER', staff: false };
  const post = (id) => ({ ...sample, id, publicKey: null, author, content: `Mensaje simulado ${id}`,
    authorSignature: null, pinned: false, quarantined: false, sensitiveContent: false, ignoredByViewer: false });
  const detail = (id) => ({ ...source, id, publicKey: null, title: state.title, author, sticky: state.sticky,
    locked: false, deleted: false, poll: null, tags: [], awaitingReview: false,
    posts: { ...source.posts, items: [post(id === 4 ? 9101 : 9201), post(id === 4 ? 9102 : 9202)],
      page: 0, size: 15, totalElements: 2, totalPages: 1 } });
  const summary = { replies: 1, participants: 1, views: 0, reactions: 0, createdAt: source.createdAt,
    lastPostAt: source.createdAt, topPosters: [], popularPosts: [] };
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url()), path = url.pathname, method = request.method();
    if (method === 'GET' && path === '/api/auth/me') { void respond(request, 200, fakeUser); return; }
    if (method === 'GET' && /^\/api\/threads\/(4|5)$/.test(path)) {
      counts.reads++; void respond(request, 200, detail(Number(path.split('/').pop()))); return;
    }
    if (method === 'GET' && /^\/api\/threads\/(4|5)\/similar$/.test(path)) { void respond(request, 200, []); return; }
    if (method === 'GET' && /^\/api\/threads\/(4|5)\/summary$/.test(path)) { void respond(request, 200, summary); return; }
    if (method === 'GET' && path === '/api/categories') {
      if (categoryMode === 'fail') { void respond(request, 503, {}); return; }
      if (categoryMode === 'hold') { hold('categories', request); return; }
      void respond(request, 200, categories); return;
    }
    if (method === 'POST' && path === '/api/threads/4/rename') { counts.rename++; hold('rename', request); return; }
    if (method === 'POST' && path === '/api/threads/4/moderate') { counts.flags++; hold('flags', request); return; }
    if (method === 'POST' && /^\/api\/posts\/91\d\d\/spam$/.test(path)) {
      counts.spam++; hold(`spam-${path.split('/')[3]}`, request); return;
    }
    if (method === 'DELETE' && (/^\/api\/posts\//.test(path) || /^\/api\/threads\//.test(path))) {
      counts.delete++; hold('delete', request); return;
    }
    if (path.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      if (!['/api/presence/ping', '/api/notifications/stream-ticket', '/api/members/me/settings'].includes(path)) {
        unexpected.push(`${method} ${path}`);
      }
      void respond(request, 503, {}); return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) {
    await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
    for (const lang of ['es', 'en']) {
      Object.assign(counts, { rename: 0, flags: 0, spam: 0, delete: 0, reads: 0 });
      state = { title: 'Hilo simulado y sereno', sticky: false }; categoryMode = 'fail';
      fakeUser = { ...session.user, id: 101, username: 'moderadora_delegada', role: 'MEMBER', permissions: ['moderation.posts'], lang };
      await page.evaluate((saved) => sessionStorage.setItem('serenity.session', JSON.stringify(saved)), { token: session.token, user: fakeUser });
      await page.goto(base + '/t/4', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((language) => document.documentElement.lang === language, {}, lang);
      await page.waitForSelector('#thread-manage'); await activate('#thread-manage');
      await page.waitForSelector('.staff-panel [role="alert"]'); await pause(250);
      await noOverflow('.mod-strip'); await noOverflow('.staff-panel');
      for (const selector of ['.mod-strip-btn:first-of-type', '#thread-manage', '#thread-remove',
        '.staff-panel [data-action="retry-boards"]', '.staff-panel .staff-field:first-child button']) await control(selector);

      // Error recuperable sin perder el foco del teclado.
      const categoryGate = gate('categories'); categoryMode = 'hold';
      await activate('[data-action="retry-boards"]'); const retry = await categoryGate;
      await page.waitForFunction(() => document.querySelector('[data-action="retry-boards"]')?.getAttribute('aria-busy') === 'true');
      assert(await page.$eval('[data-action="retry-boards"]', (button) => button === document.activeElement));
      categoryMode = 'ok'; await finish(retry, 200, categories);
      await page.waitForFunction(() => document.activeElement?.id === 'thread-move-target');
      assert.equal(await page.$eval('#thread-move-target', (select) => select.value), source.categorySlug,
        'El selector debe mostrar el foro actual, no la primera opción');
      assert(await page.$eval('.staff-field:last-child button', (button) => button.disabled));
      await noOverflow('.staff-panel'); await control('.staff-field:last-child button');
      await fill('#thread-rename', 'Un primer borrador'); await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.activeElement?.id === 'thread-manage');
      assert.equal(await page.$('.staff-panel'), null);

      // El renombrado ocupado no duplica; un borrador posterior no se cierra ni se pierde.
      await activate('#thread-manage'); await fill('#thread-rename', 'Título enviado');
      const renameGate = gate('rename'); await activate('.staff-field:first-child button'); const rename = await renameGate;
      await page.waitForFunction(() => document.querySelector('.staff-field:first-child button')?.getAttribute('aria-busy') === 'true');
      await page.keyboard.press('Enter'); assert.equal(counts.rename, 1);
      await fill('#thread-rename', 'Borrador posterior');
      state.title = 'Título enviado'; await finish(rename, 200, detail(4));
      await page.waitForFunction(() => document.querySelector('.page-title h1')?.textContent.includes('Título enviado'));
      assert.equal(await page.$eval('#thread-rename', (input) => input.value), 'Borrador posterior');
      await activate('#thread-manage');

      // Las capas de acciones deben quedar sobre la barra de selección, incluso durante la entrada del mensaje.
      await pick(9101); await page.waitForSelector('.inline-mod-bar'); await activate('#thread-manage');
      await pause(250); await noOverflow('.inline-mod-bar');
      for (const selector of ['#thread-batch-spam', '#thread-batch-delete', '.inline-mod-clear']) await control(selector);
      // En una ventana muy baja la barra debe desplazarse sin sacar acciones de la pantalla.
      await page.setViewport({ width, height: 240 }); await reachableShortBar();
      await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
      const compact = !!await page.$('#post-9101 .actions-trigger');
      if (compact) {
        await page.$eval('#post-9101', (post) => {
          const name = getComputedStyle(post).animationName;
          post.style.animation = 'none'; void post.offsetWidth;
          post.style.animation = `${name} 5s linear -4s backwards`;
        });
        await activate('#post-9101 .actions-trigger'); await page.waitForSelector('.post-menu');
        await page.waitForFunction(() => document.querySelector('.post-menu')?.contains(document.activeElement));
        const box = await page.$eval('.post-menu', (menu) => {
          const rect = menu.getBoundingClientRect(), dock = document.querySelector('.mobile-dock').getBoundingClientRect();
          return { position: getComputedStyle(menu).position, left: rect.left, right: rect.right,
            bottom: rect.bottom, width: innerWidth, height: innerHeight, dock: dock.height };
        });
        if (box.position === 'fixed') {
          assert(Math.abs(box.left) < 1 && Math.abs(box.right - box.width) < 1
            && Math.abs(box.bottom - (box.height - box.dock)) < 2,
          `El menú debe anclarse a la ventana y no al mensaje animado: ${JSON.stringify(box)}`);
        }
        await reachableMenu();
        await page.keyboard.press('Escape'); await page.waitForSelector('.post-menu', { hidden: true });
        assert(await page.$('.staff-panel')); assert(await page.$eval('#mod-pick-9101', (input) => input.checked));
        await page.$eval('#post-9101', (post) => post.style.removeProperty('animation'));
      }
      await activate('#post-9101 .picker-btn'); await page.waitForSelector('.picker');
      await page.keyboard.press('Escape'); await page.waitForSelector('.picker', { hidden: true });
      assert(await page.$('.staff-panel')); assert(await page.$eval('#mod-pick-9101', (input) => input.checked));

      // La denuncia también se cierra sin descartar el trabajo que queda detrás.
      if (compact) { await activate('#post-9101 .actions-trigger'); await page.waitForSelector('.post-menu'); }
      await activate(`#post-9101 ${compact ? '.post-menu' : '.actions-direct'} [data-action="report"]`);
      await page.waitForSelector('.report-dialog');
      await page.waitForFunction(() => document.querySelector('.report-dialog')?.contains(document.activeElement));
      await page.keyboard.press('Escape'); await page.waitForSelector('.report-dialog', { hidden: true });
      assert(await page.$('.staff-panel')); assert(await page.$eval('#mod-pick-9101', (input) => input.checked));

      // Escape solo cierra la confirmación, no la selección ni el panel subyacente.
      await activate('#thread-batch-spam'); await page.waitForSelector('.confirm-dialog');
      await page.waitForFunction(() => document.querySelector('.confirm-dialog')?.contains(document.activeElement));
      const labels = await page.$$eval('.confirm-actions button', (buttons) => buttons.map((button) => button.textContent.trim()));
      assert.equal(labels[0], lang === 'es' ? 'Cancelar' : 'Cancel');
      await page.keyboard.press('Escape'); await page.waitForSelector('.confirm-dialog', { hidden: true });
      assert(await page.$('.staff-panel')); assert(await page.$eval('#mod-pick-9101', (input) => input.checked));
      // El siguiente Escape cierra el panel, no la selección, aunque Angular quite el panel en ese mismo evento.
      await page.keyboard.press('Escape'); await page.waitForSelector('.staff-panel', { hidden: true });
      assert(await page.$eval('#mod-pick-9101', (input) => input.checked));
      await activate('#thread-manage'); await page.waitForSelector('.staff-panel');

      // Revocar el permiso oculta la pregunta de inmediato y no envía el DELETE.
      await activate('#thread-batch-delete'); await page.waitForSelector('.confirm-dialog');
      fakeUser = { ...fakeUser, permissions: [] };
      const current = await page.evaluate((user) => {
        const component = window.ng.getComponent(document.querySelector('app-thread'));
        component.auth.updateUser(user); return component.confirm.current();
      }, fakeUser);
      assert.equal(current, null); await page.waitForSelector('.confirm-dialog', { hidden: true });
      assert.equal(counts.delete, 0);
      fakeUser = { ...fakeUser, permissions: ['moderation.posts'] };
      await page.evaluate((user) => window.ng.getComponent(document.querySelector('app-thread')).auth.updateUser(user), fakeUser);
      await page.waitForSelector('#thread-manage');
      await page.waitForFunction(() => !document.querySelector('#mod-pick-9101')?.checked);

      // Un lote sigue bloqueado si se abandona y se reabre el hilo; su resultado provoca una lectura nueva.
      await pick(9101); const spamGate = gate('spam-9101');
      await activate('#thread-batch-spam'); await confirmAction(); const pending = await spamGate;
      await page.waitForFunction(() => document.querySelector('#thread-batch-spam')?.getAttribute('aria-busy') === 'true');
      await activate('#thread-remove'); assert.equal(await page.$('.confirm-dialog'), null);
      await navigate('/t/5'); await page.waitForSelector('#mod-pick-9201');
      await navigate('/t/4'); await page.waitForSelector('#mod-pick-9101'); await pick(9102);
      await page.waitForFunction(() => document.querySelector('#thread-batch-spam')?.getAttribute('aria-busy') === 'true');
      await activate('#thread-batch-spam'); assert.equal(counts.spam, 1);
      const reads = counts.reads;
      const reread = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/threads/4'
        && response.request().method() === 'GET');
      await finish(pending, 200, {}); await reread;
      await page.waitForSelector('#mod-pick-9102');
      await page.waitForFunction(() => document.querySelector('#thread-batch-spam')?.getAttribute('aria-busy') !== 'true');
      assert(counts.reads > reads, 'El resultado anterior debe provocar otra lectura');
      assert(await page.$eval('#mod-pick-9102', (input) => input.checked));
      assert.equal(new URL(page.url()).pathname, '/t/4');

      // Un fallo parcial conserva el mensaje fallido y devuelve el foco al botón para reintentar.
      await pick(9101);
      const firstGate = gate('spam-9101'), secondGate = gate('spam-9102');
      await activate('#thread-batch-spam'); await confirmAction();
      const [first, second] = await Promise.all([firstGate, secondGate]);
      await page.waitForFunction(() => document.activeElement?.id === 'thread-batch-spam');
      await finish(first, 200, {}); await finish(second, 503, {});
      await page.waitForFunction(() => document.querySelector('#mod-pick-9101')?.checked === false
        && document.querySelector('#mod-pick-9102')?.checked === true
        && document.querySelector('#thread-batch-spam')?.getAttribute('aria-busy') !== 'true');
      await page.waitForFunction(() => document.activeElement?.id === 'thread-batch-spam');
      await noOverflow('.inline-mod-bar');
      assert.equal(counts.spam, 3); assert.equal(counts.delete, 0); assert.equal(counts.flags, 0);
      assert.deepEqual(unexpected, []); assert.deepEqual(errors, []);
      console.log(`✓ Moderación de hilo ${width}px / ${font}px / ${lang}: permisos, foco, reintentos, sesiones y reflujo`);
    }
  }
} finally {
  for (const request of held) await respond(request, 503, {});
  await browser.close();
}
