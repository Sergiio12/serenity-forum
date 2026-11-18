// Interacciones simuladas: nunca escribe en el foro real.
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
const requests = new Map(), counts = { reaction: 0, thanks: 0, reply: 0 };
const respond = (request, status, body) => request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
const finish = async (request, status, body) => { held.delete(request); await respond(request, status, body); };
const gate = (kind, label = kind) => {
  let resolve;
  const promise = new Promise((done, reject) => {
    resolve = done; setTimeout(() => reject(new Error(`No llegó ${label}`)), 15000).unref();
  });
  requests.set(kind, resolve);
  return promise;
};
const navigate = (path) => page.evaluate((destination) =>
  window.ng.getComponent(document.querySelector('app-root')).router.navigateByUrl(destination), path);
async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function fill(selector, value) {
  await page.$eval(selector, (element, text) => {
    element.scrollIntoView({ block: 'center' }); element.focus();
    element.value = text; element.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}
async function control(selector) {
  const result = await page.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
    return { left: rect.left, right: rect.right, viewport: innerWidth, width: rect.width, height: rect.height,
      border: parseFloat(style.borderTopWidth), icon: !!element.querySelector('app-icon svg'),
      name: element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent.trim() };
  });
  assert(result.left >= -1 && result.right <= result.viewport + 1 && result.width >= 24 && result.height >= 24
    && result.border >= 1 && result.icon && result.name, `Control incompleto o recortado: ${JSON.stringify(result)}`);
}
async function reachablePicker() {
  await page.waitForFunction(() => {
    const box = document.querySelector('.picker')?.getBoundingClientRect();
    return box && box.left >= -1 && box.right <= innerWidth + 1;
  });
  const result = await page.$eval('.picker', (picker) => {
    const box = picker.getBoundingClientRect();
    const options = [...picker.querySelectorAll('button')].map((button) => {
      const rect = button.getBoundingClientRect(), style = getComputedStyle(button);
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return { label: button.textContent.trim(), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
        width: rect.width, height: rect.height, hit: hit?.outerHTML.slice(0, 80), reachable: !!hit && button.contains(hit),
        border: parseFloat(style.borderTopWidth), icon: !!button.querySelector('app-icon svg') };
    });
    return { left: box.left, right: box.right, width: innerWidth, height: innerHeight, options };
  });
  assert(result.options.length === 6 && result.left >= -1 && result.right <= result.width + 1
    && result.options.every((option) => option.reachable && option.left >= -1 && option.right <= result.width + 1
      && option.top >= -1 && option.bottom <= result.height + 1 && option.width >= 44 && option.height >= 44
      && option.border >= 1 && option.icon && option.label),
  `Selector de reacciones recortado o tapado: ${JSON.stringify(result)}`);
}
async function waitPost(id) { await page.waitForSelector(`#post-${id} .like-btn`); }
async function pageNumber(number) {
  await activate(`app-pagination button.page:not(.page-step):nth-of-type(${number + 1})`);
  await waitPost(number === 2 ? 9103 : 9101);
}
async function noOverflow() {
  const data = await page.$eval('.post-foot', (element) => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, viewport: innerWidth, page: document.documentElement.scrollWidth,
      client: element.clientWidth, scroll: element.scrollWidth };
  });
  assert(data.left >= -1 && data.right <= data.viewport + 1 && data.page <= data.viewport + 1
    && data.scroll <= data.client + 1, `Desborde del hilo: ${JSON.stringify(data)}`);
}

let fakeUser, source, state;
try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
  source = await fetch(`${api}/api/threads/4?page=0&size=15`).then((response) => response.json());
  const sample = source.posts.items[0];
  const author = { ...sample.author, username: 'autora_de_prueba', role: 'MEMBER', staff: false };
  const post = (id, content = `Mensaje simulado ${id}`) => {
    const reaction = state[id]?.reaction ?? null, owner = state[id]?.owner ?? null;
    return { ...sample, id, publicKey: null, author, content, authorSignature: null, reactions: reaction ? [{ type: reaction, count: 1 }] : [],
      reactionScore: reaction ? 1 : 0, myReaction: fakeUser.id === owner ? reaction : null,
      thanksCount: state[id]?.thanks ?? 0, thankedByMe: fakeUser.id === state[id]?.thanksOwner,
      pinned: false, quarantined: false, sensitiveContent: false, ignoredByViewer: false };
  };
  const detail = (id, number) => ({ ...source, id, publicKey: null, title: `Hilo simulado ${id}`, author,
    poll: null, tags: [], locked: false, deleted: false, awaitingReview: false,
    posts: { ...source.posts, items: number === 0 ? [post(9101), post(9102)] : [post(9103)],
      page: number, size: 15, totalElements: 30, totalPages: 2 } });
  const summary = { replies: 1, participants: 1, views: 0, reactions: 0, createdAt: source.createdAt,
    lastPostAt: source.createdAt, topPosters: [], popularPosts: [] };
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url()), path = url.pathname, method = request.method();
    if (method === 'GET' && path === '/api/auth/me') { void respond(request, 200, fakeUser); return; }
    if (method === 'GET' && /^\/api\/threads\/(4|5)$/.test(path)) {
      void respond(request, 200, detail(Number(path.split('/').pop()), Number(url.searchParams.get('page') ?? 0))); return;
    }
    if (method === 'GET' && /^\/api\/threads\/(4|5)\/similar$/.test(path)) { void respond(request, 200, []); return; }
    if (method === 'GET' && /^\/api\/threads\/(4|5)\/summary$/.test(path)) { void respond(request, 200, summary); return; }
    let kind = null;
    if (method === 'POST' && /^\/api\/posts\/\d+\/react$/.test(path)) kind = 'reaction';
    if (method === 'POST' && /^\/api\/posts\/\d+\/thank$/.test(path)) kind = 'thanks';
    if (method === 'POST' && path === '/api/threads/4/posts') kind = 'reply';
    if (kind) {
      counts[kind]++; held.add(request);
      const resolve = requests.get(kind); requests.delete(kind);
      if (resolve) resolve(request); else unexpectedWrites.push(`${method} ${path}`);
      return;
    }
    if (path.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      if (!['/api/presence/ping', '/api/notifications/stream-ticket', '/api/members/me/settings'].includes(path)) {
        unexpectedWrites.push(`${method} ${path}`);
      }
      void respond(request, 503, {}); return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) {
    await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
    for (const lang of ['es', 'en']) {
      state = {}; counts.reaction = 0; counts.thanks = 0; counts.reply = 0;
      fakeUser = { ...session.user, id: 101, username: 'lectora_a', role: 'MEMBER', permissions: [], lang };
      await page.evaluate((saved) => {
        for (const key of Object.keys(localStorage)) if (key.startsWith('serenity.draft.')) localStorage.removeItem(key);
        sessionStorage.setItem('serenity.session', JSON.stringify(saved));
      }, { token: session.token, user: fakeUser });
      await page.goto(base + '/t/4', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((language) => document.documentElement.lang === language, {}, lang);
      await waitPost(9101); await noOverflow();
      for (const selector of ['.like-btn', '.thanks-btn', '.picker-btn', '[data-action="multi-quote"]']) {
        await control(`#post-9101 ${selector}`);
      }

      // El selector debe seguir centrado y pulsable tras la animación y al redimensionar la ventana abierta.
      await activate('#post-9101 .picker-btn'); await page.waitForSelector('.picker');
      await new Promise((resolve) => setTimeout(resolve, 200)); await reachablePicker();
      const resized = width === 320 ? 390 : 320;
      await page.setViewport({ width: resized, height: 844 });
      await page.$eval('#post-9101 .picker-btn', (button) => button.scrollIntoView({ block: 'center' }));
      await reachablePicker();
      await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
      await page.$eval('#post-9101 .picker-btn', (button) => button.scrollIntoView({ block: 'center' }));
      await reachablePicker();
      await page.$eval('.picker-option', (button) => button.focus());
      await page.keyboard.press('Escape'); await page.waitForSelector('.picker', { hidden: true });
      assert(await page.$eval('#post-9101 .picker-btn', (button) => button === document.activeElement));
      assert.equal(counts.reaction, 0);

      // La selección se conserva entre páginas, pero no entre hilos ni sesiones.
      await activate('#post-9101 [data-action="multi-quote"]');
      await page.waitForSelector('.quote-bar');
      await pageNumber(2); assert.equal(await page.$eval('.quote-bar strong', (element) => element.textContent.trim()), '1');
      await navigate('/t/5'); await waitPost(9101);
      assert.equal(await page.$('.quote-bar'), null);
      assert.equal(await page.$eval('#reply-composer textarea', (element) => element.value), '');
      await navigate('/t/4'); await waitPost(9101);
      assert.equal(await page.$('.quote-bar'), null);

      // Un agradecimiento y una reacción simultáneos no se pisan; el bloqueo mantiene el foco.
      const reactionGate = gate('reaction');
      await activate('#post-9101 .like-btn');
      const reaction = await reactionGate;
      await page.waitForFunction(() => document.querySelector('#post-9101 .like-btn')?.getAttribute('aria-busy') === 'true');
      assert(await page.$eval('#post-9101 .like-btn', (element) => element === document.activeElement));
      await page.keyboard.press('Enter'); assert.equal(counts.reaction, 1);
      const thanksGate = gate('thanks');
      await activate('#post-9101 .thanks-btn');
      const thanks = await thanksGate;
      await page.waitForFunction(() => document.querySelector('#post-9101 .thanks-btn')?.getAttribute('aria-busy') === 'true');
      await page.keyboard.press('Enter'); assert.equal(counts.thanks, 1);
      state[9101] = { thanks: 3, thanksOwner: 101, reaction: 'LIKE', owner: 101 };
      await finish(thanks, 200, { thanksCount: 3, thankedByMe: true });
      await finish(reaction, 200, { reactionScore: 1, myReaction: 'LIKE', reactions: [{ type: 'LIKE', count: 1 }] });
      await page.waitForFunction(() => document.querySelector('#post-9101 .like-btn')?.getAttribute('aria-pressed') === 'true'
        && document.querySelector('#post-9101 .thanks-btn')?.getAttribute('aria-pressed') === 'true'
        && document.querySelector('#post-9101 .thanks-btn')?.textContent.includes('3')
        && document.querySelector('#post-9101 .like-btn')?.getAttribute('aria-busy') !== 'true');

      // Retirar el último chip no deja el foco en el cuerpo de la página.
      const removeGate = gate('reaction');
      await activate('#post-9101 .reaction-chip');
      const remove = await removeGate;
      await page.waitForFunction(() => !document.querySelector('#post-9101 .reaction-chip'));
      assert(await page.$eval('#post-9101 .like-btn', (element) => element === document.activeElement));
      state[9101] = { ...state[9101], reaction: null, owner: null };
      await finish(remove, 200, { reactionScore: 0, myReaction: null, reactions: [] });

      // Editar durante el envío no borra el texto nuevo; volver mantiene el bloqueo.
      await pageNumber(2);
      await fill('#reply-composer textarea', 'Primera respuesta simulada');
      const replyGate = gate('reply', 'la primera respuesta');
      await activate('.reply-actions .btn-brand');
      const reply = await replyGate;
      await fill('#reply-composer textarea', 'Borrador escrito durante el envío');
      await finish(reply, 201, post(9191, 'Primera respuesta simulada'));
      await page.waitForSelector('#post-9191');
      await page.waitForFunction(() => document.querySelector('#reply-composer textarea')?.value === 'Borrador escrito durante el envío'
        && document.querySelector('.reply-actions .btn-brand')?.getAttribute('aria-busy') !== 'true');
      assert(await page.$eval('#reply-composer textarea', (element) => element === document.activeElement));
      await fill('#reply-composer textarea', 'Respuesta pendiente al salir');
      const pendingGate = gate('reply', 'la respuesta pendiente al salir');
      await activate('.reply-actions .btn-brand');
      const pending = await pendingGate;
      await navigate('/'); await page.waitForSelector('app-home');
      await navigate('/t/4?page=1'); await waitPost(9103);
      await page.waitForFunction(() => document.querySelector('.reply-actions .btn-brand')?.getAttribute('aria-busy') === 'true');
      await activate('.reply-actions .btn-brand'); assert.equal(counts.reply, 2);
      await finish(pending, 201, post(9192, 'Respuesta pendiente al salir'));
      await page.waitForSelector('.new-replies-banner');
      await page.waitForFunction(() => document.activeElement?.matches('.new-replies-banner'));
      assert.equal(await page.$eval('#reply-composer textarea', (element) => element.value), '');

      // El resultado antiguo no se presenta como una reacción propia de otra cuenta.
      const oldGate = gate('reaction');
      await activate('#post-9103 .like-btn');
      const old = await oldGate;
      fakeUser = { ...fakeUser, id: 102, username: 'lectora_b' };
      await page.evaluate(({ user, token }) => {
        window.ng.getComponent(document.querySelector('app-thread')).auth.applyResponse({ user, token });
      }, { user: fakeUser, token: session.token });
      await waitPost(9103);
      state[9103] = { reaction: 'LIKE', owner: 101 };
      await finish(old, 200, { reactionScore: 1, myReaction: 'LIKE', reactions: [{ type: 'LIKE', count: 1 }] });
      await page.waitForFunction(() => document.querySelector('#post-9103 .reaction-chip')?.textContent.includes('1')
        && document.querySelector('#post-9103 .like-btn')?.getAttribute('aria-busy') !== 'true');
      assert.equal(await page.$eval('#post-9103 .like-btn', (element) => element.getAttribute('aria-pressed')), 'false');
      await noOverflow();

      // Sin otro borrador, el foco va al mensaje publicado y no se pierde al deshabilitar el botón.
      await fill('#reply-composer textarea', 'Respuesta final simulada');
      const finalGate = gate('reply', 'la respuesta final');
      await activate('.reply-actions .btn-brand');
      await finish(await finalGate, 201, post(9193, 'Respuesta final simulada'));
      await page.waitForSelector('#post-9193');
      await page.waitForFunction(() => document.activeElement?.id === 'post-9193');
      console.log(`acciones ${width}px / ${font}px / ${lang}: citas, concurrencia, borradores, sesiones y foco OK`);
    }
  }
  assert.deepEqual(unexpectedWrites, [], 'Las escrituras ajenas a la prueba deben quedar bloqueadas');
  assert.deepEqual(errors, [], 'No debe haber errores JavaScript');
} finally {
  for (const request of held) await finish(request, 503, {});
  await browser.close();
}
