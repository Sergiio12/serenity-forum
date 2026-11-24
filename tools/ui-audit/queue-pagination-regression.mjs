// Colas y decisiones simuladas en Chromium. La sesión usa la API de demo;
// ninguna escritura posterior al acceso llega al servidor.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_QUEUE_PAGING_WIDTHS ?? '1366,390').split(',').map(Number);
const font = Number(process.env.SERENITY_QUEUE_PAGING_FONT ?? 16);
const forcedHeight = process.env.SERENITY_QUEUE_PAGING_HEIGHT ? Number(process.env.SERENITY_QUEUE_PAGING_HEIGHT) : null;
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(font) || font < 12
    || (forcedHeight !== null && (!Number.isInteger(forcedHeight) || forcedHeight < 200))) {
  throw new Error('Anchos, altura o tamaño de letra inválidos');
}

const browser = await launch({ width: widths[0], height: forcedHeight ?? 900 }, { defaultFontSize: font });
const page = await browser.newPage();
page.setDefaultTimeout(10000);
const errors = [], unexpected = [], held = new Set();
page.on('pageerror', (error) => errors.push(error.message));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const respond = (request, status, body) => request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
const replyLater = (request, status, body, delay = 80) => setTimeout(() => void respond(request, status, body), delay);

const createdAt = '2026-09-01T12:00:00Z';
const report = (id) => ({
  id, postId: id + 100, threadId: 4, threadTitle: `Caso ${id}`, reporterUsername: 'lectora', reason: `Motivo ${id}`,
  category: 'RULE_BREAK', status: 'OPEN', resolutionNote: null, handledByUsername: null, createdAt, handledAt: null,
  contextType: 'HILO', contextLabel: 'Caso', contextOwner: null, content: null,
});
const ban = (id) => ({
  id, username: id === 1 ? 'persona_muy_larga_12' : `persona_${id}`, issuedByUsername: 'EquipoSerenidad',
  reason: id === 1 ? `Motivo ${'texto_largo_'.repeat(12)}` : 'Motivo de ejemplo', createdAt,
  expiresAt: null, remainingSeconds: -1, liftedAt: null, liftedByUsername: null, liftNote: null,
});
const appeal = (id) => ({
  id, username: `persona_${id}`, banId: id, message: `Solicitud de revisión ${id}`, status: 'PENDING',
  assignedToUsername: null, resolutionNote: null, createdAt, resolvedAt: null, banReason: 'Motivo de ejemplo',
  banCreatedAt: createdAt, banExpiresAt: null,
});
const signal = (id) => ({
  key: `s${id}`, member: { username: `persona_${id}`, role: 'MEMBER', title: '', postCount: 1, trophyPoints: 0,
    likesReceived: 0, staff: false, online: false, createdAt, avatarUrl: null },
  source: 'LEXICON', severity: 'HIGH', contentType: 'POST', threadId: 4, threadKey: null, threadTitle: 'Caso simulado',
  postId: id, postKey: null, profilePostId: null, profileCommentId: null, profileOwnerUsername: null,
  excerpt: 'Fragmento de ejemplo', contentDeleted: false, matchedTerms: [], reporterUsername: null,
  reporterNote: null, assessedBy: 'lexicon', assessmentNote: null, status: 'OPEN', outcome: null,
  reviewNote: null, reviewedByUsername: null, reviewedAt: null, createdAt,
});
const log = (id) => ({
  id, action: 'WARN', targetType: 'USUARIO', targetLabel: `persona_${id}`,
  detail: `Detalle ${id}`, moderatorUsername: 'EquipoSerenidad', createdAt,
});

const scenarios = [
  { key: 'reports', slug: 'denuncias', path: '/api/reports', size: 15, make: report,
    heading: '#moderation-reports-title', first: '#report-1', last: '#report-16' },
  { key: 'bans', slug: 'sanciones', path: '/api/moderation/bans', size: 15, make: ban,
    heading: '#moderation-bans-title', first: '#ban-1', last: '#ban-16' },
  { key: 'appeals', slug: 'apelaciones', path: '/api/moderation/appeals', size: 15, make: appeal,
    heading: '#moderation-appeals-title', first: '#appeal-1', last: '#appeal-16' },
  { key: 'safety', slug: 'senales', path: '/api/moderation/safety', size: 20, make: signal,
    heading: '#moderation-safety-title', first: '#safety-s1', last: '#safety-s21' },
  { key: 'log', slug: 'registro', path: '/api/moderation/log', size: 15, make: log,
    heading: '#moderation-log-title', first: 'app-moderation-log tbody tr', last: 'app-moderation-log tbody tr' },
];
let state, sessionUser;
let warnings = 0, overviews = 0;

function pageOf(rows, number, size) {
  return { items: rows.slice(number * size, (number + 1) * size), page: number, size,
    totalElements: rows.length, totalPages: Math.ceil(rows.length / size) };
}
function hold(request, body) {
  held.add(request);
  state.waiting = { request, body };
  state.wake?.(state.waiting);
}
async function waitForHeld() {
  if (state.waiting) return state.waiting;
  return Promise.race([
    new Promise((resolve) => { state.wake = resolve; }),
    pause(8000).then(() => { throw new Error(`No llegó la página recuperada de ${state.key}: ${JSON.stringify(state.reads)}`); }),
  ]);
}
async function release(waiting, status = 200) {
  held.delete(waiting.request);
  state.waiting = null;
  await respond(waiting.request, status, waiting.body);
}

async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center', behavior: 'instant' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function confirm() {
  await page.waitForSelector('.confirm-dialog');
  await page.waitForFunction(() => !!document.activeElement?.closest('.confirm-dialog'));
  await activate('.confirm-actions button:last-child');
}
async function choosePage(number) {
  const selector = `app-pagination button[aria-label="${state.lang === 'es' ? 'Página' : 'Page'} ${number}"]`;
  await checkControl(selector);
  await activate(selector);
  await page.waitForFunction((heading) => document.activeElement === document.querySelector(heading), {}, state.heading);
}
async function checkControl(selector) {
  const control = await page.$eval(selector, (element) => {
    const box = element.getBoundingClientRect();
    return { width: box.width, height: box.height, border: parseFloat(getComputedStyle(element).borderTopWidth),
      icon: !!element.querySelector('app-icon svg') };
  });
  assert(control.width >= 24 && control.height >= 24 && control.border >= 1 && control.icon,
    `Control sin tamaño, contorno o icono ${selector}: ${JSON.stringify(control)}`);
}
async function focusVisible(selector) {
  const result = await page.$eval(selector, (element) => {
    const box = element.getBoundingClientRect();
    const header = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
    const dock = document.querySelector('.mobile-dock');
    const dockTop = dock && getComputedStyle(dock).display !== 'none' ? dock.getBoundingClientRect().top : innerHeight;
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    const tray = document.querySelector('.feedback-outlet'), toast = tray?.getBoundingClientRect();
    const covered = toast && !tray.contains(element) && box.left < toast.right && box.right > toast.left
      && box.top < toast.bottom && box.bottom > toast.top;
    return { x: box.left, right: box.right, top: box.top, bottom: box.bottom, header, dockTop,
      toastTop: toast?.top, toastBottom: toast?.bottom, covered,
      reserved: getComputedStyle(document.documentElement).scrollPaddingTop,
      focused: document.activeElement === element, hit: !!hit && (element === hit || element.contains(hit)),
      hitNode: hit ? `${hit.tagName}.${hit.className?.baseVal ?? hit.className ?? ''}` : null };
  });
  assert(result.focused && result.hit && !result.covered && result.x >= -1 && result.right <= page.viewport().width + 1
    && result.top >= result.header - 1 && result.bottom <= result.dockTop + 1,
  `Foco oculto o fuera de pantalla en ${selector}: ${JSON.stringify(result)}`);
}
async function noOverflow() {
  const result = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  assert(result.document <= result.viewport + 1, `Desborde horizontal: ${JSON.stringify(result)}`);
}
async function checkBanDialogGeometry(lang) {
  await page.waitForSelector('.ban-detail-dialog');
  await page.waitForFunction(() => document.querySelector('.ban-detail-dialog')?.contains(document.activeElement));
  await pause(220); // La animación de entrada no debe alterar la medición del contorno.
  const dialog = await page.$eval('.ban-detail-dialog', (element) => {
    const rect = element.getBoundingClientRect();
    const outliers = [...element.querySelectorAll('*')].map((node) => ({ node, rect: node.getBoundingClientRect() }))
      .filter(({ rect: box }) => box.width > 0 && (box.left < rect.left - 1 || box.right > rect.right + 1))
      .map(({ node, rect: box }) => ({ tag: node.tagName, class: String(node.className), left: box.left, right: box.right,
        text: node.textContent.trim().slice(0, 60) }));
    const text = [], walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(walker.currentNode);
      for (const box of range.getClientRects()) text.push({ text: walker.currentNode.textContent.trim().slice(0, 50),
        left: box.left, right: box.right, parent: walker.currentNode.parentElement.tagName });
    }
    const overflowText = text.filter((box) => box.left < rect.left - 1 || box.right > rect.right + 1);
    return { role: element.getAttribute('role'), modal: element.getAttribute('aria-modal'),
      label: element.getAttribute('aria-label'), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
      width: innerWidth, height: innerHeight, client: element.clientWidth, scroll: element.scrollWidth, outliers, overflowText };
  });
  assert.equal(dialog.role, 'dialog'); assert.equal(dialog.modal, 'true');
  assert.equal(dialog.label, lang === 'es' ? 'Detalle de la sanción 1' : 'Detail of sanction 1');
  assert(dialog.left >= -1 && dialog.right <= dialog.width + 1 && dialog.top >= -1 && dialog.bottom <= dialog.height + 1
    && dialog.scroll <= dialog.client + 1 && !dialog.outliers.length && !dialog.overflowText.length,
  `Ficha de sanción recortada: ${JSON.stringify(dialog)}`);
}
async function checkBanDetail(lang) {
  const trigger = '#ban-1 .row-actions button:first-child';
  await checkControl(trigger); await activate(trigger);
  await checkBanDialogGeometry(lang);
  for (const selector of ['.ban-detail-dialog .ban-actions button:first-child', '.ban-detail-dialog .ban-actions button:last-child']) {
    await checkControl(selector);
    await page.$eval(selector, (button) => button.focus()); await pause(120);
    const bounds = await page.$eval(selector, (button) => {
      const box = button.getBoundingClientRect(), card = button.closest('.ban-detail-dialog').getBoundingClientRect();
      const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, cardTop: card.top, cardBottom: card.bottom,
        cardLeft: card.left, cardRight: card.right, focused: document.activeElement === button, hit: !!hit && button.contains(hit) };
    });
    assert(bounds.focused && bounds.hit && bounds.top >= bounds.cardTop - 1 && bounds.bottom <= bounds.cardBottom + 1
      && bounds.left >= bounds.cardLeft - 1 && bounds.right <= bounds.cardRight + 1,
    `Acción de la ficha oculta: ${JSON.stringify(bounds)}`);
  }
  await page.keyboard.press('Escape');
  await page.waitForSelector('.ban-detail-dialog', { hidden: true });
  await page.waitForFunction((selector) => document.activeElement === document.querySelector(selector), {}, trigger);
  await focusVisible(trigger);
}
async function checkHistoricBanDetail(lang) {
  state.historyRows = [{ ...ban(1), liftedAt: createdAt, liftedByUsername: 'moderador_muy_largo1',
    liftNote: `Nota_${'revision_sin_espacios_'.repeat(10)}` }];
  await activate('.toolbar .filter-row button:last-child');
  await page.waitForFunction(() => document.querySelector('#ban-1 .state-badge.lifted') !== null);
  const remaining = await page.$eval('#ban-1 .remaining', (node) => node.textContent.trim());
  assert.equal(remaining, lang === 'es' ? 'Levantada' : 'Lifted');
  const cellOpacities = await page.$$eval('#ban-1 td', (cells) => cells.map((cell) => Number(getComputedStyle(cell).opacity)));
  assert(cellOpacities.every((opacity) => opacity === 1),
    `El historial no debe atenuar el texto ni los botones: ${JSON.stringify(cellOpacities)}`);
  const trigger = '#ban-1 .row-actions button:first-child';
  await activate(trigger);
  await checkBanDialogGeometry(lang);
  assert.equal(await page.$$('.ban-detail-dialog .ban-actions button').then((buttons) => buttons.length), 1);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.ban-detail-dialog', { hidden: true });
  await page.waitForFunction((selector) => document.activeElement === document.querySelector(selector), {}, trigger);
  await focusVisible(trigger);
  await activate('.toolbar .filter-row button:first-child');
  await page.waitForFunction(() => document.querySelector('#ban-1 .state-badge.active') !== null);

  // A scheduled expiry is not a manual lift, even though the server records
  // its completion in liftedAt for the audit history.
  state.historyRows = [{ ...ban(1), expiresAt: '2026-09-02T12:00:00Z', remainingSeconds: 0,
    liftedAt: '2026-09-02T12:01:00Z', liftedByUsername: null, liftNote: 'Sanción expirada' }];
  await activate('.toolbar .filter-row button:last-child');
  await page.waitForFunction(() => document.querySelector('#ban-1 .state-badge.expired') !== null);
  assert.equal(await page.$eval('#ban-1 .remaining', (node) => node.textContent.trim()), lang === 'es' ? 'Expirada' : 'Expired');
  await activate(trigger);
  await checkBanDialogGeometry(lang);
  assert.match(await page.$eval('.ban-detail-dialog .ban-state-line', (node) => node.textContent),
    lang === 'es' ? /Expirada el/ : /Expired on/);
  assert.equal(await page.$$('.ban-detail-dialog .ban-actions button').then((buttons) => buttons.length), 1);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.ban-detail-dialog', { hidden: true });
  await page.waitForFunction((selector) => document.activeElement === document.querySelector(selector), {}, trigger);
  await focusVisible(trigger);
  await activate('.toolbar .filter-row button:first-child');
  await page.waitForFunction(() => document.querySelector('#ban-1 .state-badge.active') !== null);
}
async function contrastStatus() {
  const values = await page.$eval('.queue-page-status', (element) => {
    const html = document.documentElement, theme = html.getAttribute('data-theme'), calm = html.classList.contains('calm-mode');
    const freeze = document.createElement('style');
    freeze.textContent = '*,*::before,*::after{transition-duration:0s!important;animation-duration:0s!important}';
    document.head.append(freeze);
    const parse = (color) => {
      const n = (color.match(/[\d.]+/g) || []).map(Number);
      if (color.startsWith('color(srgb')) return [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1];
      return n.length < 3 ? [0, 0, 0, 0] : [n[0], n[1], n[2], n[3] ?? 1];
    };
    const blend = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
    const luminance = (color) => {
      const linear = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * linear(color[0]) + 0.7152 * linear(color[1]) + 0.0722 * linear(color[2]);
    };
    const result = [];
    for (const [name, quiet] of [['light', false], ['dark', false], ['light', true], ['dark', true]]) {
      html.setAttribute('data-theme', name); html.classList.toggle('calm-mode', quiet);
      const layers = [];
      for (let node = element; node; node = node.parentElement) {
        const color = parse(getComputedStyle(node).backgroundColor);
        if (color[3] > 0) layers.unshift(color);
        if (color[3] === 1) break;
      }
      const bg = layers.reduce((baseColor, layer) => blend(layer, baseColor), [255, 255, 255, 1]);
      const fg = blend(parse(getComputedStyle(element).color), bg);
      const [high, low] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
      result.push({ theme: `${quiet ? 'calm-' : ''}${name}`, ratio: (high + 0.05) / (low + 0.05) });
    }
    if (theme === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', theme);
    html.classList.toggle('calm-mode', calm); freeze.remove(); return result;
  });
  for (const { theme, ratio } of values) assert(ratio >= 4.5, `Estado de página ${theme}: ${ratio.toFixed(2)}:1`);
}
async function expectPage(number, total) {
  const text = state.lang === 'es' ? `Página ${number} de ${total}` : `Page ${number} of ${total}`;
  await page.waitForFunction((expected) => document.querySelector('.queue-page-status')?.textContent.includes(expected), {}, text);
  assert.equal(await page.$eval('.queue-page-status', (node) => node.getAttribute('role')), 'status');
}
async function open(scenario, lang, count = scenario.size + 1) {
  state = { ...scenario, lang, rows: Array.from({ length: count }, (_, i) => scenario.make(i + 1)), reads: [], mutations: 0,
    shrink: false, holdFallback: false, failFallback: false, waiting: null };
  await page.evaluate((language) => {
    const session = JSON.parse(sessionStorage.getItem('serenity.session'));
    session.user.lang = language;
    sessionStorage.setItem('serenity.session', JSON.stringify(session));
    localStorage.setItem('serenity.lang', language);
  }, lang);
  await page.goto(`${base}/moderacion?pestana=${scenario.slug}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(scenario.first);
  await page.waitForFunction((language) => document.documentElement.lang === language, {}, lang);
  await expectPage(1, Math.ceil(count / scenario.size));
}
async function checkBanExpiry(lang) {
  const initial = Date.now(), expiry = initial + 60_000;
  const timed = { ...scenarios[1], make: (id) => ({ ...ban(id), expiresAt: new Date(expiry).toISOString(), remainingSeconds: 60 }) };
  await open(timed, lang, 1);
  // The UI clock ticks normally, but its source is controllable: this also
  // reproduces a suspended browser whose interval has not yet fired.
  await page.evaluate((now) => {
    window.__serenityOriginalNow = Date.now;
    window.__serenityClock = now;
    Date.now = () => window.__serenityClock;
  }, initial);
  const rowLift = '#ban-1 .row-actions button:last-child';
  const sheetLift = '.ban-detail-dialog .ban-actions button:first-child';
  try {
    await activate('#ban-1 .row-actions button:first-child');
    await checkBanDialogGeometry(lang);
    assert.notEqual(await page.$('.ban-timer'), null);
    const button = await page.$(sheetLift);
    await button.focus();
    await page.evaluate((now) => { window.__serenityClock = now; }, expiry + 1_000);
    await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-disabled') === 'true', {}, sheetLift);
    const sheet = await button.evaluate((node) => ({ focused: document.activeElement === node,
      disabled: node.getAttribute('aria-disabled'), busy: node.getAttribute('aria-busy'), title: node.title }));
    assert(sheet.focused && sheet.disabled === 'true' && sheet.busy === null,
      `La ficha debe conservar el foco sin anunciar una petición: ${JSON.stringify(sheet)}`);
    assert.equal(sheet.title, lang === 'es' ? 'Sanción expirada' : 'Sanction expired');
    assert.equal(await page.$('.ban-timer'), null);
    assert.match(await page.$eval('.ban-detail-dialog .dialog-head', (node) => node.textContent),
      lang === 'es' ? /Expirada/ : /Expired/);
    assert.match(await page.$eval('.ban-detail-dialog .ban-state-line', (node) => node.textContent),
      lang === 'es' ? /Expirada el/ : /Expired on/);
    await page.keyboard.press('Enter'); await pause(80);
    assert.equal(await page.$('.confirm-dialog'), null, 'Una acción caducada no abre confirmación');
    assert.equal(state.mutations, 0);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.ban-detail-dialog', { hidden: true });
    await page.waitForFunction(() => document.activeElement === document.querySelector('#ban-1 .row-actions button:first-child'));
    await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-disabled') === 'true', {}, rowLift);
    assert.match(await page.$eval('#ban-1 .state-badge', (node) => node.textContent), lang === 'es' ? /Expirada/ : /Expired/);
    await page.$eval(rowLift, (node) => { node.scrollIntoView({ block: 'center', behavior: 'instant' }); node.focus(); });
    await focusVisible(rowLift);
    await page.keyboard.press('Enter'); await pause(80);
    assert.equal(await page.$('.confirm-dialog'), null, 'La acción caducada de la fila tampoco se ejecuta');

    // Return to the earlier instant, open a valid confirmation, and advance the
    // real clock before the next visual tick. No POST may leave the browser.
    await page.evaluate((now) => { window.__serenityClock = now; }, initial);
    await page.waitForFunction((selector) => !document.querySelector(selector)?.hasAttribute('aria-disabled'), {}, rowLift);
    await activate(rowLift);
    await page.waitForSelector('.confirm-dialog');
    await page.waitForFunction(() => !!document.activeElement?.closest('.confirm-dialog'));
    await page.evaluate((now) => { window.__serenityClock = now; }, expiry + 1_000);
    await activate('.confirm-actions button:last-child');
    await page.waitForSelector('.confirm-dialog', { hidden: true });
    await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-disabled') === 'true', {}, rowLift);
    await page.waitForFunction((selector) => document.activeElement === document.querySelector(selector), {}, rowLift);
    assert.equal(state.mutations, 0, 'Una confirmación caducada no envía el levantamiento');
  } finally {
    await page.evaluate(() => { Date.now = window.__serenityOriginalNow; delete window.__serenityOriginalNow; delete window.__serenityClock; });
  }
}
async function mutate() {
  switch (state.key) {
    case 'reports':
      await page.$eval(`${state.last} .pick`, (input) => { input.scrollIntoView({ block: 'center' }); input.focus(); });
      await page.keyboard.press('Space'); await page.waitForSelector('.bulk-bar');
      await activate('.bulk-bar .btn-primary'); await confirm(); break;
    case 'bans': await activate(`${state.last} .row-actions button:last-child`); await confirm(); break;
    case 'appeals': await activate(`${state.last} .resolution .btn-primary`); await confirm(); break;
    case 'safety':
      await activate(`${state.last} .row-action`);
      await page.waitForFunction(() => !!document.activeElement?.matches('.safety-card .review-form input:checked'));
      await activate(`${state.last} .review-form button[type="submit"]`); break;
  }
}

try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  sessionUser = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')).user);
  assert.equal(sessionUser.role, 'ADMIN', 'La prueba necesita una sesión de administrador');
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url()), method = request.method();
    if (method === 'GET' && url.pathname === '/api/auth/me') {
      void respond(request, 200, { ...sessionUser, lang: state?.lang ?? 'es' }); return;
    }
    if (method === 'GET' && url.pathname === '/api/moderation/warnings') { warnings++; void respond(request, 200, []); return; }
    if (method === 'GET' && url.pathname === '/api/moderation/safety/overview') {
      overviews++; void respond(request, 200, { open: 1, openHigh: 1, reviewed: 0 }); return;
    }
    if (method === 'GET' && state && url.pathname === state.path
        && (state.key !== 'log' || Number(url.searchParams.get('size')) === state.size)) {
      const number = Number(url.searchParams.get('page') ?? 0);
      state.reads.push(number);
      const rows = state.key === 'bans' && url.searchParams.get('filter') === 'history' && state.historyRows
        ? state.historyRows : state.rows;
      const body = pageOf(rows, number, state.size);
      if (state.shrink && number === 0 && state.holdFallback) { state.holdFallback = false; hold(request, body); return; }
      if (state.shrink && number === 0 && state.failFallback) { state.failFallback = false; replyLater(request, 503, {}); return; }
      replyLater(request, 200, body, 120); return;
    }
    if (method === 'POST' && state && state.key !== 'log') {
      const last = state.rows.at(-1);
      const path = state.key === 'reports' ? '/api/reports/bulk'
        : state.key === 'bans' ? `/api/moderation/bans/${last?.id}/lift`
          : state.key === 'appeals' ? `/api/moderation/appeals/${last?.id}/resolve`
            : `/api/moderation/safety/${last?.key}/review`;
      if (url.pathname === path) {
        state.mutations++;
        state.rows.pop(); state.shrink = true;
        const body = state.key === 'reports' ? { requested: 1, processed: 1, skipped: 0 }
          : state.key === 'bans' ? { ...last, liftedAt: createdAt }
            : state.key === 'appeals' ? { ...last, status: 'ACCEPTED' }
              : { ...last, status: 'REVIEWED', outcome: 'SUPPORT_OFFERED', reviewedAt: createdAt, reviewedByUsername: 'EquipoSerenidad' };
        // Let the confirmation hand focus back to its trigger before the response.
        replyLater(request, 200, body, 250); return;
      }
    }
    if (url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      if (!['/api/presence/ping', '/api/notifications/stream-ticket'].includes(url.pathname)) {
        unexpected.push(`${method} ${url.pathname}`);
      }
      void respond(request, 503, {}); return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) for (const lang of ['es', 'en']) {
    const height = forcedHeight ?? (width < 500 ? 844 : 900);
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    for (const scenario of scenarios.filter((item) => item.key !== 'log')) {
      await open(scenario, lang);
      await contrastStatus(); await noOverflow();
      if (scenario.key === 'bans') { await checkBanDetail(lang); await checkHistoricBanDetail(lang); }
      await choosePage(2);
      await focusVisible(state.heading);
      await page.waitForSelector(state.last);
      await expectPage(2, 2);
      const firstControl = state.key === 'safety' ? '.safety-panel .section-head button'
        : state.key === 'bans' ? '.toolbar .chip' : '.console-main > .filter-row .chip';
      await page.keyboard.press('Tab');
      await page.waitForFunction((selector) => document.activeElement === document.querySelector(selector), {}, firstControl);
      await focusVisible(firstControl);
      const beforeWarnings = warnings, beforeOverviews = overviews;
      state.holdFallback = true;
      await mutate();
      const pending = await waitForHeld();
      assert.deepEqual(state.reads.slice(-2), [1, 0], `${state.key}: vuelve a la última página real`);
      assert.equal(await page.$eval('.queue-page-status', (node) => node.textContent.trim()), '', 'No anuncia datos antiguos mientras carga');
      assert.equal(await page.$('.console-main .empty-state:not(.load-error)'), null, 'Una carga pendiente no es una cola vacía');
      if (state.key === 'bans') {
        // A delayed refresh must not pull the moderator away from a filter they chose.
        await page.$eval('.toolbar .chip', (button) => button.focus());
      }
      await release(pending);
      await page.waitForSelector(state.first);
      await expectPage(1, 1);
      await pause(180);
      if (state.key === 'bans') {
        await focusVisible('.toolbar .chip');
        assert.equal(warnings, beforeWarnings + 1, 'La página recuperada no duplica la lectura de avisos');
      } else {
        await page.waitForFunction((selector) => document.activeElement === document.querySelector(selector), {}, state.heading);
        await focusVisible(state.heading);
      }
      if (state.key === 'safety') assert.equal(overviews, beforeOverviews + 1, 'La recuperación no duplica contadores');
      if (state.key === 'reports') {
        // Even in a short viewport the notice remains reachable and its own
        // close control scrolls into the clipped notice area, not under the dock.
        const close = '.feedback-outlet .card--success .card-close';
        await page.waitForSelector(close);
        await checkControl(close);
        await page.$eval(close, (button) => button.focus());
        await focusVisible(close);
        const visible = await page.$eval(close, (button) => {
          const box = button.getBoundingClientRect(), outlet = button.closest('.feedback-outlet').getBoundingClientRect();
          return box.top >= outlet.top - 1 && box.bottom <= outlet.bottom + 1;
        });
        assert(visible, 'El botón de cerrar el aviso queda recortado');
      }
      await noOverflow();
    }

    // Expiry can happen while a detail or a confirmation has keyboard focus.
    await checkBanExpiry(lang);

    // The audit trail already returns focus to its title. It must also recover
    // when all entries disappear, and announce the actual page in both languages.
    await open(scenarios[4], lang, 31);
    state.rows = []; state.shrink = true; state.holdFallback = true;
    await choosePage(3); await focusVisible(state.heading);
    const empty = await waitForHeld();
    assert.deepEqual(state.reads.slice(-2), [2, 0]);
    assert.equal(await page.$eval('.queue-page-status', (node) => node.textContent.trim()), '');
    await release(empty);
    await page.waitForSelector('app-moderation-log .empty-state');
    const emptyText = lang === 'es' ? 'Sin resultados' : 'No results';
    await page.waitForFunction((text) => document.querySelector('.queue-page-status')?.textContent.includes(text), {}, emptyText);
    assert.equal(await page.$('app-moderation-log app-pagination'), null);
    await noOverflow();

    // A failed fallback keeps its real page as retry target, never a false empty state.
    await open(scenarios[2], lang);
    await choosePage(2); await page.waitForSelector(state.last);
    state.failFallback = true;
    await mutate();
    await page.waitForSelector('app-load-error button');
    assert.deepEqual(state.reads.slice(-2), [1, 0]);
    assert.equal(await page.$eval('.queue-page-status', (node) => node.textContent.trim()), '');
    await activate('app-load-error button');
    await page.waitForSelector(state.first);
    await expectPage(1, 1);
    assert.deepEqual(state.reads.slice(-3), [1, 0, 0]);
    await noOverflow();
    console.log(`${width}×${height} / ${font}px / ${lang}: paginación, foco, recuperación, reintento y contraste OK`);
  }
  assert.deepEqual(unexpected, [], 'Ninguna escritura de moderación debe llegar a la API');
  assert.deepEqual(errors, [], 'Sin errores JavaScript');
} finally {
  for (const request of held) await respond(request, 503, {});
  await browser.close();
}
