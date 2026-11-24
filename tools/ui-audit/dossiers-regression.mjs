// Inspector y fichas: Chromium usa una sesión real de admin, pero todos los
// datos y permisos del ensayo se simulan; las escrituras API se bloquean.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const user = process.env.SERENITY_ADMIN ?? 'admin';
const password = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';
const widths = (process.env.SERENITY_MODERATION_WIDTHS ?? '1366,390').split(',').map(Number);
const fontSize = Number(process.env.SERENITY_DOSSIER_FONT ?? 16);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(fontSize) || fontSize < 12) {
  throw new Error('Anchos o tamaño de letra inválidos');
}

const browser = await launch({ width: widths[0], height: 900 }, { defaultFontSize: fontSize });
const page = await browser.newPage();
const errors = [];
const writes = [];
page.on('pageerror', (error) => errors.push(error.message));
const counts = new Map();
const count = (key) => counts.get(key) ?? 0;
const bump = (key) => { const next = count(key) + 1; counts.set(key, next); return next; };
let phase = 'inspector';
let fakeUser = null;
let languageChange = false;
let sessionUser;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reply = (request, status, body, delay = 0) => {
  setTimeout(() => void request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {}), delay);
};
const dossier = (username) => ({
  username, role: 'MEMBER', staff: false, joinedAt: '2026-01-01T00:00:00Z', warningPoints: 3,
  warningCount: 1, noteCount: 0, contentReports: 1, openContentReports: 1, reportsFiled: 0,
  banned: false, bannedUntil: null, muted: false, mutedUntil: null, isolationCount: 0,
});
const report = (id, username) => ({
  id, postId: 100 + id, threadId: 4, threadTitle: 'Caso simulado', reporterUsername: 'lector',
  reason: 'Motivo de prueba', category: 'RULE_BREAK', status: 'OPEN', resolutionNote: null,
  handledByUsername: null, createdAt: '2026-09-01T12:00:00Z', handledAt: null,
  contextType: 'HILO', contextLabel: 'Caso', contextOwner: null,
  content: { authorUsername: username, excerpt: 'Mensaje de prueba', createdAt: '2026-09-01T12:00:00Z', sensitive: false },
});
const reports = ['caso_alfa', 'caso_beta', 'caso_gamma', 'caso_delta'].map((name, index) => report(index + 1, name));

async function typeValue(selector, value) {
  await page.$eval(selector, (input) => {
    input.focus();
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.type(selector, value);
}
async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function busy(selector) {
  await page.waitForFunction((target) => document.querySelector(target)?.getAttribute('aria-busy') === 'true', {}, selector);
  const state = await page.$eval(selector, (element) => ({
    focused: document.activeElement === element, disabled: element.disabled,
    ariaDisabled: element.getAttribute('aria-disabled'),
  }));
  assert.deepEqual(state, { focused: true, disabled: false, ariaDisabled: 'true' }, `${selector}: foco durante espera`);
}
async function control(selector) {
  const state = await page.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect();
    const css = getComputedStyle(element);
    return { width: rect.width, height: rect.height, border: parseFloat(css.borderTopWidth), icon: !!element.querySelector('app-icon svg') };
  });
  assert(state.width >= 24 && state.height >= 24 && state.border >= 1 && state.icon,
    `${selector}: botón sin tamaño, contorno o icono: ${JSON.stringify(state)}`);
}
async function noOverflow() {
  const overflow = await page.evaluate(() => ({
    viewport: innerWidth, width: document.documentElement.scrollWidth,
    culprits: [...document.querySelectorAll('body *')].flatMap((element) => {
      const rect = element.getBoundingClientRect();
      if (rect.right <= innerWidth + 1 || rect.width <= 0) return [];
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(parent).overflowX)) return [];
      }
      return [{ tag: element.tagName, className: String(element.className).slice(0, 100),
        label: element.getAttribute('aria-label'), parent: element.parentElement?.className,
        right: Math.round(rect.right), text: element.textContent.trim().slice(0, 60) }];
    }).slice(0, 20),
  }));
  assert(overflow.width <= overflow.viewport + 1, `Desborde horizontal: ${JSON.stringify(overflow)}`);
}

// Measure text on its composited background, with transitions frozen, in all themes.
async function contrast(selector) {
  const ratios = await page.$eval(selector, (element) => {
    const html = document.documentElement;
    const theme = html.getAttribute('data-theme');
    const calm = html.classList.contains('calm-mode');
    const freeze = document.createElement('style');
    freeze.textContent = '*,*::before,*::after{transition-duration:0s!important;animation-duration:0s!important}';
    document.head.append(freeze);
    const parse = (color) => {
      const n = (color.match(/[\d.]+/g) || []).map(Number);
      if (color.startsWith('color(srgb')) return [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1];
      return n.length < 3 ? [0, 0, 0, 0] : [n[0], n[1], n[2], n[3] ?? 1];
    };
    const blend = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
    const luminance = (rgb) => {
      const channel = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
    };
    const results = [];
    for (const [current, quiet] of [['light', false], ['dark', false], ['light', true], ['dark', true]]) {
      html.setAttribute('data-theme', current);
      html.classList.toggle('calm-mode', quiet);
      const layers = [];
      for (let node = element; node; node = node.parentElement) {
        const color = parse(getComputedStyle(node).backgroundColor);
        if (color[3] > 0) layers.unshift(color);
        if (color[3] === 1) break;
      }
      const background = layers.reduce((baseColor, layer) => blend(layer, baseColor), [255, 255, 255, 1]);
      const foreground = blend(parse(getComputedStyle(element).color), background);
      const [high, low] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      results.push({ theme: `${quiet ? 'calm-' : ''}${current}`, ratio: (high + 0.05) / (low + 0.05) });
    }
    if (theme === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', theme);
    html.classList.toggle('calm-mode', calm);
    freeze.remove();
    return results;
  });
  for (const { theme, ratio } of ratios) assert(ratio >= 4.5, `${selector} ${theme}: ${ratio.toFixed(2)}:1`);
}

async function changePermissions(role, permissions) {
  fakeUser = { ...sessionUser, role, permissions };
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

try {
  await spanish(page);
  await signIn(page, base, api, user, password);
  sessionUser = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')).user);
  assert.equal(sessionUser.role, 'ADMIN', 'La prueba necesita una sesión de administrador');
  await page.evaluateOnNewDocument(() => {
    const setItem = Storage.prototype.setItem;
    window.__dossierWrites = [];
    Storage.prototype.setItem = function (key, value) {
      window.__dossierWrites.push([key, String(value)]);
      return setItem.call(this, key, value);
    };
  });
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
      // The shell polls presence and requests an SSE ticket independently of
      // moderation. Block those too, but do not mistake them for our actions.
      const background = ['/api/presence/ping', '/api/notifications/stream-ticket'].includes(url.pathname);
      const language = languageChange && request.method() === 'PUT' && url.pathname === '/api/members/me/settings';
      if (!background && !language) { writes.push(`${request.method()} ${url.pathname}`); }
      reply(request, 503, {});
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/auth/me' && fakeUser) {
      reply(request, 200, fakeUser);
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/reports') {
      reply(request, 200, { items: reports, page: 0, size: 15, totalElements: reports.length, totalPages: 1 });
      return;
    }
    const context = url.pathname.match(/^\/api\/moderation\/users\/([^/]+)\/context$/);
    if (request.method() === 'GET' && context) {
      const name = decodeURIComponent(context[1]);
      const attempt = bump(`${phase}:context:${name}`);
      if (phase === 'inspector') {
        if (name === 'caso_no_existe') { reply(request, 404, {}, 1200); return; }
        if (name === 'caso_fallo' || (name === 'caso_alfa' && attempt === 1)) { reply(request, 503, {}, 900); return; }
        reply(request, 200, dossier(name), 900);
        return;
      }
      if (name === 'caso_gamma' && attempt === 1) { reply(request, 503, {}, 500); return; }
      const delay = name === 'caso_alfa' ? 2000 : name === 'caso_delta' ? 1800 : 750;
      reply(request, 200, dossier(name), delay);
      return;
    }
    const related = url.pathname.match(/^\/api\/moderation\/related\/([^/]+)$/);
    if (request.method() === 'GET' && related) {
      const name = decodeURIComponent(related[1]);
      const attempt = bump(`${phase}:related:${name}`);
      if (phase === 'inspector' && attempt === 1) { reply(request, 503, {}, 800); return; }
      const delay = phase === 'inspector' ? 900 : name === 'caso_beta' ? 750 : 1800;
      reply(request, 200, [], delay);
      return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) {
    counts.clear();
    fakeUser = null;
    phase = 'inspector';
    await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
    await page.goto(base + '/moderacion', { waitUntil: 'networkidle2' });
    await page.waitForSelector('.inspector-form');
    const input = '.inspector-form input';
    const submit = '.inspector-form button';
    await typeValue(input, 'caso_no_existe');
    await activate(submit);
    await busy(submit);
    await page.waitForSelector('.inspector-status[role="status"]');
    await contrast('.inspector-status');
    await typeValue(input, 'caso_beta');
    await page.waitForSelector('.inspector-error[role="alert"]');
    const notFound = await page.$eval('.inspector-error', (element) => element.textContent);
    assert(notFound.includes('caso_no_existe') && !notFound.includes('caso_beta') && notFound.includes('No se encontró'));
    await contrast('.inspector-error');
    await activate(submit);
    await busy(submit);
    await typeValue(input, 'otro_nombre');
    await page.waitForSelector('.inspector-result h3');
    assert.equal((await page.$eval('.inspector-result h3', (element) => element.textContent)).trim(), 'Ficha de caso_beta');
    assert.equal(await page.$eval(input, (element) => element.value), 'otro_nombre');
    await control(submit);
    await control('.inspector-result .context-flags a.row-action');
    await contrast('.inspector-result .flag.calm');
    await noOverflow();
    fs.mkdirSync('out', { recursive: true });
    await page.screenshot({ path: `out/dossier-inspector-${width}.png`, fullPage: true });

    await typeValue(input, 'caso_alfa');
    await activate(submit);
    await busy(submit);
    assert.equal(await page.$('.inspector-result'), null, 'No deja a la vista la ficha anterior durante otra búsqueda');
    await page.waitForSelector('.inspector-error[role="alert"]');
    const unavailable = await page.$eval('.inspector-error', (element) => element.textContent);
    assert(unavailable.includes('No se pudo cargar') && !unavailable.includes('No se encontró'));
    assert.equal(await page.$eval(submit, (element) => document.activeElement === element), true);
    await activate(submit);
    await busy(submit);
    await page.waitForSelector('.inspector-result .related-block button');
    const relatedButton = '.inspector-result .related-block button';
    await activate(relatedButton);
    await busy(relatedButton);
    await page.waitForSelector('.inspector-result .related-block [role="alert"]');
    assert.equal(await page.$eval(relatedButton, (element) => document.activeElement === element), true);
    assert.equal(await page.$('.inspector-result .related-block [role="status"]'), null, 'Un fallo no es una lista vacía');
    await activate(relatedButton);
    await busy(relatedButton);
    await page.waitForSelector('.inspector-result .related-block [role="status"]');
    assert.equal(await page.$eval('.inspector-result .related-block', (element) => document.activeElement === element), true);
    assert.equal(count('inspector:related:caso_alfa'), 2);

    phase = 'queue';
    await page.goto(base + '/moderacion?pestana=denuncias', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#report-1 .context-toggle');
    await activate('#report-1 .context-toggle');
    await activate('#report-2 .context-toggle');
    await activate('#report-1 .context-toggle');
    await page.waitForSelector('#report-1 .member-context [role="status"]');
    await wait(900);
    assert.equal(count('queue:context:caso_alfa'), 1, 'No duplica la ficha pendiente');
    assert.equal(count('queue:context:caso_beta'), 1);
    assert(await page.$('#report-1 .member-context [role="status"]'), 'La ficha activa sigue cargando');
    await page.waitForSelector('#report-1 .related-block button');
    await activate('#report-1 .related-block button');
    await busy('#report-1 .related-block button');
    await activate('#report-2 .context-toggle');
    await page.waitForSelector('#report-2 .related-block button');
    await activate('#report-2 .related-block button');
    await activate('#report-1 .context-toggle');
    await page.$eval('#report-1 .related-block button', (element) => element.focus());
    await busy('#report-1 .related-block button');
    await page.$eval('#report-1 .related-block button', (element) => element.click());
    assert.equal(count('queue:related:caso_alfa'), 1, 'No duplica la consulta confidencial');
    await page.waitForSelector('#report-1 .related-block [role="status"]');
    assert.equal(count('queue:related:caso_beta'), 1);
    await activate('#report-2 .context-toggle');
    await page.waitForSelector('#report-2 .related-block [role="status"]');
    assert.equal(count('queue:related:caso_beta'), 1, 'La segunda respuesta llegó sin borrar la primera');

    await activate('#report-3 .context-toggle');
    await page.waitForSelector('#report-3 .context-retry');
    await control('#report-3 .context-retry');
    await contrast('#report-3 .member-context [role="alert"]');
    await activate('#report-3 .context-retry');
    await busy('#report-3 .context-retry');
    await page.$eval('#report-3 .context-retry', (element) => element.click());
    assert.equal(count('queue:context:caso_gamma'), 2);
    await page.waitForSelector('#report-3 .member-context dl');
    assert.equal(await page.$eval('#report-3 .context-toggle', (element) => document.activeElement === element), true);
    await noOverflow();

    // Permission refreshes are simulated through /auth/me; they do not change a real account.
    await activate('#report-3 .related-block button');
    await busy('#report-3 .related-block button');
    await changePermissions('STAFF', ['moderation.audit', 'moderation.reports']);
    await page.waitForFunction(() => !document.querySelector('#report-3 .related-block'));
    await changePermissions('ADMIN', []);
    await page.waitForSelector('#report-3 .related-block button');
    assert.equal(await page.$('#report-3 .related-block [role="status"]'), null, 'No conserva el resultado tras perder el permiso');
    await activate('#report-3 .related-block button');
    await page.waitForSelector('#report-3 .related-block [role="status"]');
    assert.equal(count('queue:related:caso_gamma'), 2, 'Una nueva concesión vuelve a consultar');

    await activate('#report-4 .context-toggle');
    await page.waitForSelector('#report-4 .member-context [role="status"]');
    await changePermissions('STAFF', ['moderation.reports']);
    await page.waitForFunction(() => !document.querySelector('#report-4 .context-toggle'));
    await wait(1900);
    await changePermissions('ADMIN', []);
    await page.waitForSelector('#report-4 .context-toggle');
    await activate('#report-4 .context-toggle');
    await page.waitForSelector('#report-4 .member-context dl');
    assert.equal(count('queue:context:caso_delta'), 2, 'La ficha se vuelve a pedir tras perder auditoría');
    assert.equal(await page.evaluate(() => window.__dossierWrites.some(([, value]) => value.includes('caso_alfa'))), false,
      'Las fichas simuladas no se guardan en Storage');
    await noOverflow();

    // Language changes apply locally; the accompanying account-setting PUT is blocked.
    phase = 'inspector';
    await page.goto(base + '/moderacion', { waitUntil: 'networkidle2' });
    await page.waitForSelector('.inspector-form');
    languageChange = true;
    await page.$eval('.lang-switch button[lang="en"]', (element) => element.click());
    await page.waitForFunction(() => document.querySelector('.inspector-panel h2')?.textContent.includes('Member inspector'));
    await typeValue(input, 'caso_no_existe');
    await activate(submit);
    await page.waitForFunction(() => document.querySelector('.inspector-status')?.textContent.includes('Looking up caso_no_existe'));
    await page.waitForFunction(() => document.querySelector('.inspector-error')?.textContent.includes('was not found'));
    assert((await page.$eval('.inspector-error', (element) => element.textContent)).includes('caso_no_existe'));
    await typeValue(input, 'caso_fallo');
    await activate(submit);
    await page.waitForFunction(() => document.querySelector('.inspector-error')?.textContent.includes('could not be loaded'));
    assert((await page.$eval('.inspector-error', (element) => element.textContent)).includes('caso_fallo'));
    await contrast('.inspector-error');
    await noOverflow();
    await page.$eval('.lang-switch button[lang="es"]', (element) => element.click());
    await page.waitForFunction(() => document.documentElement.lang === 'es');
    languageChange = false;
    console.log(`${width}px/${fontSize}px: identidad, 404/503, caché, foco y permisos de fichas en ES/EN OK`);
  }
  assert.deepEqual(writes, [], 'No se realizan escrituras API');
  assert.deepEqual(errors, [], 'Sin errores JavaScript');
} finally {
  await browser.close();
}
