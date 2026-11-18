// La sesión es real, pero todas las señales, permisos y respuestas de revisión
// se simulan en Chromium. Ninguna escritura del ensayo llega a la API.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const user = process.env.SERENITY_ADMIN ?? 'admin';
const password = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';
const widths = (process.env.SERENITY_MODERATION_WIDTHS ?? '1366,390').split(',').map(Number);
const fontSize = Number(process.env.SERENITY_SAFETY_FONT ?? 16);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(fontSize) || fontSize < 12) {
  throw new Error('Anchos o tamaño de letra inválidos');
}

const browser = await launch({ width: widths[0], height: 900 }, { defaultFontSize: fontSize });
const page = await browser.newPage();
const errors = [];
const writes = [];
page.on('pageerror', (error) => errors.push(error.message));
let phase = 'queueFail';
let fakeUser = null;
let languageChange = false;
let sessionUser;
let successfulReview = false;
const counts = { queue: 0, history: 0, review: 0, overview: 0 };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reply = (request, status, body, delay = 0) => {
  setTimeout(() => void request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {}), delay);
};
const signal = (key, overrides = {}) => ({
  key, member: { username: 'persona_demo', role: 'MEMBER', title: '', trophyPoints: 0, postCount: 1,
    likesReceived: 0, staff: false, online: false, createdAt: '2026-09-01T12:00:00Z', avatarUrl: null },
  source: 'LEXICON', severity: 'HIGH', contentType: 'POST', threadId: 4, threadKey: null,
  threadTitle: 'Caso simulado', postId: 9, postKey: null, profilePostId: null, profileCommentId: null,
  profileOwnerUsername: null, excerpt: 'Extracto de ejemplo', contentDeleted: false, matchedTerms: [],
  reporterUsername: null, reporterNote: null, assessmentNote: null, status: 'OPEN', outcome: null,
  reviewNote: null, reviewedByUsername: null, reviewedAt: null, createdAt: '2026-09-01T12:00:00Z', ...overrides,
});

async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function focused(selector) {
  return page.$eval(selector, (element) => document.activeElement === element);
}
async function focusVisible(selector) {
  await wait(500); // nearest smooth scroll, including the sticky header and mobile dock
  const bounds = await page.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect();
    const header = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
    const dock = document.querySelector('.mobile-dock');
    const dockTop = dock && getComputedStyle(dock).display !== 'none' ? dock.getBoundingClientRect().top : innerHeight;
    return { top: rect.top, bottom: rect.bottom, header, dockTop, tabIndex: element.tabIndex,
      attribute: element.getAttribute('tabindex') };
  });
  assert(bounds.top >= bounds.header - 1 && bounds.bottom <= bounds.dockTop + 1 && bounds.tabIndex === 0
    && bounds.attribute === null, `${selector}: foco oculto o fuera de Tab: ${JSON.stringify(bounds)}`);
}
async function busy(selector) {
  await page.waitForFunction((target) => document.querySelector(target)?.getAttribute('aria-busy') === 'true', {}, selector);
  assert.deepEqual(await page.$eval(selector, (button) => ({
    focused: document.activeElement === button, disabled: button.disabled, ariaDisabled: button.getAttribute('aria-disabled'),
  })), { focused: true, disabled: false, ariaDisabled: 'true' }, `${selector}: foco y espera`);
}
async function control(selector) {
  const state = await page.$eval(selector, (button) => ({
    width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height,
    border: parseFloat(getComputedStyle(button).borderTopWidth), icon: !!button.querySelector('app-icon svg'),
  }));
  assert(state.width >= 24 && state.height >= 24 && state.border >= 1 && state.icon,
    `${selector}: falta tamaño, contorno o icono: ${JSON.stringify(state)}`);
}
async function noOverflow() {
  const result = await page.evaluate(() => ({
    viewport: innerWidth, width: document.documentElement.scrollWidth,
    culprits: [...document.querySelectorAll('body *')].flatMap((element) => {
      const rect = element.getBoundingClientRect();
      if (rect.right <= innerWidth + 1 || rect.width <= 0) return [];
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(parent).overflowX)) return [];
      }
      return [{ tag: element.tagName, className: String(element.className).slice(0, 80),
        right: Math.round(rect.right), text: element.textContent.trim().slice(0, 40) }];
    }).slice(0, 12),
  }));
  assert(result.width <= result.viewport + 1, `Desborde horizontal: ${JSON.stringify(result)}`);
}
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
    const values = [];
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
      values.push({ theme: `${quiet ? 'calm-' : ''}${current}`, ratio: (high + 0.05) / (low + 0.05) });
    }
    if (theme === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', theme);
    html.classList.toggle('calm-mode', calm);
    freeze.remove();
    return values;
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
async function openTab(slug, target) {
  await page.$eval(`.console-side a[href*="pestana=${slug}"]`, (element) => element.click());
  await page.waitForSelector(target);
}

try {
  await spanish(page);
  await signIn(page, base, api, user, password);
  sessionUser = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')).user);
  assert.equal(sessionUser.role, 'ADMIN', 'La prueba necesita una sesión de administrador');
  await page.evaluateOnNewDocument(() => {
    const setItem = Storage.prototype.setItem;
    window.__safetyWrites = [];
    Storage.prototype.setItem = function (key, value) {
      window.__safetyWrites.push([key, String(value)]);
      return setItem.call(this, key, value);
    };
  });
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'POST' && url.pathname === '/api/moderation/safety/fixture-1/review') {
      counts.review++;
      const action = phase;
      if (action === 'reviewSuccess') {
        setTimeout(() => {
          successfulReview = true;
          void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(signal('fixture-1', {
            status: 'REVIEWED', outcome: 'NO_ACTION', reviewedByUsername: 'EquipoSerenidad', reviewedAt: '2026-10-01T10:00:00Z',
          })) }).catch(() => {});
        }, 1400);
      } else {
        reply(request, 503, { detail: action === 'reviewRevoked' ? 'Respuesta de permiso anterior' : 'Fallo simulado de revisión' }, 1700);
      }
      return;
    }
    if (url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
      const background = ['/api/presence/ping', '/api/notifications/stream-ticket'].includes(url.pathname);
      const language = languageChange && request.method() === 'PUT' && url.pathname === '/api/members/me/settings';
      if (!background && !language) writes.push(`${request.method()} ${url.pathname}`);
      reply(request, 503, {});
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/auth/me' && fakeUser) { reply(request, 200, fakeUser); return; }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/safety') {
      counts.queue++;
      if (phase === 'queueFail' || phase === 'refreshFail') { reply(request, 503, {}, 350); return; }
      const second = signal('fixture-2', { severity: 'MEDIUM' });
      const items = successfulReview ? [second] : [signal('fixture-1'), second];
      reply(request, 200, { items, page: 0, size: 20, totalElements: items.length, totalPages: 1 }, phase === 'queueRetry' ? 950 : 80);
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/safety/overview') {
      counts.overview++;
      reply(request, 200, { open: successfulReview ? 1 : 2, openHigh: 1, reviewed: successfulReview ? 1 : 0 }, 80);
      return;
    }
    if (request.method() === 'GET' && url.pathname.startsWith('/api/moderation/safety/members/')) {
      counts.history++;
      if (phase === 'historyFail') { reply(request, 503, {}, 350); return; }
      reply(request, 200, [signal('old', { status: 'REVIEWED', outcome: 'NO_ACTION', reviewedAt: '2026-10-01T10:00:00Z' })], 950);
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/reports') {
      reply(request, 200, { items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 }); return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) {
    phase = 'queueFail';
    fakeUser = null;
    successfulReview = false;
    await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
    await page.goto(base + '/moderacion?pestana=senales', { waitUntil: 'networkidle2' });
    const retry = '.safety-panel .queue-failed button';
    await page.waitForSelector(retry);
    await control(retry);
    await noOverflow();
    phase = 'queueRetry';
    const beforeQueue = counts.queue;
    await activate(retry);
    await busy(retry);
    await page.$eval(retry, (button) => button.click());
    assert.equal(counts.queue, beforeQueue + 1, 'Un solo reintento de cola');
    await page.waitForSelector('#safety-fixture-1');
    assert.equal(await focused('.safety-panel h2'), true);
    await control('.safety-panel .filter-row button');
    await control('#safety-fixture-1 .context-toggle');
    await contrast('.safety-counters .stat');
    await contrast('.safety-counters .stat.attention strong');
    await contrast('#safety-fixture-1 .status-badge');
    await contrast('#safety-fixture-1 .severity-badge');
    await contrast('#safety-fixture-1 .context-toggle');
    await contrast('#safety-fixture-1 .reported-text');
    await contrast('#safety-fixture-2 .severity-badge');
    await noOverflow();

    phase = 'historyFail';
    await activate('#safety-fixture-1 .context-toggle');
    const historyRetry = '#safety-fixture-1 .history-error button';
    await page.waitForSelector(historyRetry);
    await control(historyRetry);
    await contrast('#safety-fixture-1 .history-error span');
    await noOverflow();
    phase = 'historyRetry';
    const beforeHistory = counts.history;
    await activate(historyRetry);
    await busy(historyRetry);
    await page.$eval(historyRetry, (button) => button.click());
    assert.equal(counts.history, beforeHistory + 1, 'Un solo reintento de historial');
    await page.waitForFunction(() => document.querySelector('#safety-history-fixture-1')?.textContent.includes('Sin acción'));
    assert.equal(await focused('#safety-fixture-1 .context-toggle'), true);
    await focusVisible('#safety-fixture-1 .context-toggle');

    phase = 'refreshFail';
    const refresh = '.safety-panel .section-head button';
    await activate(refresh);
    await busy(refresh);
    await page.waitForSelector(retry);
    await page.waitForFunction((selector) => document.activeElement === document.querySelector(selector), {}, retry);
    await focusVisible(retry);
    phase = 'queueRetry';
    await activate(retry);
    await page.waitForSelector('#safety-fixture-1');
    assert.equal(await focused('.safety-panel h2'), true);

    phase = 'reviewFailure';
    // Start at the bottom of the available viewport, not artificially centred:
    // opening the form must bring the focused radio above the mobile dock.
    await page.$eval('#safety-fixture-1 .row-action', (button) => {
      button.scrollIntoView({ block: 'end' });
      button.focus({ preventScroll: true });
    });
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.matches('#safety-fixture-1 .review-form input:checked'));
    await focusVisible('#safety-fixture-1 .review-form input:checked');
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => document.activeElement?.matches('#safety-fixture-1 textarea'));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => document.activeElement?.matches('#safety-fixture-1 .review-form button[type="button"]'));
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.matches('#safety-fixture-1 .row-action'));
    await focusVisible('#safety-fixture-1 .row-action');
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.evaluate(() => {
      window.__safetyFocusScrolls = [];
      window.__safetyScrollOriginal = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (options) {
        if (this.id.startsWith('safety-outcome-')) window.__safetyFocusScrolls.push(options);
        return window.__safetyScrollOriginal.call(this, options);
      };
    });
    await activate('#safety-fixture-1 .row-action');
    await page.waitForFunction(() => window.__safetyFocusScrolls.length > 0);
    assert.equal(await page.evaluate(() => window.__safetyFocusScrolls.at(-1).behavior), 'auto', 'Respeta movimiento reducido');
    await activate('#safety-fixture-1 .review-form button[type="button"]');
    await page.waitForFunction(() => document.activeElement?.matches('#safety-fixture-1 .row-action'));
    await page.evaluate(() => { Element.prototype.scrollIntoView = window.__safetyScrollOriginal; });
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await activate('#safety-fixture-1 .row-action');
    await page.type('#safety-fixture-1 textarea', 'Borrador sin enviar');
    await openTab('denuncias', '.console-main > .filter-row');
    await openTab('senales', '#safety-fixture-1 .row-action');
    assert((await page.$eval('#safety-fixture-1 .row-action', (button) => button.textContent)).includes('Continuar revisión'));
    await activate('#safety-fixture-1 .row-action');
    assert.equal(await page.$eval('#safety-fixture-1 textarea', (input) => input.value), 'Borrador sin enviar');
    await activate('#safety-fixture-1 .review-form button[type="button"]');
    await activate('#safety-fixture-1 .row-action');
    await page.type('#safety-fixture-1 textarea', 'Nota privada temporal de seguridad');
    const submit = '#safety-fixture-1 .review-form button[type="submit"]';
    await control(submit);
    await contrast('#safety-fixture-1 .review-form legend');
    await contrast('#safety-fixture-1 .review-form .outcome-option small');
    await contrast('#safety-fixture-1 .review-form textarea');
    await contrast(submit);
    await noOverflow();
    fs.mkdirSync('out', { recursive: true });
    await page.screenshot({ path: `out/safety-review-form-${width}.png`, fullPage: true });
    const beforeReview = counts.review;
    await activate(submit);
    await busy(submit);
    await page.$eval(submit, (button) => button.click());
    await openTab('denuncias', '.console-main > .filter-row');
    await openTab('senales', '#safety-fixture-1 .review-pending');
    assert.equal(counts.review, beforeReview + 1, 'La revisión sigue bloqueada al volver');
    await contrast('#safety-fixture-1 .review-pending');
    await noOverflow();
    await openTab('denuncias', '.console-main > .filter-row');
    await page.waitForFunction(() => document.body.innerText.includes('Fallo simulado de revisión'));
    await openTab('senales', '#safety-fixture-1 .row-action');
    assert((await page.$eval('#safety-fixture-1 .row-action', (button) => button.textContent)).includes('Continuar revisión'));
    await activate('#safety-fixture-1 .row-action');
    assert.equal(await page.$eval('#safety-fixture-1 textarea', (input) => input.value), 'Nota privada temporal de seguridad');
    await activate('#safety-fixture-1 .review-form button[type="button"]');

    phase = 'reviewRevoked';
    await activate('#safety-fixture-1 .row-action');
    await page.type('#safety-fixture-1 textarea', 'Nota de permiso anterior');
    await activate(submit);
    await busy(submit);
    await changePermissions('STAFF', ['moderation.reports']);
    await page.waitForFunction(() => !document.querySelector('.safety-panel')
      && !document.querySelector('.console-side a[href*="pestana=senales"]'));
    assert.equal((await page.evaluate(() => document.body.innerText)).includes('Nota de permiso anterior'), false);
    await changePermissions('ADMIN', []);
    await page.waitForSelector('.console-side a[href*="pestana=senales"]');
    await openTab('senales', '#safety-fixture-1 .review-pending');
    const beforeStale = counts.queue;
    await activate('#safety-fixture-2 .row-action');
    await page.type('#safety-fixture-2 textarea', 'Otra nota en curso');
    await page.waitForFunction(() => document.querySelector('#safety-fixture-1 .review-pending')?.textContent.includes('Actualiza la cola'));
    assert.equal(counts.queue, beforeStale, 'No desmonta la tarjeta que se está editando');
    assert.equal(await page.$eval('#safety-fixture-2 textarea', (input) => document.activeElement === input), true);
    assert.equal(await page.$eval('#safety-fixture-2 textarea', (input) => input.value), 'Otra nota en curso');
    await contrast('#safety-fixture-1 .review-pending');
    await noOverflow();
    assert.equal((await page.evaluate(() => document.body.innerText)).includes('Respuesta de permiso anterior'), false);
    await activate('#safety-fixture-2 .review-form button[type="button"]');
    await activate('.safety-panel .section-head button');
    await page.waitForSelector('#safety-fixture-1 .row-action');
    assert.equal(counts.queue, beforeStale + 1, 'La cola se actualiza cuando la persona lo decide');
    await activate('#safety-fixture-1 .row-action');
    assert.equal(await page.$eval('#safety-fixture-1 textarea', (input) => input.value), '');

    phase = 'reviewSuccess';
    const beforeOverview = counts.overview;
    await activate(submit);
    await busy(submit);
    await openTab('denuncias', '.console-main > .filter-row');
    await page.waitForFunction(() => document.body.innerText.includes('Señal revisada. Gracias por mirar.'));
    await page.waitForFunction(() => document.querySelector('.console-side a[href*="pestana=senales"] .tab-badge')?.textContent.trim() === '1');
    assert(counts.overview > beforeOverview, 'Se actualiza el contador aunque la cola esté desmontada');
    await openTab('senales', '#safety-fixture-2');
    assert.equal(await page.$('#safety-fixture-1'), null);

    // Language changes are local; the settings PUT is intercepted as well.
    languageChange = true;
    await page.$eval('.lang-switch button[lang="en"]', (button) => button.click());
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    phase = 'historyFail';
    await activate('#safety-fixture-2 .context-toggle');
    await page.waitForFunction(() => document.querySelector('#safety-fixture-2 .history-error')?.textContent.includes('The history could not be loaded.'));
    assert((await page.$eval('#safety-fixture-2 .history-error button', (button) => button.textContent)).includes('Retry'));
    await contrast('#safety-fixture-2 .history-error span');
    await noOverflow();
    fs.mkdirSync('out', { recursive: true });
    await page.screenshot({ path: `out/safety-history-error-${width}.png`, fullPage: true });
    await page.$eval('.lang-switch button[lang="es"]', (button) => button.click());
    await page.waitForFunction(() => document.documentElement.lang === 'es');
    languageChange = false;
    assert.equal(await page.evaluate(() => window.__safetyWrites.some(([, value]) =>
      value.includes('Nota privada temporal') || value.includes('Nota de permiso anterior') || value.includes('Borrador sin enviar') || value.includes('Otra nota en curso'))), false, 'Notas solo en memoria');
    console.log(`${width}px/${fontSize}px: señales, permisos, navegación, historial, reintentos y foco en ES/EN OK`);
  }
  assert.deepEqual(writes, [], 'No se realizan escrituras API');
  assert.deepEqual(errors, [], 'Sin errores JavaScript');
} catch (error) {
  fs.mkdirSync('out', { recursive: true });
  await page.screenshot({ path: 'out/safety-regression-failure.png', fullPage: true }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
