// Chromium con sesión real; registro, permisos y demás datos de prueba son
// simulados. Después del acceso se bloquean todas las escrituras de la API.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const user = process.env.SERENITY_ADMIN ?? 'admin';
const password = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';
const widths = (process.env.SERENITY_MODERATION_WIDTHS ?? '1366,390').split(',').map(Number);
const fontSize = Number(process.env.SERENITY_LOG_FONT ?? 16);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(fontSize) || fontSize < 12) {
  throw new Error('Anchos o tamaño de letra inválidos');
}

const browser = await launch({ width: widths[0], height: 900 }, { defaultFontSize: fontSize });
const page = await browser.newPage();
const errors = [];
const writes = [];
const logCalls = [];
page.on('pageerror', (error) => errors.push(error.message));
let phase = 'stable';
let fakeUser = null;
let languageChange = false;
let originalUser;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reply = (request, status, body, delay = 0) => {
  setTimeout(() => void request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {}), delay);
};
const longName = 'persona_nombre_muy_largo_12345';
const longDetail = 'Una explicación de ejemplo con un identificador largo: ' + 'contexto'.repeat(14);
const entry = (name, id = 300) => ({
  id, action: 'RESET_SECOND_FACTOR', targetType: 'USUARIO', targetLabel: name,
  detail: longDetail, moderatorUsername: 'EquipoSerenidad', createdAt: '2026-10-19T10:00:00Z',
});
const pageOf = (items, number = 0, totalPages = 3) => ({
  items, page: number, size: 15, totalElements: totalPages * 15, totalPages,
});
const sanction = {
  id: 7, username: longName, issuedByUsername: 'EquipoSerenidad', reason: longDetail,
  createdAt: '2026-08-01T12:00:00Z', expiresAt: null, remainingSeconds: -1,
  liftedAt: null, liftedByUsername: null, liftNote: null,
};
const warning = { id: 9, username: longName, issuedByUsername: 'EquipoSerenidad', reason: longDetail,
  points: 3, createdAt: '2026-08-01T12:00:00Z' };
const isolation = { id: 8, username: longName, targetUsername: 'otra_persona_con_nombre_largo', reason: longDetail,
  issuedByUsername: 'EquipoSerenidad', createdAt: '2026-08-01T12:00:00Z' };

async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function typeValue(selector, value) {
  await page.$eval(selector, (input) => { input.focus(); input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.type(selector, value);
}
async function logResponse(action) {
  const response = page.waitForResponse((result) => {
    const url = new URL(result.url());
    return url.pathname === '/api/moderation/log' && url.searchParams.get('size') === '15';
  });
  await action();
  await response;
  return logCalls.at(-1);
}
async function control(selector) {
  const state = await page.$eval(selector, (button) => ({
    width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height,
    border: parseFloat(getComputedStyle(button).borderTopWidth), icon: !!button.querySelector('app-icon svg'),
  }));
  assert(state.width >= 24 && state.height >= 24 && state.border >= 1 && state.icon,
    `${selector}: falta tamaño, contorno o icono: ${JSON.stringify(state)}`);
}
async function cardGeometry(selector) {
  const geometry = await page.$eval(selector, (table) => {
    const issues = [];
    const mobile = getComputedStyle(table).display === 'block';
    for (const cell of table.querySelectorAll('tbody td')) {
      const bounds = cell.getBoundingClientRect();
      if (bounds.width <= 0) continue;
      if (mobile && getComputedStyle(cell).display === 'grid') {
        const columns = getComputedStyle(cell).gridTemplateColumns.split(' ').map(parseFloat).filter(Number.isFinite);
        if (columns.length > 1 && columns.at(-1) < 75) issues.push({ kind: 'value-column', width: columns.at(-1), text: cell.textContent.trim().slice(0, 60) });
      }
      for (const child of cell.querySelectorAll('*')) {
        const rect = child.getBoundingClientRect();
        if (rect.width > 0 && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1)) {
          issues.push({ kind: 'box', tag: child.tagName, className: String(child.className),
            left: rect.left, right: rect.right, cellLeft: bounds.left, cellRight: bounds.right, text: child.textContent.trim().slice(0, 60) });
        }
      }
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const text = walker.currentNode;
        if (!text.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        for (const rect of range.getClientRects()) {
          if (rect.width > 0 && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1)) {
            issues.push({ kind: 'text', left: rect.left, right: rect.right,
              cellLeft: bounds.left, cellRight: bounds.right, text: text.textContent.trim().slice(0, 60) });
          }
        }
      }
    }
    return { viewport: innerWidth, documentWidth: document.documentElement.scrollWidth, mobile, issues: issues.slice(0, 20) };
  });
  assert(geometry.documentWidth <= geometry.viewport + 1, `Desborde del documento: ${JSON.stringify(geometry)}`);
  assert.deepEqual(geometry.issues, [], `${selector}: texto o controles recortados dentro de las tarjetas`);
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
    const result = [];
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
      result.push({ theme: `${quiet ? 'calm-' : ''}${current}`, ratio: (high + 0.05) / (low + 0.05) });
    }
    if (theme === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', theme);
    html.classList.toggle('calm-mode', calm);
    freeze.remove();
    return result;
  });
  for (const { theme, ratio } of ratios) assert(ratio >= 4.5, `${selector} ${theme}: ${ratio.toFixed(2)}:1`);
}
async function verifySession(role, permissions) {
  fakeUser = { ...originalUser, role, permissions };
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
async function orderedActions(locale) {
  const labels = await page.$$eval('#log-action-filter option', (options) => options.slice(1).map((option) => option.textContent.trim()));
  assert.deepEqual(labels, [...labels].sort((a, b) => a.localeCompare(b, locale)), `Orden del selector ${locale}`);
}

try {
  await spanish(page);
  await signIn(page, base, api, user, password);
  originalUser = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')).user);
  assert.equal(originalUser.role, 'ADMIN', 'La prueba necesita una sesión de administrador');
  originalUser = { ...originalUser, lang: 'es' }; // keep the fixture independent of the account's saved language
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
      const background = ['/api/presence/ping', '/api/notifications/stream-ticket'].includes(url.pathname);
      const language = languageChange && request.method() === 'PUT' && url.pathname === '/api/members/me/settings';
      if (!background && !language) writes.push(`${request.method()} ${url.pathname}`);
      reply(request, 503, {});
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/auth/me' && fakeUser) { reply(request, 200, fakeUser); return; }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/log') {
      const number = Number(url.searchParams.get('page') ?? 0);
      const size = Number(url.searchParams.get('size') ?? 15);
      logCalls.push({ page: number, size, action: url.searchParams.get('action'), moderator: url.searchParams.get('moderator') });
      if (phase === 'fail' && size === 15) { reply(request, 503, {}); return; }
      if (phase === 'slow' && size === 15) { reply(request, 200, pageOf([entry('respuesta_obsoleta')], number), 1500); return; }
      if (phase === 'shrink' && number === 2 && size === 15) { reply(request, 200, pageOf([], 2, 2)); return; }
      const name = phase === 'shrink' && number === 1 ? 'ultima_valida' : longName;
      const items = [entry(name), { ...entry('señal-demo', 299), action: 'SAFETY_REVIEWED', targetType: 'SEÑAL' }];
      reply(request, 200, pageOf(items, number, phase === 'shrink' ? 2 : 3), phase === 'retry' ? 850 : 50);
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/bans') { reply(request, 200, pageOf([sanction], 0, 1)); return; }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/warnings') { reply(request, 200, [warning]); return; }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/isolations') { reply(request, 200, [isolation]); return; }
    if (request.method() === 'GET' && url.pathname === '/api/reports') { reply(request, 200, pageOf([], 0, 0)); return; }
    void request.continue().catch(() => {});
  });

  for (const width of widths) {
    phase = 'stable';
    fakeUser = originalUser;
    await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
    await page.goto(base + '/moderacion?pestana=registro', { waitUntil: 'networkidle2' });
    await page.waitForSelector('app-moderation-log tbody tr');
    await control('.log-filter-actions button');
    await control('app-moderation-log .pagination .page.current');
    await cardGeometry('app-moderation-log table');
    await contrast('app-moderation-log .action-badge');
    await contrast('app-moderation-log .target-type');
    await orderedActions('es-ES');
    assert.equal(await page.$eval('app-moderation-log .target-type', (element) => element.textContent.trim()), 'usuario');
    fs.mkdirSync('out', { recursive: true });
    await page.screenshot({ path: `out/log-${width}-${fontSize}.png`, fullPage: true });

    await typeValue('#log-moderator-filter', 'equipo_aplicado');
    await page.waitForSelector('#log-filter-hint[role="status"]');
    await contrast('#log-filter-hint');
    let call = await logResponse(() => page.keyboard.press('Enter'));
    assert.equal(call.moderator, 'equipo_aplicado');
    await page.waitForFunction(() => !document.querySelector('#log-filter-hint'));
    await typeValue('#log-moderator-filter', 'nombre_pendiente');
    call = await logResponse(() => page.select('#log-action-filter', 'BAN'));
    assert.equal(call.action, 'BAN');
    assert.equal(call.moderator, 'equipo_aplicado', 'Cambiar acción no envía el nombre pendiente');
    assert(await page.$('#log-filter-hint'));
    call = await logResponse(() => activate('.log-filter-actions button'));
    assert.equal(call.moderator, 'nombre_pendiente');
    assert.equal(call.action, 'BAN');
    await page.waitForFunction(() => !document.querySelector('#log-filter-hint'));
    call = await logResponse(() => activate('.clear-filter'));
    assert.equal(call.action, null);
    assert.equal(call.moderator, null);
    assert.equal(await page.$eval('#log-action-filter', (element) => document.activeElement === element), true);

    phase = 'shrink';
    const pageCalls = logCalls.length;
    await activate('app-moderation-log .page[aria-label="Página 3"]');
    await page.waitForFunction(() => document.querySelector('app-moderation-log tbody')?.textContent.includes('ultima_valida'));
    assert.deepEqual(logCalls.slice(pageCalls).filter((item) => item.size === 15).map((item) => item.page), [2, 1]);
    assert.equal(await page.$eval('#moderation-log-title', (element) => document.activeElement === element), true);
    assert.equal(await page.$eval('app-moderation-log .page.current', (element) => element.textContent.trim()), '2');

    phase = 'fail';
    await page.goto(base + '/moderacion?pestana=registro', { waitUntil: 'networkidle2' });
    await page.waitForSelector('app-moderation-log app-load-error button');
    await control('app-moderation-log app-load-error button');
    phase = 'retry';
    const retries = logCalls.length;
    await activate('app-moderation-log app-load-error button');
    await page.waitForFunction(() => document.querySelector('app-moderation-log app-load-error button')?.getAttribute('aria-busy') === 'true');
    assert.equal(await page.$eval('app-moderation-log app-load-error button', (button) => document.activeElement === button), true);
    await page.$eval('app-moderation-log app-load-error button', (button) => button.click());
    await page.waitForSelector('app-moderation-log tbody tr');
    assert.equal(logCalls.slice(retries).filter((item) => item.size === 15).length, 1);
    assert.equal(await page.$eval('#moderation-log-title', (element) => document.activeElement === element), true);

    // A delayed audit response cannot survive revocation or restore its filters.
    phase = 'slow';
    const delayed = page.waitForRequest((request) => {
      const url = new URL(request.url());
      return url.pathname === '/api/moderation/log' && url.searchParams.get('action') === 'BAN';
    });
    await page.select('#log-action-filter', 'BAN');
    await delayed;
    await verifySession('STAFF', ['moderation.reports']);
    await page.waitForFunction(() => !document.querySelector('app-moderation-log'));
    assert.equal(await page.evaluate(() => document.body.innerText.includes('respuesta_obsoleta')), false);
    phase = 'stable';
    await verifySession('ADMIN', []);
    await page.waitForSelector('.console-side a[href*="pestana=registro"]');
    await page.$eval('.console-side a[href*="pestana=registro"]', (link) => link.click());
    await page.waitForSelector('app-moderation-log tbody tr');
    assert.equal(await page.$eval('#log-action-filter', (select) => select.value), '');
    assert.equal(await page.$eval('#log-moderator-filter', (input) => input.value), '');
    await wait(1700); // the old response arrives after access has been restored
    assert.equal(await page.evaluate(() => document.body.innerText.includes('respuesta_obsoleta')), false);
    assert.equal(await page.$eval('#log-action-filter', (select) => select.value), '');

    languageChange = true;
    await page.$eval('.lang-switch button[lang="en"]', (button) => button.click());
    await page.waitForFunction(() => document.querySelector('#moderation-log-title')?.textContent.includes('Moderation log'));
    assert.equal(await page.$eval('app-moderation-log .target-type', (element) => element.textContent.trim()), 'user');
    assert.equal(await page.$eval('app-moderation-log tr:nth-child(2) .target-type', (element) => element.textContent.trim()), 'signal');
    await orderedActions('en-GB');
    await cardGeometry('app-moderation-log table');
    await page.$eval('.lang-switch button[lang="es"]', (button) => button.click());
    await page.waitForFunction(() => document.documentElement.lang === 'es');
    languageChange = false;

    // The shared card mixin also serves sanctions, warnings and isolations.
    await page.goto(base + '/moderacion?pestana=sanciones', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#ban-7');
    await page.waitForSelector('.warn-panel table tbody tr');
    await cardGeometry('table[aria-label="Sanciones"]');
    await cardGeometry('.warn-panel table');
    await control('#ban-7 .row-action');
    languageChange = true;
    await page.$eval('.lang-switch button[lang="en"]', (button) => button.click());
    await page.waitForSelector('table[aria-label="Sanctions"]');
    await cardGeometry('table[aria-label="Sanctions"]');
    await cardGeometry('.warn-panel table');
    await page.$eval('.console-side a[href*="pestana=aislamientos"]', (link) => link.click());
    await page.waitForSelector('#isolation-8');
    await cardGeometry('table[aria-label="Isolations"]');
    await control('#isolation-8 .row-action');
    await page.$eval('.lang-switch button[lang="es"]', (button) => button.click());
    await page.waitForSelector('table[aria-label="Aislamientos"]');
    await cardGeometry('table[aria-label="Aislamientos"]');
    languageChange = false;
    console.log(`${width}px/${fontSize}px: registro ES/EN, filtros, páginas, foco, permisos y tarjetas compartidas OK`);
  }
  assert.deepEqual(writes, [], 'No se realizan escrituras API');
  assert.deepEqual(errors, [], 'Sin errores JavaScript');
} finally {
  await browser.close();
}
