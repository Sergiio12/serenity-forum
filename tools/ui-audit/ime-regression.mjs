// Simula composición con CDP y Enter normal en la SPA; todas las escrituras se interceptan.
// Esto no reemplaza una prueba manual con un IME físico y Safari/VoiceOver.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_IME_WIDTHS ?? '1366,390').split(',').map(Number);
const font = Number(process.env.SERENITY_IME_FONT ?? 16);
const height = Number(process.env.SERENITY_IME_HEIGHT ?? 0);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || font < 12 || !Number.isFinite(font)
    || !Number.isInteger(height) || height < 0) throw new Error('Dimensiones o letra inválidas');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browser = await launch({ width: widths[0], height: height || 900 }, { defaultFontSize: font });
const page = await browser.newPage();
page.setDefaultTimeout(10000);
const errors = [], writes = [], unexpected = [], requests = [];
let fakeUser, held, phase = 'inicio';
page.on('pageerror', (error) => errors.push(error.message));
if (process.env.SERENITY_IME_DEBUG) {
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) console.log('navegación:', frame.url()); });
}

const logEntry = { id: 301, action: 'BAN', targetType: 'USUARIO', targetLabel: 'nube_tinta',
  detail: 'Ejemplo', moderatorUsername: 'admin', createdAt: '2026-10-01T10:00:00Z' };
const tags = [{ slug: 'salud-mental', title: 'Salud mental', useCount: 4, aliases: [] }];
const suggestions = { threads: [{ id: 4, title: 'Un lugar para descansar', categorySlug: 'ansiedad', replyCount: 1 }], members: [] };
const reply = (request, status, body) => request.respond({ status, contentType: 'application/json',
  body: JSON.stringify(body) }).catch(() => {});
const count = (method, path) => requests.filter((request) => request.method === method && request.path === path).length;

async function navigate(path, selector, language) {
  await page.goto(base + path, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(selector, { visible: true });
  await page.waitForFunction((lang) => document.documentElement.lang === lang, {}, language);
  // Hay conexiones de eventos persistentes: esperamos el estado visible relevante, no network idle.
  if (path.includes('pestana=registros')) {
    await page.waitForFunction(() => document.querySelectorAll('.records-toolbar select[name="entity"] option').length > 0
      && !document.querySelector('.records-refresh[aria-busy="true"]'));
  } else if (path.includes('pestana=seguridad')) {
    await page.waitForSelector('.audit-toolbar .audit-count');
  } else if (path.includes('pestana=etiquetas')) {
    await page.waitForSelector('#rename-salud-mental', { visible: true });
  }
}

async function prepareInput(selector, text = '') {
  await page.$eval(selector, (field, value) => {
    field.scrollIntoView({ block: 'center' }); field.focus(); field.value = value;
    field.setSelectionRange(value.length, value.length);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.__imeTrace = [];
    if (!field.__imeListening) {
      const record = (event) => {
        if (event.key === 'Enter' || event.key === 'Escape' || event.type.startsWith('composition')) {
          field.__imeTrace.push({ type: event.type, key: event.key, composing: event.isComposing,
            prevented: event.defaultPrevented });
        }
      };
      for (const type of ['keydown', 'keyup', 'compositionstart', 'compositionend']) field.addEventListener(type, record);
      field.__imeListening = true;
    }
  }, text);
}

async function startComposition(client, text) {
  await client.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
}

async function confirmComposition(client, selector, text, modifiers = 0) {
  const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, modifiers };
  await client.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key });
  // Emula la secuencia problemática: compositionend llega antes del keyup.
  await client.send('Input.insertText', { text });
  await client.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  const trace = await page.$eval(selector, (field) => field.__imeTrace);
  assert(trace.some((event) => event.type === 'keydown' && event.composing && !event.prevented),
    `${selector}: el keydown de composición no debe cancelarse: ${JSON.stringify(trace)}`);
  assert(trace.some((event) => event.type === 'keyup' && !event.composing), `${selector}: falta keyup tras compositionend`);
}

async function checkButton(selector) {
  const state = await page.$eval(selector, (field) => {
    const form = field.closest('form'), button = form?.querySelector('button[type="submit"]');
    const box = button?.getBoundingClientRect(), style = button && getComputedStyle(button);
    const searches = [...document.querySelectorAll('[role="search"]')].filter((item) => {
      const rect = item.getBoundingClientRect(), css = getComputedStyle(item);
      return rect.width && rect.height && css.visibility !== 'hidden' && css.display !== 'none';
    }).map((item) => item.getAttribute('aria-label') || item.getAttribute('aria-labelledby'));
    return { form: !!form, nested: !!form?.parentElement?.closest('form') || !!form?.querySelector('form'),
      owned: field.form === form && button?.form === form, inputName: field.name,
      inputLabel: !!field.labels?.length || !!field.getAttribute('aria-label') || !!field.getAttribute('aria-labelledby'),
      icon: !!button?.querySelector('app-icon svg'), label: button?.textContent.trim(), searches,
      width: box?.width, height: box?.height, left: box?.left, right: box?.right,
      border: style && parseFloat(style.borderTopWidth), viewport: innerWidth,
      page: document.documentElement.scrollWidth };
  });
  assert(state.form && !state.nested && state.owned && state.inputName && state.inputLabel && state.icon && state.label
    && state.width >= 24 && state.height >= 24 && state.border >= 1 && state.left >= -1
    && state.right <= state.viewport + 1 && state.page <= state.viewport + 1,
  `${selector}: formulario o botón incorrecto: ${JSON.stringify(state)}`);
  assert(state.searches.every(Boolean) && new Set(state.searches).size === state.searches.length,
    `${selector}: las búsquedas visibles necesitan nombres distintos: ${JSON.stringify(state.searches)}`);
}

async function clickReachable(button) {
  // El foco y la bandeja se acomodan en requestAnimationFrame. El clic de
  // una persona no llega en el mismo instante que el input programático.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await button.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  // La transición de vista puede cubrir el documento brevemente tras actualizar la URL.
  try {
    await page.waitForFunction((node) => {
      const rect = node.getBoundingClientRect(), hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return !!hit && node.contains(hit);
    }, { timeout: 5000 }, button);
  } catch (error) {
    const state = await button.evaluate((node) => {
      const rect = node.getBoundingClientRect(), hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return { rect: rect.toJSON(), hit: hit?.outerHTML.slice(0, 200), active: document.activeElement?.outerHTML.slice(0, 200),
        tray: document.querySelector('.feedback-outlet')?.getBoundingClientRect().toJSON(),
        dock: document.querySelector('.mobile-dock')?.getBoundingClientRect().toJSON(), scrollY };
    });
    throw new Error(`El objetivo no es alcanzable: ${JSON.stringify(state)}`, { cause: error });
  }
  if (process.env.SERENITY_IME_DEBUG) console.log('objetivo:', await button.evaluate((node) => {
    const rect = node.getBoundingClientRect(), hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return { rect: rect.toJSON(), hit: hit?.outerHTML.slice(0, 200), belongs: node.contains(hit) };
  }));
  await button.click();
}

async function clickSubmit(selector) {
  const field = await page.$(selector);
  const button = (await field.evaluateHandle((input) => input.closest('form').querySelector('button[type="submit"]'))).asElement();
  await clickReachable(button);
  await button.dispose();
  await field.dispose();
}

async function clickVisible(selector) {
  const button = await page.$(selector);
  assert(button, `No se encontró ${selector}`);
  await clickReachable(button);
  await button.dispose();
}

async function emptyWrite(selector, method, matches) {
  await prepareInput(selector);
  const before = requests.filter((entry) => entry.method === method && matches(entry.path)).length;
  await page.keyboard.press('Enter');
  await clickSubmit(selector);
  await pause(100);
  assert.equal(requests.filter((entry) => entry.method === method && matches(entry.path)).length, before,
    `${selector}: un borrador vacío no debe producir escrituras`);
}

async function sendOnce(selector, method, matches, value, param, busy = false) {
  const total = () => requests.filter((entry) => entry.method === method && matches(entry.path)).length;
  const before = total();
  if (busy) held = { method, match: matches, request: null };
  const sent = page.waitForRequest((request) => request.method() === method && matches(new URL(request.url()).pathname));
  await page.keyboard.press('Enter');
  const request = await sent;
  if (param) assert.equal(new URL(request.url()).searchParams.get(param), value, `${selector}: filtro incorrecto`);
  if (busy) {
    await page.waitForFunction((sel) => document.querySelector(sel)?.closest('form')
      ?.querySelector('button[type="submit"]')?.getAttribute('aria-busy') === 'true', {}, selector);
    assert(await page.$eval(selector, (field) => document.activeElement === field), `${selector}: Enter perdió el foco`);
    await page.keyboard.press('Enter');
    await clickSubmit(selector);
    assert(await page.$eval(selector, (field) => document.activeElement === field.closest('form')
      .querySelector('button[type="submit"]')), `${selector}: el botón ocupado perdió el foco`);
    // Un botón aria-disabled sigue enfocable: Enter y Espacio también deben
    // bloquearse, sin que el puntero atraviese el botón hacia otra acción.
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await pause(100);
    assert.equal(total(), before + 1, `${selector}: una operación en curso se duplicó`);
    assert(await page.$eval(selector, (field) => document.activeElement === field.closest('form')
      .querySelector('button[type="submit"]')), `${selector}: la activación por teclado perdió el foco`);
    const pending = held.request;
    held = null;
    await reply(pending, 503, {});
    await page.waitForFunction((sel) => document.querySelector(sel)?.closest('form')
      ?.querySelector('button[type="submit"]')?.getAttribute('aria-busy') !== 'true', {}, selector);
    assert(await page.$eval(selector, (field) => document.activeElement === field.closest('form')
      .querySelector('button[type="submit"]')), `${selector}: el fallo perdió el foco`);
  }
  await pause(100);
  assert.equal(total(), before + 1, `${selector}: Enter produjo más de un envío`);
}

async function clickOnce(selector, method, matches, value, param) {
  phase += ' / clic';
  const total = () => requests.filter((entry) => entry.method === method && matches(entry.path)).length;
  await prepareInput(selector, value);
  const before = total();
  if (process.env.SERENITY_IME_DEBUG) console.log('clic:', selector, await page.$eval(selector, (field) => ({
    value: field.value, disabled: field.closest('form').querySelector('button[type="submit"]').disabled,
    focused: document.activeElement === field,
  })));
  const [request] = await Promise.all([
    page.waitForRequest((entry) => entry.method() === method && matches(new URL(entry.url()).pathname)),
    clickSubmit(selector),
  ]);
  if (param) assert.equal(new URL(request.url()).searchParams.get(param), value, `${selector}: filtro incorrecto al pulsar`);
  await pause(100);
  assert.equal(total(), before + 1, `${selector}: el clic no produjo exactamente un envío`);
}

async function dismissPreviousErrors() {
  // Los 503 anteriores prueban foco y reintento; se cierran antes del caso
  // independiente para que avisos acumulados no ocupen toda la ventana.
  await page.$$eval('.feedback-outlet .card-close', (buttons) => buttons.forEach((button) => button.click()));
  await page.waitForFunction(() => !document.querySelector('.feedback-outlet .card')
    && !document.documentElement.style.getPropertyValue('--feedback-scroll-top'));
}

async function clickWhileComposing(client, selector, method, matches, text, param, bodyField) {
  phase += ' / clic durante composición';
  await dismissPreviousErrors();
  await prepareInput(selector);
  const total = () => requests.filter((entry) => entry.method === method && matches(entry.path)).length;
  const before = total();
  await startComposition(client, text);
  const active = await page.$eval(selector, (field) => ({ value: field.value, trace: field.__imeTrace }));
  assert.equal(active.value, text, `${selector}: falta el texto en composición`);
  assert(active.trace.some((event) => event.type === 'compositionstart')
    && !active.trace.some((event) => event.type === 'compositionend'), `${selector}: composición no activa`);
  const sent = page.waitForRequest((request) => request.method() === method && matches(new URL(request.url()).pathname));
  await clickSubmit(selector);
  const request = await sent;
  if (param) assert.equal(new URL(request.url()).searchParams.get(param), text, `${selector}: el clic perdió el texto compuesto`);
  if (bodyField) assert.equal(JSON.parse(request.postData())[bodyField], text, `${selector}: el clic perdió el borrador compuesto`);
  const trace = await page.$eval(selector, (field) => field.__imeTrace);
  assert(trace.some((event) => event.type === 'compositionend'), `${selector}: el clic no confirmó la composición`);
  await pause(100);
  assert.equal(total(), before + 1, `${selector}: el clic durante composición no produjo exactamente un envío`);
}

async function escapeWhileComposing(client, selector, text) {
  await prepareInput(selector);
  await startComposition(client, text);
  const key = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 };
  await client.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key });
  await client.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  const state = await page.$eval(selector, (field) => ({ focused: document.activeElement === field, trace: field.__imeTrace }));
  assert(state.focused && state.trace.some((event) => event.type === 'keydown' && event.key === 'Escape'
    && event.composing && !event.prevented), `${selector}: Escape IME cerró el editor o canceló su acción predeterminada`);
  // CDP no incluye un IME del sistema que confirme o cancele el candidato.
  await client.send('Input.insertText', { text });
}

async function nativeCase(client, { path, selector, method, endpoint, param, bodyField, language, text = '日本語' }) {
  phase = `${language}: ${selector}`;
  await navigate(path, selector, language);
  phase = `${language}: ${selector} composición`;
  await prepareInput(selector);
  await checkButton(selector);
  const matches = (path) => path === endpoint;
  if (method !== 'GET') await emptyWrite(selector, method, matches);
  await prepareInput(selector);
  const previous = count(method, endpoint);
  await startComposition(client, text);
  await confirmComposition(client, selector, text);
  await pause(100);
  assert.equal(count(method, endpoint), previous, `${selector}: Enter de composición ejecutó una acción`);
  assert.equal(await page.$eval(selector, (field) => field.value), text, `${selector}: se perdió el texto compuesto`);

  phase = `${language}: ${selector} envío normal`;
  await sendOnce(selector, method, matches, text, param, method !== 'GET');
  await clickOnce(selector, method, matches, text + '二', param);
  await clickWhileComposing(client, selector, method, matches, text + '三', param, bodyField);
}

try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
  assert.equal(session.user.role, 'ADMIN');
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url()), method = request.method(), path = url.pathname;
    if (!path.startsWith('/api/')) { void request.continue().catch(() => {}); return; }
    requests.push({ method, path, query: url.search });
    if (held && held.method === method && held.match(path)) {
      held.request = request;
      writes.push({ method, path });
      return;
    }
    if (method === 'GET' && path === '/api/auth/me') { void reply(request, 200, fakeUser); return; }
    if (method === 'GET' && path === '/api/moderation/log') {
      void reply(request, 200, { items: [logEntry], page: 0, size: 15, totalElements: 1, totalPages: 1 }); return;
    }
    if (method === 'GET' && path === '/api/admin/tags') { void reply(request, 200, tags); return; }
    if (method === 'GET' && path === '/api/search/quick') { void reply(request, 200, suggestions); return; }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      if (!['/api/presence/ping', '/api/notifications/stream-ticket', '/api/members/me/settings'].includes(path)) {
        writes.push({ method, path });
        if (!['/api/tags/salud-mental', '/api/admin/tags/salud-mental/aliases', '/api/admin/word-filters',
          '/api/members/nube_tinta/wall'].includes(path) && !/^\/api\/profile-posts\/[^/]+\/comments$/.test(path)) {
          unexpected.push(`${method} ${path}`);
        }
      }
      void reply(request, 503, {}); return;
    }
    void request.continue().catch(() => {});
  });
  const client = await page.createCDPSession();

  for (const width of widths) {
    const viewportHeight = height || (width < 600 ? 844 : 900);
    await page.setViewport({ width, height: viewportHeight });
    for (const language of ['es', 'en']) {
      fakeUser = { ...session.user, lang: language };
      await page.evaluate(({ token, user, lang }) => {
        localStorage.setItem('serenity.lang', lang);
        sessionStorage.setItem('serenity.session', JSON.stringify({ token, user }));
      }, { token: session.token, user: fakeUser, lang: language });

      await nativeCase(client, { path: '/moderacion?pestana=registro', selector: '#log-moderator-filter',
        method: 'GET', endpoint: '/api/moderation/log', param: 'moderator', language });
      await nativeCase(client, { path: '/busqueda', selector: '.search-box input',
        method: 'GET', endpoint: '/api/search', param: 'q', language });
      await nativeCase(client, { path: '/admin', selector: 'app-admin .search-row input',
        method: 'GET', endpoint: '/api/search', param: 'q', language });
      await nativeCase(client, { path: '/admin?pestana=seguridad', selector: '.audit-toolbar input[name="actor"]',
        method: 'GET', endpoint: '/api/admin/audit', param: 'actor', language });
      await nativeCase(client, { path: '/admin?pestana=registros', selector: '.records-toolbar input[name="actor"]',
        method: 'GET', endpoint: '/api/admin/records/deleted', param: 'actor', language });
      await nativeCase(client, { path: '/admin?pestana=automoderacion', selector: 'app-word-filters input[name="pattern"]',
        method: 'POST', endpoint: '/api/admin/word-filters', bodyField: 'pattern', language });
      {
        phase = `${language}: elegir acción de automoderación`;
        await dismissPreviousErrors();
        const path = '/api/admin/word-filters', selector = 'app-word-filters input[name="pattern"]';
        const previous = count('POST', path);
        await page.select('app-word-filters select[name="action"]', 'BLOCK');
        await pause(100);
        assert.equal(count('POST', path), previous, 'Cambiar la acción no debe guardar la regla');
        await prepareInput(selector, 'ejemplo');
        const sent = page.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname === path);
        await clickSubmit(selector);
        assert.deepEqual(JSON.parse((await sent).postData()), { pattern: 'ejemplo', action: 'BLOCK' });
        await pause(100);
        assert.equal(count('POST', path), previous + 1);
      }
      await nativeCase(client, { path: '/admin?pestana=etiquetas', selector: '.tag-search input',
        method: 'GET', endpoint: '/api/admin/tags', param: 'q', language });

      // Editores de etiquetas: la entrada IME no renombra ni crea sinónimos.
      phase = `${language}: renombrar etiqueta`;
      await page.click('#rename-salud-mental');
      const title = '.managed-tag-rename-form input', titlePath = '/api/tags/salud-mental';
      await page.waitForSelector(title, { visible: true });
      await page.waitForFunction((sel) => document.activeElement === document.querySelector(sel), {}, title);
      await prepareInput(title); await checkButton(title); await emptyWrite(title, 'PUT', (path) => path === titlePath);
      assert(await page.$eval(title, (field) => field.closest('form').querySelector('button[type="submit"]').disabled));
      await escapeWhileComposing(client, title, '新しい名前');
      await prepareInput(title);
      let previous = count('PUT', titlePath);
      await startComposition(client, '新しい名前'); await confirmComposition(client, title, '新しい名前'); await pause(100);
      assert.equal(count('PUT', titlePath), previous);
      await sendOnce(title, 'PUT', (path) => path === titlePath, '新しい名前', null, true);
      await clickOnce(title, 'PUT', (path) => path === titlePath, '別の名前', null);
      await clickWhileComposing(client, title, 'PUT', (path) => path === titlePath, '日本語の名前', null, 'title');
      await clickVisible('.managed-tag-rename-form .btn-ghost');
      await page.waitForFunction(() => document.activeElement === document.querySelector('#rename-salud-mental'));
      phase = `${language}: sinónimo`;
      await page.click('#alias-salud-mental');
      const alias = '.managed-tag-alias-form input', aliasPath = '/api/admin/tags/salud-mental/aliases';
      await page.waitForSelector(alias, { visible: true });
      await page.waitForFunction((sel) => document.activeElement === document.querySelector(sel), {}, alias);
      await prepareInput(alias); await checkButton(alias); await emptyWrite(alias, 'POST', (path) => path === aliasPath);
      await escapeWhileComposing(client, alias, 'sinonimo');
      await prepareInput(alias);
      previous = count('POST', aliasPath);
      await startComposition(client, 'sinonimo'); await confirmComposition(client, alias, 'sinonimo'); await pause(100);
      assert.equal(count('POST', aliasPath), previous);
      await sendOnce(alias, 'POST', (path) => path === aliasPath, 'sinonimo', null, true);
      await clickOnce(alias, 'POST', (path) => path === aliasPath, 'otra-palabra', null);
      await clickWhileComposing(client, alias, 'POST', (path) => path === aliasPath, 'otra-palabra-dos', null, 'alias');
      await clickVisible('.managed-tag-alias-form .btn-ghost');
      await page.waitForFunction(() => document.activeElement === document.querySelector('#alias-salud-mental'));

      phase = `${language}: comentario del muro`;
      await navigate('/miembros/nube_tinta', '#profile-wall [id^="wall-comment-"]', language);
      const commentButton = await page.$eval('#profile-wall [id^="wall-comment-"]', (button) => '#' + button.id);
      await page.click(commentButton);
      const comment = '#profile-wall .comment-composer input';
      await page.waitForSelector(comment, { visible: true });
      await page.waitForFunction((sel) => document.activeElement === document.querySelector(sel), {}, comment);
      const isComment = (path) => /^\/api\/profile-posts\/[^/]+\/comments$/.test(path);
      const commentCount = () => requests.filter((request) => request.method === 'POST' && isComment(request.path)).length;
      await prepareInput(comment); await checkButton(comment); await emptyWrite(comment, 'POST', isComment);
      assert(await page.$eval(comment, (field) => field.closest('form').querySelector('button[type="submit"]').disabled));
      await prepareInput(comment);
      previous = commentCount();
      await startComposition(client, '日本語'); await confirmComposition(client, comment, '日本語'); await pause(100);
      assert.equal(commentCount(), previous, 'El comentario no debe publicarse al confirmar el IME');
      await sendOnce(comment, 'POST', isComment, '日本語', null, true);
      await clickOnce(comment, 'POST', isComment, 'Otro comentario', null);
      await clickWhileComposing(client, comment, 'POST', isComment, '日本語のコメント', null, 'body');
      await clickVisible('#profile-wall .comment-composer button[type="button"]');
      await page.waitForFunction((sel) => document.activeElement === document.querySelector(sel), {}, commentButton);

      // El editor enriquecido también conserva el borrador frente a Ctrl+Enter en composición.
      phase = `${language}: editor del muro`;
      const editor = '#profile-wall .wall-composer textarea';
      const editorLayout = await page.$eval(editor, (field) => ({
        height: field.getBoundingClientRect().height, resize: getComputedStyle(field).resize,
      }));
      assert(editorLayout.height >= 24 && editorLayout.resize === 'vertical', 'El editor debe seguir siendo utilizable y redimensionable');
      await prepareInput(editor);
      previous = count('POST', '/api/members/nube_tinta/wall');
      await startComposition(client, '日本語'); await confirmComposition(client, editor, '日本語', 2); await pause(180);
      assert.equal(count('POST', '/api/members/nube_tinta/wall'), previous);
      assert.equal(await page.$eval(editor, (field) => field.value), '日本語');
      const sent = page.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname === '/api/members/nube_tinta/wall');
      await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control');
      await sent; await pause(180);
      assert.equal(count('POST', '/api/members/nube_tinta/wall'), previous + 1);
      await page.waitForFunction(() => !document.querySelector('#profile-wall .wall-composer > button')?.hasAttribute('aria-busy'));
      phase = `${language}: publicación con clic durante composición`;
      await dismissPreviousErrors();
      await prepareInput(editor);
      previous = count('POST', '/api/members/nube_tinta/wall');
      await startComposition(client, '日本語の投稿');
      const publishing = page.waitForRequest((request) => request.method() === 'POST'
        && new URL(request.url()).pathname === '/api/members/nube_tinta/wall');
      const publishButton = await page.$('#profile-wall .wall-composer > button');
      await clickReachable(publishButton); await publishButton.dispose();
      assert.equal(JSON.parse((await publishing).postData()).body, '日本語の投稿');
      assert((await page.$eval(editor, (field) => field.__imeTrace)).some((event) => event.type === 'compositionend'));
      await pause(100);
      assert.equal(count('POST', '/api/members/nube_tinta/wall'), previous + 1);

      phase = `${language}: búsqueda del encabezado`;
      if (width >= 768) {
        await navigate('/', '.header-search input', language);
        const search = '.header-search input';
        await prepareInput(search, 'calma'); await page.waitForSelector('.quick-results');
        await startComposition(client, '日'); await page.waitForSelector('.quick-results');
        await page.$eval('.quick-option', (option) => option.dispatchEvent(new MouseEvent('mouseenter')));
        const url = page.url();
        await confirmComposition(client, search, '日'); await pause(180);
        assert.equal(page.url(), url, 'Una sugerencia no debe abrirse al confirmar el IME');
        await page.waitForSelector('.quick-results');
        await page.$eval('.quick-option', (option) => option.dispatchEvent(new MouseEvent('mouseenter')));
        const prevented = await page.$eval(search, (field) => {
          const event = new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true });
          field.dispatchEvent(event); return event.defaultPrevented;
        });
        assert.equal(prevented, false, 'La alternativa de Safari no debe cancelar la confirmación del IME');
        assert.equal(page.url(), url);
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => location.pathname === '/t/4');
      } else {
        await navigate('/', '.search-toggle', language);
        await page.$eval('.search-toggle', (button) => button.click());
        const search = '.search-bar input';
        await page.waitForSelector(search, { visible: true }); await prepareInput(search); await checkButton(search);
        const url = page.url();
        await startComposition(client, '日本語'); await confirmComposition(client, search, '日本語'); await pause(180);
        assert.equal(page.url(), url, 'La búsqueda móvil no debe enviarse al confirmar el IME');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => location.pathname === '/busqueda');
        assert.equal(new URL(page.url()).searchParams.get('q'), '日本語');
      }
      assert.deepEqual(unexpected, []);
      assert.deepEqual(errors, []);
      console.log(`${width}×${viewportHeight}px / letra ${font}px / ${language}: composición, Enter, clic, foco y envíos únicos OK (escrituras interceptadas)`);
    }
  }
  assert(writes.length > 0, 'La prueba debe comprobar también los envíos explícitos');
} catch (error) {
  const state = await page.evaluate(() => ({ lang: document.documentElement.lang, stored: localStorage.getItem('serenity.lang'),
    sessionLanguage: JSON.parse(sessionStorage.getItem('serenity.session') || 'null')?.user?.lang,
    active: document.activeElement?.outerHTML.slice(0, 300), text: document.querySelector('main')?.innerText.slice(0, 1800),
    fields: [...document.querySelectorAll('main form input')].map((el) => ({ name: el.name, value: el.value })) }));
  console.error(`Fase: ${phase}; URL: ${page.url()}; estado: ${JSON.stringify(state)}; errores: ${JSON.stringify(errors)}; últimas peticiones: ${JSON.stringify(requests.slice(-12))}`);
  throw error;
} finally {
  await browser.close();
}
