// Datos simulados y escrituras interceptadas: nunca modera hilos reales.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_CATEGORY_WIDTHS ?? '1366,390').split(',').map(Number);
const font = Number(process.env.SERENITY_CATEGORY_FONT ?? 16);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(font) || font < 12) {
  throw new Error('Anchos o tamaño de letra inválidos');
}
const browser = await launch({ width: widths[0], height: 900 }, { defaultFontSize: font });
const errors = [], unexpected = [], held = new Set();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const respond = (request, status, body) => request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
const finish = async (request, status, body) => { held.delete(request); await respond(request, status, body); };
const language = async (page, lang) => {
  await page.$eval(`.lang-switch button:${lang === 'es' ? 'first' : 'last'}-child`, (button) => button.click());
  await page.waitForFunction((expected) => document.documentElement.lang === expected, {}, lang);
};
const navigate = async (page, destination) => {
  await page.evaluate((path) => window.ng.getComponent(document.querySelector('app-root')).router.navigateByUrl(path), destination);
};
const activate = async (page, selector) => {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Enter');
};
const pick = async (page, id) => {
  await page.$eval(`#category-pick-${id}`, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Space');
};

async function noOverflow(page) {
  const value = await page.$eval('app-category', (root) => {
    const outliers = [...root.querySelectorAll('*')].map((element) => ({ element, rect: element.getBoundingClientRect() }))
      .filter(({ element, rect }) => rect.width > 0 && getComputedStyle(element).visibility !== 'hidden'
        && (rect.left < -1 || rect.right > innerWidth + 1))
      .map(({ element, rect }) => ({ tag: element.tagName, class: String(element.className), left: rect.left, right: rect.right }));
    const lines = [], walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(walker.currentNode);
      for (const rect of range.getClientRects()) if (rect.width && (rect.left < -1 || rect.right > innerWidth + 1)) {
        lines.push({ text: walker.currentNode.textContent.trim().slice(0, 50), left: rect.left, right: rect.right });
      }
    }
    return { width: innerWidth, page: document.documentElement.scrollWidth, outliers, lines };
  });
  assert(value.page <= value.width + 1 && !value.outliers.length && !value.lines.length,
    `La categoría desborda: ${JSON.stringify(value)}`);
}

async function reachableBar(page) {
  const bounds = await page.$eval('.inline-mod-bar', (bar) => {
    const rect = bar.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, height: innerHeight };
  });
  assert(bounds.top >= -1 && bounds.bottom <= bounds.height + 1, `Barra fuera de pantalla: ${JSON.stringify(bounds)}`);
  const buttons = await page.$$('.inline-mod-bar button');
  assert.equal(buttons.length, 6);
  for (const button of buttons) {
    await button.evaluate((element) => element.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    const result = await button.evaluate((element) => {
      const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return { label: element.textContent.trim(), width: rect.width, height: rect.height, top: rect.top, bottom: rect.bottom,
        viewport: innerHeight, border: parseFloat(style.borderTopWidth), icon: !!element.querySelector('app-icon svg'),
        reachable: !!hit && element.contains(hit) };
    });
    assert(result.label && result.width >= 24 && result.height >= 24 && result.border >= 1 && result.icon
      && result.top >= -1 && result.bottom <= result.viewport + 1 && result.reachable,
    `Acción tapada o incompleta: ${JSON.stringify(result)}`);
  }
}

try {
  // La acción privada está a la vista del visitante y solo al pulsarla abre el acceso.
  const guest = await browser.newPage();
  await spanish(guest);
  guest.on('pageerror', (error) => errors.push(error.message));
  const guestWrites = [];
  await guest.setRequestInterception(true);
  guest.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method()) && path.startsWith('/api/')) {
      guestWrites.push(`${request.method()} ${path}`); void request.abort().catch(() => {});
    } else { void request.continue().catch(() => {}); }
  });
  for (const width of widths) for (const lang of ['es', 'en']) {
    await guest.setViewport({ width, height: width <= 600 ? 844 : 900 });
    await guest.goto(base + '/c/ansiedad', { waitUntil: 'networkidle2' });
    await guest.waitForSelector('.thread-row'); await language(guest, lang); await noOverflow(guest);
    const link = await guest.$eval('a[href="/c/ansiedad/nuevo"]', (element) => {
      const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
      return { label: element.textContent.trim(), icon: !!element.querySelector('svg'), border: parseFloat(style.borderTopWidth),
        width: rect.width, height: rect.height };
    });
    assert(link.label && link.icon && link.border >= 1 && link.width >= 24 && link.height >= 24);
    await activate(guest, 'a[href="/c/ansiedad/nuevo"]');
    await guest.waitForFunction(() => location.pathname === '/login');
    assert.equal(new URL(guest.url()).searchParams.get('returnUrl'), '/c/ansiedad/nuevo');
    assert.equal(await guest.$('.feedback-outlet .card'), null);
    console.log(`${width}px / ${font}px / ${lang}: lectura pública y nuevo hilo sin escritura OK`);
  }
  assert.deepEqual(guestWrites, []);
  await guest.close();

  const listing = await fetch(`${api}/api/categories/ansiedad/threads?page=0&size=15&sort=last`).then((response) => response.json());
  const detail = await fetch(`${api}/api/threads/4?page=0&size=15`).then((response) => response.json());
  assert(listing.items.length && detail.id === 4, 'Faltan los datos de demostración');
  const sample = listing.items[0];
  let flags = new Map(), threadReads = 0, listReads = 0;
  const fakeItem = (id) => ({ ...sample, id, publicKey: null,
    title: id === 4 ? 'Una conversación para recuperar la calma con una palabra_muy_muy_larga_de_prueba'
      : `Una conversación de apoyo ${id}`, sticky: flags.get(id)?.sticky ?? false, locked: flags.get(id)?.locked ?? false });
  const fakePage = () => ({ ...listing, items: [4, 5, 6].map(fakeItem), totalElements: 3, totalPages: 1, page: 0 });
  const page = await browser.newPage();
  await spanish(page);
  page.on('pageerror', (error) => errors.push(error.message));
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname, method = request.method();
    if (method === 'GET' && path === '/api/categories/ansiedad/threads') {
      listReads++; void respond(request, 200, fakePage()); return;
    }
    if (method === 'GET' && path === '/api/threads/4') {
      threadReads++; void respond(request, 200, detail); return;
    }
    if (method === 'GET' && path === '/api/search/quick') {
      void respond(request, 200, {
        threads: [4, 5, 6, 7, 8].map((id) => ({ id, title: `Conversación ${id}`, categorySlug: 'ansiedad', replyCount: 0 })),
        members: [0, 1, 2, 3, 4].map((id) => ({ username: `miembro_${id}`, role: 'MEMBER', trophyPoints: 0 })),
      }); return;
    }
    if (method === 'POST' && /^\/api\/threads\/(4|5|6)\/moderate$/.test(path)) {
      held.add(request); return;
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && path.startsWith('/api/')) {
      if (!['/api/categories/ansiedad/visit', '/api/presence/ping', '/api/members/me/settings', '/api/notifications/stream-ticket'].includes(path)) {
        unexpected.push(`${method} ${path}`);
      }
      void respond(request, path === '/api/notifications/stream-ticket' ? 503 : 200, {}); return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) for (const lang of ['es', 'en']) {
    flags = new Map();
    await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
    await page.goto(base + '/c/ansiedad', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#category-pick-4'); await language(page, lang); await noOverflow(page);
    const checkbox = await page.$eval('#category-pick-4', (element) => {
      const rect = element.getBoundingClientRect(); return { width: rect.width, height: rect.height };
    });
    assert(checkbox.width >= 24 && checkbox.height >= 24);

    await pick(page, 4); await page.waitForSelector('.inline-mod-bar'); await pause(220);
    await noOverflow(page);
    await page.setViewport({ width, height: 240 }); await reachableBar(page);
    const desktopSearch = await page.$eval('.header-search', (form) => getComputedStyle(form).display !== 'none');
    if (desktopSearch) {
      await page.$eval('.header-search input', (input) => {
        input.focus(); input.value = 'calma'; input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.waitForSelector('.quick-results');
      for (let index = 0; index < 10; index++) await page.keyboard.press('ArrowDown');
      const search = await page.$eval('#quick-option-9', (option) => {
        const rect = option.getBoundingClientRect(), panel = option.closest('.quick-results').getBoundingClientRect();
        const hit = document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2);
        return { top: rect.top, bottom: rect.bottom, panelTop: panel.top, panelBottom: panel.bottom,
          reachable: !!hit && option.contains(hit) };
      });
      assert(search.top >= search.panelTop - 1 && search.bottom <= search.panelBottom + 1 && search.reachable,
        `La selección tapa las sugerencias: ${JSON.stringify(search)}`);
      await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
      assert(await page.$eval('.quick-more', (button) => document.activeElement === button));
      await page.keyboard.press('Escape'); await page.waitForSelector('.quick-results', { hidden: true });
      assert(await page.$eval('.header-search input', (input) => document.activeElement === input));
    } else {
      await activate(page, '.search-toggle'); await page.waitForSelector('.search-bar input');
      const search = await page.$eval('.search-bar button', (button) => {
        const rect = button.getBoundingClientRect(), hit = document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2);
        return { top: rect.top, bottom: rect.bottom, height: innerHeight, reachable: !!hit && button.contains(hit) };
      });
      assert(search.top >= 0 && search.bottom <= search.height && search.reachable,
        `La selección tapa la búsqueda: ${JSON.stringify(search)}`);
      await page.waitForFunction(() => document.activeElement === document.querySelector('.search-bar input'));
      await page.keyboard.press('Escape'); await page.waitForSelector('.search-bar', { hidden: true });
    }
    assert(await page.$eval('#category-pick-4', (element) => element.checked));
    await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
    await activate(page, '#category-batch-delete'); await page.waitForSelector('.confirm-dialog');
    await page.waitForFunction(() => document.querySelector('.confirm-dialog')?.contains(document.activeElement));
    await page.keyboard.press('/');
    assert(await page.$eval('.confirm-dialog', (element) => element.contains(document.activeElement)),
      'El atajo de búsqueda no debe sacar el foco del diálogo');
    await page.keyboard.press('Escape'); await page.waitForSelector('.confirm-dialog', { hidden: true });
    assert(await page.$eval('#category-pick-4', (element) => element.checked));
    await page.waitForFunction(() => document.activeElement?.id === 'category-batch-delete');
    await page.keyboard.press('Escape'); await page.waitForSelector('.inline-mod-bar', { hidden: true });
    await page.waitForFunction(() => document.activeElement?.id === 'category-pick-4');

    await pick(page, 4); await pick(page, 5);
    // Una persona puede elegir una acción antes de que venza el autofocus del diálogo.
    await page.evaluate(() => {
      window.__categoryFastFocus = false;
      const observer = new MutationObserver(() => {
        const confirm = document.querySelector('.confirm-dialog .confirm-actions button:last-child');
        if (!confirm) return;
        confirm.focus(); window.__categoryFastFocus = true; observer.disconnect();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    await activate(page, '#category-batch-lock'); await page.waitForSelector('.confirm-dialog');
    await page.waitForFunction(() => window.__categoryFastFocus === true);
    await pause(50);
    assert(await page.$eval('.confirm-actions button:last-child', (button) => document.activeElement === button),
      'El autofocus no debe desplazar una acción ya elegida dentro del diálogo');
    const first = page.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname === '/api/threads/4/moderate', { timeout: 10000 });
    const second = page.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname === '/api/threads/5/moderate', { timeout: 10000 });
    await page.keyboard.press('Enter');
    const [one, two] = await Promise.all([first, second]);
    await page.waitForFunction(() => document.activeElement?.id === 'category-batch-lock');
    flags.set(4, { sticky: false, locked: true });
    await finish(one, 200, fakeItem(4)); await finish(two, 503, { detail: 'offline' });
    await page.waitForFunction(() => document.querySelector('#category-pick-5')?.checked
      && !document.querySelector('#category-pick-4')?.checked && document.activeElement?.id === 'category-batch-lock');
    const notice = await page.$eval('.feedback-outlet .card--error .card-message', (element) => element.textContent.trim());
    assert(notice.includes('1') && (lang === 'es' ? notice.includes('No completados') : notice.includes('Not completed')));
    await activate(page, '.feedback-outlet .card-close'); await activate(page, '.inline-mod-clear');
    await page.waitForSelector('.inline-mod-bar', { hidden: true });

    // El bloqueo del lote también protege el mismo hilo al navegar a su página.
    await pick(page, 4); await activate(page, '#category-batch-pin'); await page.waitForSelector('.confirm-dialog');
    await page.waitForFunction(() => document.querySelector('.confirm-dialog')?.contains(document.activeElement));
    const write = page.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname === '/api/threads/4/moderate', { timeout: 10000 });
    await activate(page, '.confirm-actions button:last-child');
    const pending = await write;
    await navigate(page, '/t/4'); await page.waitForSelector('.mod-strip-btn[aria-busy="true"]');
    const before = threadReads;
    await activate(page, '.mod-strip-btn[aria-busy="true"]');
    assert.equal(await page.$('.confirm-dialog'), null);
    await finish(pending, 200, fakeItem(4));
    await page.waitForFunction(() => !!document.querySelector('.mod-strip-btn')
      && !document.querySelector('.mod-strip-btn[aria-busy="true"]'));
    assert(threadReads > before, 'El hilo debe releerse tras una respuesta de otra vista');
    assert.equal(await page.$('.feedback-outlet .card'), null, 'No anunciar resultados de la vista anterior');
    const reads = listReads;
    await navigate(page, '/c/ansiedad'); await page.waitForSelector('#category-pick-4');
    assert(listReads > reads, 'La categoría debe releerse al volver');
    await noOverflow(page);
    console.log(`${width}px / ${font}px / ${lang}: capas, reflujo, lote parcial, foco y bloqueo compartido OK`);
  }

  // El borrador de búsqueda nunca pasa a otra sesión, aunque se use la misma pestaña.
  const changeSession = () => page.evaluate(() => {
    const auth = window.ng.getComponent(document.querySelector('app-root')).auth;
    const session = { token: auth.token(), user: auth.user() };
    auth.logout(); auth.applyResponse(session);
  });
  await page.setViewport({ width: Math.max(1366, Math.ceil(font * 62.5) + 20), height: 900 });
  await page.goto(base + '/', { waitUntil: 'networkidle2' });
  await page.$eval('.header-search input', (input) => {
    input.focus(); input.value = 'consulta sensible'; input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForSelector('.quick-more'); await page.$eval('.quick-more', (button) => button.focus());
  await changeSession();
  await page.waitForFunction(() => {
    const input = document.querySelector('.header-search input');
    return input?.value === '' && document.activeElement === input && !document.querySelector('.quick-results');
  });
  await page.setViewport({ width: 320, height: 844 });
  await page.goto(base + '/', { waitUntil: 'networkidle2' });
  await activate(page, '.search-toggle'); await page.waitForSelector('.search-bar input');
  await page.waitForFunction(() => document.activeElement === document.querySelector('.search-bar input'));
  await page.keyboard.type('consulta sensible'); await changeSession();
  await page.waitForFunction(() => !document.querySelector('.search-bar')
    && document.activeElement === document.querySelector('.search-toggle')
    && document.querySelector('.header-search input')?.value === '');
  console.log('Búsqueda de escritorio y móvil: cambio de sesión borra la consulta y conserva el foco OK');
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
} finally {
  for (const request of held) await request.abort().catch(() => {});
  await browser.close();
}
