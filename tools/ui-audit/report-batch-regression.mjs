// Una cola larga, respuestas lentas y fallos simulados. La sesión es de demo;
// todas las escrituras API posteriores se interceptan y nunca llegan al servidor.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_REPORT_WIDTHS ?? '1366,390').split(',').map(Number);
const font = Number(process.env.SERENITY_REPORT_FONT ?? 16);
const forcedHeight = process.env.SERENITY_REPORT_HEIGHT ? Number(process.env.SERENITY_REPORT_HEIGHT) : null;
if (widths.some((width) => !Number.isInteger(width) || width < 240)
    || !Number.isFinite(font) || font < 12 || (forcedHeight !== null && forcedHeight < 200)) {
  throw new Error('Anchos, altura o tamaño de letra inválidos');
}

const browser = await launch({ width: widths[0], height: forcedHeight ?? 900 }, { defaultFontSize: font });
const page = await browser.newPage();
const errors = [], unexpected = [], held = new Set();
page.on('pageerror', (error) => errors.push(error.message));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const respond = (request, status, body) => request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
const finish = async (request, status, body) => { held.delete(request); await respond(request, status, body); };
const waiters = { bulk: [], single: [] }, queues = { bulk: [], single: [] };
function hold(kind, request) {
  held.add(request);
  const resolve = waiters[kind].shift();
  if (resolve) resolve(request); else queues[kind].push(request);
}
function nextRequest(kind) {
  if (queues[kind].length) return Promise.resolve(queues[kind].shift());
  return new Promise((resolve, reject) => {
    const receive = (request) => { clearTimeout(timer); resolve(request); };
    const timer = setTimeout(() => {
      const index = waiters[kind].indexOf(receive);
      if (index !== -1) waiters[kind].splice(index, 1);
      reject(new Error(`No llegó la operación ${kind} después de confirmar`));
    }, 8000);
    waiters[kind].push(receive);
  });
}
const report = (id) => ({
  id, postId: null, threadId: 4, threadTitle: `Caso ${id} ${'palabra_larga_'.repeat(6)}`,
  reporterUsername: 'lectora', reason: `Motivo ${id}: ${'sin_separaciones_'.repeat(6)}`,
  category: 'RULE_BREAK', status: 'OPEN', resolutionNote: null, handledByUsername: null,
  createdAt: '2026-09-01T12:00:00Z', handledAt: null, contextType: 'HILO', contextLabel: 'Caso', contextOwner: null,
  content: { authorUsername: 'autora_demo', excerpt: 'Un fragmento simulado para revisar con calma.',
    sensitive: false, createdAt: '2026-09-01T12:00:00Z' },
});
let reports = [], bulkPosts = 0, singlePosts = 0;

async function language(lang) {
  await page.$eval(`.lang-switch button:${lang === 'es' ? 'first' : 'last'}-child`, (button) => button.click());
  await page.waitForFunction((value) => document.documentElement.lang === value, {}, lang);
  const expected = lang === 'es' ? 'Seleccionar abiertas de esta página' : 'Select open reports on this page';
  await page.waitForFunction((value) => document.querySelector('.select-all')?.textContent.includes(value), {}, expected);
}
async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center', behavior: 'instant' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function acceptConfirmation() {
  await page.waitForSelector('.confirm-dialog');
  // The dialog puts its initial focus on Cancel asynchronously. Wait for that
  // before focusing Confirm, or the pending autofocus can cancel instead.
  await page.waitForFunction(() => !!document.activeElement?.closest('.confirm-dialog'));
  await activate('.confirm-actions button:last-child');
}
async function pick(id, block = 'center') {
  await page.$eval(`#report-${id} .pick`, (element, alignment) => {
    element.scrollIntoView({ block: alignment, behavior: 'instant' }); element.focus({ preventScroll: true });
  }, block);
  await page.keyboard.press('Space');
}
async function focusVisible(selector, { button = false } = {}) {
  const result = await page.$eval(selector, (element) => {
    const box = element.getBoundingClientRect(), header = document.querySelector('.site-header')?.getBoundingClientRect();
    const dock = document.querySelector('.mobile-dock')?.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    const style = getComputedStyle(element);
    const limit = dock && dock.width && dock.top < innerHeight ? dock.top : innerHeight;
    return { text: element.textContent.trim(), x: box.left, right: box.right, top: box.top, bottom: box.bottom,
      width: box.width, height: box.height, header: header?.bottom ?? 0, limit,
      focus: document.activeElement === element || element.contains(document.activeElement),
      hit: !!hit && (element === hit || element.contains(hit)), border: parseFloat(style.borderTopWidth),
      icon: !!element.querySelector('app-icon svg') };
  });
  assert(result.focus && result.hit && result.x >= -1 && result.right <= page.viewport().width + 1
    && result.top >= result.header - 1 && result.bottom <= result.limit + 1,
  `Foco tapado o fuera de pantalla en ${selector}: ${JSON.stringify(result)}`);
  if (button) assert(result.text && result.width >= 24 && result.height >= 24 && result.border >= 1 && result.icon,
    `Acción sin texto, icono, contorno o tamaño: ${JSON.stringify(result)}`);
}
async function noOverflow() {
  const result = await page.evaluate(() => {
    const regions = [...document.querySelectorAll('.report-card, .bulk-bar, .filter-row')];
    const violations = [];
    for (const region of regions) {
      const outer = region.getBoundingClientRect();
      const walker = document.createTreeWalker(region, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const text = walker.currentNode.textContent.trim();
        if (!text) continue;
        const range = document.createRange(); range.selectNodeContents(walker.currentNode);
        for (const rect of range.getClientRects()) {
          if (rect.width && (rect.left < outer.left - 1 || rect.right > outer.right + 1 || rect.left < -1 || rect.right > innerWidth + 1)) {
            violations.push({ text: text.slice(0, 45), left: rect.left, right: rect.right, region: region.className });
          }
        }
      }
    }
    for (const button of document.querySelectorAll('.bulk-bar button')) {
      const box = button.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(button);
      for (const rect of range.getClientRects()) {
        if (rect.width && (rect.left < box.left - 1 || rect.right > box.right + 1)) {
          violations.push({ text: button.textContent.trim(), left: rect.left, right: rect.right, region: 'botón de lote' });
        }
      }
    }
    return { width: innerWidth, document: document.documentElement.scrollWidth, violations };
  });
  assert(result.document <= result.width + 1 && !result.violations.length, `Desborde de la cola: ${JSON.stringify(result)}`);
}
async function contrast() {
  const results = await page.evaluate(() => {
    const html = document.documentElement, theme = html.getAttribute('data-theme'), calm = html.classList.contains('calm-mode');
    const freeze = document.createElement('style');
    freeze.textContent = '*,*::before,*::after{transition-duration:0s!important;animation-duration:0s!important}'; document.head.append(freeze);
    const parse = (color) => {
      const numbers = (color.match(/[\d.]+/g) || []).map(Number);
      if (color.startsWith('color(srgb')) return [numbers[0] * 255, numbers[1] * 255, numbers[2] * 255, numbers[3] ?? 1];
      return numbers.length < 3 ? [0, 0, 0, 0] : [numbers[0], numbers[1], numbers[2], numbers[3] ?? 1];
    };
    const blend = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
    const luminance = (color) => {
      const linear = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * linear(color[0]) + 0.7152 * linear(color[1]) + 0.0722 * linear(color[2]);
    };
    const results = [];
    for (const [name, isCalm] of [['light', false], ['dark', false], ['light', true], ['dark', true]]) {
      html.setAttribute('data-theme', name); html.classList.toggle('calm-mode', isCalm);
      for (const selector of ['.bulk-count', '.bulk-count strong', '.bulk-note-field label', '.bulk-note',
        '.bulk-bar .btn-primary', '.bulk-bar .btn-ghost']) {
        const element = document.querySelector(selector), layers = [];
        for (let node = element; node; node = node.parentElement) {
          const color = parse(getComputedStyle(node).backgroundColor);
          if (color[3] > 0) layers.unshift(color);
          if (color[3] === 1) break;
        }
        const bg = layers.reduce((base, layer) => blend(layer, base), [255, 255, 255, 1]);
        const fg = blend(parse(getComputedStyle(element).color), bg);
        const [high, low] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
        results.push({ selector, theme: `${isCalm ? 'calm-' : ''}${name}`, ratio: (high + 0.05) / (low + 0.05) });
      }
    }
    if (theme === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', theme);
    html.classList.toggle('calm-mode', calm); freeze.remove(); return results;
  });
  for (const result of results) assert(result.ratio >= 4.5,
    `Contraste insuficiente ${result.selector} ${result.theme}: ${result.ratio.toFixed(2)}:1`);
}

try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url()), method = request.method();
    if (method === 'GET' && url.pathname === '/api/reports') {
      const filter = url.searchParams.get('status'), pageNumber = Number(url.searchParams.get('page') ?? 0);
      const items = reports.filter((item) => !filter || item.status === filter), size = 15;
      void respond(request, 200, { items: items.slice(pageNumber * size, (pageNumber + 1) * size),
        page: pageNumber, size, totalElements: items.length, totalPages: Math.ceil(items.length / size) }); return;
    }
    if (method === 'POST' && url.pathname === '/api/reports/bulk') { bulkPosts++; hold('bulk', request); return; }
    if (method === 'POST' && url.pathname === '/api/reports/1/resolve') { singlePosts++; hold('single', request); return; }
    if (url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      if (!['/api/presence/ping', '/api/notifications/stream-ticket', '/api/members/me/settings'].includes(url.pathname)) {
        unexpected.push(`${method} ${url.pathname}`);
      }
      void respond(request, url.pathname === '/api/notifications/stream-ticket' ? 503 : 200, {}); return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) for (const lang of ['es', 'en']) {
    const height = forcedHeight ?? (width < 500 ? 844 : 900);
    reports = Array.from({ length: 15 }, (_, i) => report(i + 1));
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.goto(base + '/moderacion?pestana=denuncias', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#report-15 .pick'); await language(lang);
    await noOverflow();
    const target = await page.$eval('#report-7 .report-pick', (element) => {
      const r = element.getBoundingClientRect(); return { width: r.width, height: r.height, border: parseFloat(getComputedStyle(element).borderTopWidth) };
    });
    assert(target.width >= 44 && target.height >= 44 && target.border >= 1, `Casilla difícil de pulsar: ${JSON.stringify(target)}`);

    // The first selection appears near the header. It must not cover the
    // very checkbox that still has keyboard focus.
    await pick(7, height < 400 ? 'center' : 'start');
    await page.waitForSelector('.bulk-bar'); await pause(300);
    await focusVisible('#report-7 .report-pick');
    const geometry = await page.$eval('.bulk-bar', (bar) => {
      const b = bar.getBoundingClientRect(), check = document.querySelector('#report-7 .report-pick').getBoundingClientRect();
      return { position: getComputedStyle(bar).position, top: b.top, bottom: b.bottom, checkTop: check.top,
        header: document.querySelector('.site-header').getBoundingClientRect().bottom };
    });
    if (geometry.position === 'sticky') {
      assert(geometry.top >= geometry.header && geometry.checkTop >= geometry.bottom - 1,
        `La barra tapa la cabecera o la casilla: ${JSON.stringify(geometry)}`);
    }
    assert(await page.$eval('.select-all input', (input) => !input.checked && input.indeterminate));
    assert((await page.$eval('.report-selection-status', (node) => node.textContent)).includes('1'));
    await noOverflow(); await contrast();

    // Tab through the actual controls; a small viewport may scroll the bar
    // itself or the document, but no focused action may be clipped.
    await page.$eval('.bulk-note', (field) => { field.scrollIntoView({ block: 'center', behavior: 'instant' }); field.focus(); });
    await focusVisible('.bulk-note');
    for (const selector of ['.bulk-bar .btn-primary', '.bulk-bar .btn-ghost:not(.bulk-clear)', '.bulk-clear']) {
      await page.keyboard.press('Tab'); await pause(80); await focusVisible(selector, { button: true });
    }
    await activate('.bulk-bar .btn-primary');
    await page.waitForSelector('.confirm-dialog');
    await page.waitForFunction(() => !!document.activeElement?.closest('.confirm-dialog'));
    await page.keyboard.press('Escape'); await page.waitForSelector('.confirm-dialog', { hidden: true });
    assert(await page.$eval('#report-7 .pick', (input) => input.checked), 'Escape cierra solo la confirmación');
    await page.$eval('.user-btn', (button) => { button.focus(); button.click(); });
    await page.waitForSelector('.account-menu'); await page.waitForFunction(() => !!document.activeElement?.closest('.account-menu'));
    await page.keyboard.press('Escape'); await page.waitForSelector('.account-menu', { hidden: true });
    assert(await page.$eval('#report-7 .pick', (input) => input.checked), 'Escape cierra solo el menú de cuenta');

    await pick(15); await pause(200);
    await activate('.bulk-clear'); await page.waitForSelector('.bulk-bar', { hidden: true });
    await page.waitForFunction(() => document.activeElement === document.querySelector('#report-15 .pick'));
    await focusVisible('#report-15 .report-pick');

    // A failed batch keeps the note, selection, focus and the single-send lock.
    await pick(7); await page.waitForSelector('.bulk-bar');
    await page.$eval('.bulk-note', (field) => { field.value = 'nota común simulada'; field.dispatchEvent(new Event('input', { bubbles: true })); });
    await activate('.bulk-bar .btn-primary'); await acceptConfirmation();
    const failed = await nextRequest('bulk'), sent = bulkPosts;
    assert.deepEqual(JSON.parse(failed.postData()), { ids: [7], action: 'RESOLVE', note: 'nota común simulada' });
    await page.waitForFunction(() => document.querySelector('.bulk-bar .btn-primary')?.getAttribute('aria-busy') === 'true');
    assert(await page.$eval('.bulk-note', (field) => field.readOnly));
    await page.$eval('.bulk-bar .btn-primary', (button) => button.click());
    assert.equal(bulkPosts, sent, 'Un lote ocupado no se envía dos veces');
    await finish(failed, 503, { detail: 'Fallo simulado de lote' });
    await page.waitForFunction(() => document.body.textContent.includes('Fallo simulado de lote'));
    assert(await page.$eval('#report-7 .pick', (input) => input.checked));
    assert.equal(await page.$eval('.bulk-note', (field) => field.value), 'nota común simulada');
    assert(await page.$eval('.bulk-bar .btn-primary', (button) => document.activeElement === button));

    await activate('.bulk-bar .btn-primary'); await acceptConfirmation();
    const success = await nextRequest('bulk');
    reports = reports.map((item) => item.id === 7 ? { ...item, status: 'RESOLVED' } : item);
    await finish(success, 200, { requested: 1, processed: 1, skipped: 0 });
    await page.waitForSelector('#report-7', { hidden: true });
    await page.waitForFunction(() => document.activeElement?.id === 'report-8');
    assert.equal(await page.$('.bulk-bar'), null);
    const focusedRow = await page.$eval('#report-8', (row) => ({ top: row.getBoundingClientRect().top,
      header: document.querySelector('.site-header').getBoundingClientRect().bottom }));
    assert(focusedRow.top >= focusedRow.header - 2, `La fila enfocada queda bajo la cabecera: ${JSON.stringify(focusedRow)}`);

    // A decision from an old filter may force a reread, but it must neither
    // clear a newly selected batch nor display an obsolete toast.
    await activate('#report-1 .resolution .btn-primary'); await acceptConfirmation();
    const pending = await nextRequest('single'), sentSingle = singlePosts;
    await activate('.filter-row .chip:last-of-type'); await page.waitForSelector('#report-2 .pick');
    await pick(2); await page.waitForSelector('.bulk-bar');
    await page.$eval('.bulk-note', (field) => { field.value = 'borrador posterior'; field.dispatchEvent(new Event('input', { bubbles: true })); });
    assert(await page.$eval('.bulk-bar .btn-primary', (button) => button.disabled));
    assert(await page.$('.bulk-wait'));
    reports = reports.map((item) => item.id === 1 ? { ...item, status: 'RESOLVED' } : item);
    await finish(pending, 200, reports[0]);
    await page.waitForFunction(() => document.querySelector('#report-2 .pick')?.checked
      && document.querySelector('.bulk-note')?.value === 'borrador posterior'
      && !document.querySelector('.bulk-bar .btn-primary')?.disabled);
    assert.equal(singlePosts, sentSingle);
    assert(!(await page.$eval('body', (node) => node.textContent)).includes(lang === 'es' ? 'Denuncia resuelta.' : 'Report resolved.'));
    await noOverflow();

    // Closing the last page must navigate back to the last page that exists.
    reports = Array.from({ length: 17 }, (_, i) => report(i + 1));
    await page.goto(base + '/moderacion?pestana=denuncias', { waitUntil: 'networkidle2' });
    await page.waitForSelector('app-pagination');
    await page.evaluate(() => {
      const button = [...document.querySelectorAll('app-pagination button.page')].find((item) => item.textContent.trim() === '2');
      if (!button) throw new Error('No aparece la segunda página');
      button.click();
    });
    await page.waitForSelector('#report-16 .pick');
    await page.$eval('.select-all input', (input) => { input.scrollIntoView({ block: 'center' }); input.focus(); });
    await page.keyboard.press('Space'); await page.waitForSelector('.bulk-bar');
    assert(await page.$eval('.select-all input', (input) => input.checked && !input.indeterminate));
    await activate('.bulk-bar .btn-ghost:not(.bulk-clear)'); await acceptConfirmation();
    const last = await nextRequest('bulk'), body = JSON.parse(last.postData());
    assert.deepEqual(body.ids.sort((a, b) => a - b), [16, 17]);
    reports = reports.map((item) => item.id >= 16 ? { ...item, status: 'DISMISSED' } : item);
    await finish(last, 200, { requested: 2, processed: 2, skipped: 0 });
    await page.waitForSelector('#report-1 .pick');
    assert.equal(await page.evaluate(() => window.ng.getComponent(document.querySelector('app-moderation')).reportPage()), 0);
    await noOverflow();
    console.log(`${width}×${height} / ${font}px / ${lang}: lote, foco, capas, errores, concurrencia y paginación OK`);
  }
  assert.deepEqual(unexpected, [], 'Ninguna escritura de moderación debe llegar a la API');
  assert.deepEqual(errors, [], 'Sin errores JavaScript');
} finally {
  for (const request of held) await respond(request, 503, {});
  await browser.close();
}
