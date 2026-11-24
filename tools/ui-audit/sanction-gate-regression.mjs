// Puerta y apelaciones simuladas. Después de abrir la sesión, ninguna escritura llega a la API.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_SANCTION_WIDTHS ?? '1366,1024,768,390,320').split(',').map(Number);
const font = Number(process.env.SERENITY_SANCTION_FONT ?? 16);
const forcedHeight = process.env.SERENITY_SANCTION_HEIGHT ? Number(process.env.SERENITY_SANCTION_HEIGHT) : null;
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(font) || font < 12
    || (forcedHeight !== null && (!Number.isInteger(forcedHeight) || forcedHeight < 200))) {
  throw new Error('Anchos, altura o tamaño de letra inválidos');
}

const browser = await launch({ width: widths[0], height: forcedHeight ?? 900 }, { defaultFontSize: font });
const page = await browser.newPage();
page.setDefaultTimeout(12000);
const errors = [], unexpectedWrites = [];
page.on('pageerror', (error) => errors.push(error.message));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reply = (request, status, body) => request.respond({ status, contentType: 'application/json',
  body: JSON.stringify(body) }).catch(() => {});
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
async function waitFor(promise, message, ms = 10000) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    })]);
  } finally { clearTimeout(timer); }
}
const view = (id, reason, extra = {}) => ({ banned: true, banId: id, reason, issuedByUsername: null,
  createdAt: '2026-09-01T12:00:00Z', expiresAt: null, remainingSeconds: -1, appeal: null, isolatedFrom: [], ...extra });
const clean = { banned: false, banId: null, reason: null, issuedByUsername: null, createdAt: null,
  expiresAt: null, remainingSeconds: 0, appeal: null, isolatedFrom: [] };

let fakeUser, fakeView, readMode = 'normal', postMode = 'normal', nextRead, nextPost, observedRead;
let reads = 0, posts = 0;
const bodies = [];

async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center', behavior: 'instant' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function enterDraft(text) {
  await page.$eval('#appeal-box', (element, value) => {
    element.value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, text);
}
async function refresh() {
  await page.evaluate(() => window.ng.getComponent(document.querySelector('app-root')).refreshSanction());
}
async function account(user, sanction, token) {
  fakeUser = user;
  fakeView = sanction;
  return page.evaluate(({ next, bearer }) => {
    const root = window.ng.getComponent(document.querySelector('app-root'));
    root.auth.applyResponse({ token: bearer, user: next });
    return root.sanction() === null;
  }, { next: user, bearer: token });
}
async function waitForReason(reason) {
  await page.waitForFunction((text) => document.querySelector('.gate-facts')?.textContent.includes(text), {}, reason);
}
async function checkButton(selector) {
  await page.$eval(selector, (element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await pause(100);
  const result = await page.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    const path = element.querySelector('app-icon svg path');
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width,
      height: rect.height, border: parseFloat(getComputedStyle(element).borderTopWidth),
      icon: !!path?.getAttribute('d'), hit: !!hit && (element === hit || element.contains(hit)),
      opacity: Number(getComputedStyle(element).opacity) };
  });
  assert(result.left >= -1 && result.right <= page.viewport().width + 1 && result.top >= -1
    && result.bottom <= page.viewport().height + 1 && result.width >= 24 && result.height >= 24
    && result.border >= 1 && result.icon && result.hit && result.opacity >= 0.99,
  `Botón recortado, cubierto o sin contorno/icono ${selector}: ${JSON.stringify(result)}`);
}
async function checkGeometry() {
  const geometry = await page.evaluate(() => {
    const backdrop = document.querySelector('.gate-backdrop');
    backdrop.scrollTop = 0;
    const gate = document.querySelector('.gate');
    const box = gate.getBoundingClientRect();
    const outliers = [...gate.querySelectorAll('*')].map((node) => ({ node, rect: node.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 0 && (rect.left < box.left - 1 || rect.right > box.right + 1))
      .map(({ node, rect }) => ({ tag: node.tagName, cls: String(node.className), left: rect.left,
        right: rect.right, text: node.textContent.trim().slice(0, 45) }));
    return { viewport: innerWidth, document: document.documentElement.scrollWidth,
      left: box.left, right: box.right, top: box.top, outliers };
  });
  assert(geometry.document <= geometry.viewport + 1 && geometry.left >= -1 && geometry.right <= geometry.viewport + 1
    && geometry.top >= -1 && geometry.outliers.length === 0, `La puerta no refluye: ${JSON.stringify(geometry)}`);
  await checkButton('.appeal-form button');
  await checkButton('.gate-footer button');
  // Tab never escapes the modal even when the card is much taller than the viewport.
  await page.$eval('.gate', (element) => element.focus());
  for (let step = 0; step < 6; step++) {
    await page.keyboard.press('Tab');
    assert(await page.evaluate(() => document.querySelector('.gate')?.contains(document.activeElement)),
      'El foco salió de la puerta modal');
  }
}

try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
  fakeUser = session.user;
  fakeView = clean;
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.pathname === '/api/auth/me') { void reply(request, 200, fakeUser); return; }
    if (request.method() === 'GET' && url.pathname === '/api/me/sanction') {
      reads++;
      if (observedRead) { observedRead.resolve(); observedRead = null; }
      if (readMode === 'hold') { readMode = 'normal'; nextRead.resolve(request); return; }
      if (readMode === 'fail') { readMode = 'normal'; void reply(request, 503, { detail: 'Fallo simulado.' }); return; }
      if (readMode === 'empty-body') { readMode = 'normal'; void request.respond({ status: 204 }).catch(() => {}); return; }
      void reply(request, 200, fakeView); return;
    }
    if (request.method() === 'POST' && url.pathname === '/api/appeals') {
      posts++;
      bodies.push(JSON.parse(request.postData() ?? '{}'));
      if (postMode === 'hold') { postMode = 'normal'; nextPost.resolve(request); return; }
      if (postMode === 'fail') { postMode = 'normal'; void reply(request, 503, { detail: 'Error de revisión simulado.' }); return; }
      if (postMode === 'empty-body') { postMode = 'normal'; void request.respond({ status: 204 }).catch(() => {}); return; }
      void reply(request, 201, { id: 7 }); return;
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
    const height = forcedHeight ?? (width < 500 ? 844 : 900);
    await page.setViewport({ width, height });
    for (const lang of ['es', 'en']) {
      const first = { ...session.user, id: 101, username: 'cuenta_primera', lang };
      const second = { ...session.user, id: 102, username: 'cuenta_segunda', lang };
      const firstView = view(1011, `Motivo privado anterior ${'palabra_larga_'.repeat(12)}`);
      fakeUser = first;
      fakeView = firstView;
      readMode = 'normal'; postMode = 'normal';
      await page.evaluate((saved) => sessionStorage.setItem('serenity.session', JSON.stringify(saved)),
        { token: session.token, user: first });
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.gate');
      await waitForReason('Motivo privado anterior');
      await page.waitForFunction((language) => document.documentElement.lang === language, {}, lang);
      await checkGeometry();
      const visibleRead = deferred(); observedRead = visibleRead;
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await waitFor(visibleRead.promise, 'Al volver a la pestaña no se comprobó la sanción', 5000);

      // Un 204 no equivale a que la cuenta haya dejado de estar sancionada.
      readMode = 'empty-body';
      await refresh();
      await page.waitForFunction(() => window.ng.getComponent(document.querySelector('app-root')).sanctionCheckFailed());
      await waitForReason('Motivo privado anterior');
      await refresh();
      await page.waitForFunction(() => {
        const root = window.ng.getComponent(document.querySelector('app-root'));
        return !root.sanctionChecking() && !root.sanctionCheckFailed();
      });

      // Un fallo se explica dentro de la puerta; el borrador y el foco permiten reintentar.
      await enterDraft('Solicito una revisión de la primera decisión.');
      postMode = 'fail';
      await activate('.appeal-form button');
      await page.waitForSelector('.appeal-error[role="alert"]');
      assert((await page.$eval('.appeal-error', (node) => node.textContent)).includes('Error de revisión simulado.'));
      assert.equal(await page.$eval('#appeal-box', (node) => node.value), 'Solicito una revisión de la primera decisión.');
      assert(await page.$eval('.appeal-form button', (node) => node === document.activeElement), 'Se perdió el foco al fallar');
      assert((await page.$eval('#appeal-box', (node) => node.getAttribute('aria-describedby'))).includes('appeal-error'));
      await checkButton('.appeal-form button');

      // En HTTP, 204 emite null: no puede anunciarse como envío confirmado.
      postMode = 'empty-body';
      const beforeNoContent = posts;
      await activate('.appeal-form button');
      await page.waitForFunction((language) => document.querySelector('.appeal-error[role="alert"]')?.textContent
        .includes(language === 'en' ? 'could not be confirmed' : 'No se pudo confirmar el envío'), {}, lang);
      assert.equal(posts, beforeNoContent + 1);
      assert.equal(await page.$eval('#appeal-box', (node) => node.value), 'Solicito una revisión de la primera decisión.');
      assert.equal(await page.$eval('.appeal-form button', (node) => node === document.activeElement), true);
      await checkButton('.gate-status-check');

      // Una decisión nueva nunca recibe el borrador anterior.
      fakeView = view(1012, 'Motivo de la nueva decisión');
      await refresh();
      await waitForReason('Motivo de la nueva decisión');
      assert.equal(await page.$eval('#appeal-box', (node) => node.value), '');
      assert(await page.$('.decision-notice'), 'No se explicó el cambio de decisión');
      await enterDraft('Pido revisión de la nueva decisión mostrada.');
      const postGate = deferred(); nextPost = postGate; postMode = 'hold';
      const beforePosts = posts;
      await activate('.appeal-form button');
      const heldPost = await waitFor(postGate.promise, 'No llegó el POST de apelación interceptado');
      assert.equal(posts, beforePosts + 1);
      assert.equal(bodies.at(-1).banId, 1012);
      await page.waitForFunction(() => document.querySelector('.appeal-form button')?.getAttribute('aria-busy') === 'true');

      // Una lectura antigua y el POST siguen pendientes al cambiar de cuenta.
      const readGate = deferred(); nextRead = readGate; readMode = 'hold';
      await refresh();
      const heldRead = await waitFor(readGate.promise, 'No llegó la lectura de sanción interceptada');
      assert.equal(await account(second, view(2021, 'Motivo privado de la segunda'), session.token), true,
        'El dato de la primera sesión debe ocultarse de forma inmediata');
      await waitForReason('Motivo privado de la segunda');
      await reply(heldRead, 200, view(1012, 'Respuesta privada tardía'));
      await pause(120);
      assert(!(await page.$eval('.gate', (node) => node.textContent)).includes('Respuesta privada tardía'));
      assert.equal(await page.$eval('#appeal-box', (node) => node.value), '');

      // Volver a la misma cuenta no cancela ni duplica el envío anterior.
      assert.equal(await account(first, view(1012, 'Motivo de la nueva decisión'), session.token), true);
      await waitForReason('Motivo de la nueva decisión');
      await page.waitForFunction(() => document.querySelector('.appeal-form button')?.getAttribute('aria-busy') === 'true');
      await enterDraft('Intento duplicado que no debe enviarse.');
      await activate('.appeal-form button');
      assert.equal(posts, beforePosts + 1, 'La nueva puerta no debe duplicar el POST pendiente');
      fakeView = view(1012, 'Motivo de la nueva decisión', { appeal: { id: 7, message: 'Pido revisión de la nueva decisión mostrada.',
        status: 'PENDING', assignedToUsername: null, resolutionNote: null, createdAt: '2026-09-01T12:00:00Z', resolvedAt: null } });
      const beforeReads = reads;
      await reply(heldPost, 201, { id: 7 });
      await page.waitForFunction(() => document.querySelector('.appeal-msg')?.textContent.includes('nueva decisión mostrada'));
      assert(reads > beforeReads, 'El resultado antiguo debe revalidar la cuenta actual');
      assert(!(await page.evaluate(() => document.body.textContent)).includes('Apelación enviada. El equipo que te sancionó'),
        'Una respuesta antigua no debe mostrar avisos en una sesión nueva');

      // Cuando termina una temporal, el servidor decide. Un fallo deja reintento y no envía el formulario.
      const end = new Date(Date.now() + 2200).toISOString();
      fakeView = view(3031, 'Temporal a punto de terminar', { expiresAt: end, remainingSeconds: 2 });
      await refresh();
      await waitForReason('Temporal a punto de terminar');
      await enterDraft('Esta apelación ya no debe enviarse.');
      await page.$eval('.appeal-form button', (element) => element.focus());
      readMode = 'fail';
      await page.waitForFunction(() => document.querySelector('.expiry-check [role="status"]')?.textContent
        .includes(document.documentElement.lang === 'en' ? 'could not be checked' : 'No se pudo comprobar'), { timeout: 10000 });
      assert(await page.$eval('.appeal-form button', (node) => node === document.activeElement), 'El vencimiento quitó el foco');
      assert.equal(await page.$eval('.appeal-form button', (node) => node.getAttribute('aria-disabled')), 'true');
      if (height >= 700) {
        await page.$eval('.gate-backdrop', (node) => { node.scrollTop = 0; });
        const visibleAtTop = await page.$eval('.gate-status-check', (node) => {
          const rect = node.getBoundingClientRect();
          return rect.top >= 0 && rect.bottom <= innerHeight;
        });
        assert(visibleAtTop, 'El reintento debe quedar visible junto al reloj cuando hay espacio');
      }
      assert.equal(await page.$eval('.gate-status-check', (node) => node.getAttribute('aria-describedby')), 'gate-check-status');
      const beforeExpired = posts;
      await activate('.appeal-form button');
      assert.equal(posts, beforeExpired, 'Una sanción terminada no debe enviar la apelación');
      await checkButton('.gate-status-check');
      fakeView = clean;
      await activate('.gate-status-check');
      await page.waitForSelector('.gate', { hidden: true });

      // Una finalización sin respuesta no confirma el envío. Se ensaya con un
      // observable vacío en memoria, sin realizar ninguna escritura HTTP.
      fakeView = view(4041, 'Temporal con resultado sin confirmar', {
        expiresAt: new Date(Date.now() + 3500).toISOString(), remainingSeconds: 3,
      });
      await refresh();
      await page.waitForSelector('.gate');
      await waitForReason('Temporal con resultado sin confirmar');
      await page.evaluate(() => {
        const gate = window.ng.getComponent(document.querySelector('app-sanction-gate'));
        const service = gate.api;
        const original = service.createAppeal;
        const Observable = service.mySanction().constructor;
        window.__restoreAppeal = () => { service.createAppeal = original; };
        service.createAppeal = () => new Observable((subscriber) => subscriber.complete());
      });
      await enterDraft('Solicito revisar la decisión que estoy viendo.');
      const emptyRead = deferred(); observedRead = emptyRead;
      const beforeEmpty = posts;
      await activate('.appeal-form button');
      await waitFor(emptyRead.promise, 'No se revalidó el estado tras la respuesta vacía');
      await page.waitForSelector('.appeal-error[role="alert"]');
      await page.waitForFunction(() => document.querySelector('.gate-status-check')
        && !document.querySelector('.gate-status-check').hasAttribute('aria-busy'));
      assert.equal(posts, beforeEmpty, 'La respuesta vacía simulada no debe hacer un POST');
      assert.equal(await page.$eval('#appeal-box', (node) => node.value), 'Solicito revisar la decisión que estoy viendo.');
      const explanation = await page.$eval('.appeal-error', (node) => node.textContent);
      assert(explanation.includes(lang === 'en' ? 'could not be confirmed' : 'No se pudo confirmar el envío'));
      await checkButton('.gate-status-check');
      await page.$eval('.gate-status-check', (node) => { node.dataset.focusProbe = 'same'; node.focus(); });
      readMode = 'fail';
      await page.waitForFunction(() => document.querySelector('.expiry-check [role="status"]')?.textContent
        .includes(document.documentElement.lang === 'en' ? 'could not be checked' : 'No se pudo comprobar'), { timeout: 10000 });
      assert(await page.$eval('.gate-status-check', (node) => node === document.activeElement
        && node.dataset.focusProbe === 'same'), 'El reintento perdió el foco al vencer la sanción');
      assert.equal(await page.$$eval('.gate-status-check', (nodes) => nodes.length), 1, 'El reintento está duplicado');
      await activate('.appeal-form button');
      assert.equal(posts, beforeEmpty, 'La sanción vencida no debe enviar el borrador');
      await page.evaluate(() => window.__restoreAppeal());
      fakeView = clean;
      await activate('.gate-status-check');
      await page.waitForSelector('.gate', { hidden: true });
      console.log(`  ✓ puerta de sanción ${width}×${height}, ${font}px, ${lang}`);
    }
  }
  assert.deepEqual(unexpectedWrites, []);
  assert.deepEqual(errors, []);
  console.log(`Sanciones: ${widths.length * 2} recorridos, sin escrituras reales ni errores de página.`);
} finally {
  await browser.close();
}
