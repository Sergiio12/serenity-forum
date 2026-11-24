// Resumen y actividad: sesión real, pero respuestas y permisos simulados. Tras
// iniciar sesión se bloquean todas las escrituras, incluso presencia y SSE.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const user = process.env.SERENITY_ADMIN ?? 'admin';
const password = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';
const widths = (process.env.SERENITY_MODERATION_WIDTHS ?? '1366,390').split(',').map(Number);
const fontSize = Number(process.env.SERENITY_OVERVIEW_FONT ?? 16);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(fontSize) || fontSize < 12) {
  throw new Error('Anchos o tamaño de letra inválidos');
}

const browser = await launch({ width: widths[0], height: 900 }, { defaultFontSize: fontSize });
const page = await browser.newPage();
const errors = [];
const writes = [];
page.on('pageerror', (error) => errors.push(error.message));
let phase = 'stable';
let fakeUser = null;
let languageChange = false;
let originalUser;
const counts = { overview: 0, activity: 0, pending: 0 };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reply = (request, status, body, delay = 0) => {
  setTimeout(() => void request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {}), delay);
};
const summary = (reports) => ({
  pending: reports, openReports: reports, quarantined: 0, openAppeals: 0, activeBans: 0,
  resolvedReports: 0, bannedUsers: 0, mutedUsers: 0, deletedThreads: 0, logEntries: 1,
  isolations: 0, warnings: 0,
});
const activity = (target) => ({
  items: [{ id: target === 'caso_primero' ? 1 : 2, moderatorUsername: 'EquipoSerenidad', action: 'WARN',
    targetType: 'USUARIO', targetLabel: target, detail: 'Nota simulada', createdAt: '2026-10-19T10:00:00Z' }],
  page: 0, size: 8, totalElements: 1, totalPages: 1,
});

async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function focused(selector) {
  return page.$eval(selector, (element) => document.activeElement === element);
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
      return [{ tag: element.tagName, className: String(element.className).slice(0, 80), right: Math.round(rect.right) }];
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
async function verifySession(role, permissions) {
  fakeUser = { ...originalUser, role, permissions };
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
async function waitForReportCount(number) {
  await page.waitForFunction((value) => {
    const card = [...document.querySelectorAll('.overview-grid .stat-card')]
      .find((element) => /Denuncias abiertas|Open reports/.test(element.textContent));
    return card?.querySelector('.value')?.textContent.trim() === String(value);
  }, {}, number);
}

try {
  await spanish(page);
  await signIn(page, base, api, user, password);
  originalUser = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')).user);
  assert.equal(originalUser.role, 'ADMIN', 'La prueba necesita una sesión de administrador');
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
      const background = ['/api/presence/ping', '/api/notifications/stream-ticket'].includes(pathname);
      const language = languageChange && request.method() === 'PUT' && pathname === '/api/members/me/settings';
      if (!background && !language) writes.push(`${request.method()} ${pathname}`);
      reply(request, 503, {});
      return;
    }
    if (request.method() === 'GET' && pathname === '/api/auth/me' && fakeUser) { reply(request, 200, fakeUser); return; }
    if (request.method() === 'GET' && pathname === '/api/moderation/overview') {
      counts.overview++;
      if (phase === 'overviewFail') { reply(request, 503, {}, 150); return; }
      if (phase === 'race' || phase === 'revoke') { reply(request, 200, summary(99), 1500); return; }
      reply(request, 200, summary(3), phase === 'retrySummary' ? 850 : 80);
      return;
    }
    if (request.method() === 'GET' && pathname === '/api/moderation/log') {
      counts.activity++;
      if (phase === 'refreshFail') { reply(request, 503, {}, 900); return; }
      if (phase === 'revoke') { reply(request, 200, activity('tardío'), 1500); return; }
      reply(request, 200, activity(phase === 'stable' ? 'caso_primero' : 'caso_segundo'), phase === 'retryActivity' ? 900 : 80);
      return;
    }
    if (request.method() === 'GET' && pathname === '/api/moderation/pending-count') {
      counts.pending++;
      if (phase === 'race') { reply(request, 200, { count: 2, reports: 2, quarantined: 0, appeals: 0 }, 150); return; }
      if (phase === 'revoke') { reply(request, 200, { count: 99, reports: 99, quarantined: 0, appeals: 0 }, 1500); return; }
      if (phase === 'appeals') { reply(request, 200, { count: 1, reports: 0, quarantined: 0, appeals: 1 }, 80); return; }
      reply(request, 200, { count: 3, reports: 3, quarantined: 0, appeals: 0 }, 80);
      return;
    }
    if (request.method() === 'GET' && pathname === '/api/moderation/safety/overview') {
      reply(request, 200, { open: 2, openHigh: 0, reviewed: 0 }, 80); return;
    }
    if (request.method() === 'GET' && pathname === '/api/reports') {
      reply(request, 200, { items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 }); return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) {
    phase = 'stable';
    fakeUser = null;
    await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
    await page.goto(base + '/moderacion', { waitUntil: 'networkidle2' });
    await page.waitForSelector('.activity-row');
    await page.waitForFunction(() => document.querySelector('.activity-row')?.textContent.includes('caso_primero'));
    await waitForReportCount(3);
    await control('.refresh-overview');
    await control('.team-activity .section-head button');
    await noOverflow();

    phase = 'refreshFail';
    const beforeRefresh = { overview: counts.overview, activity: counts.activity };
    await activate('.refresh-overview');
    await busy('.refresh-overview');
    await page.waitForSelector('.activity-status[role="status"]');
    await contrast('.activity-status');
    assert((await page.$eval('.team-activity', (element) => element.textContent)).includes('caso_primero'));
    await page.$eval('.refresh-overview', (button) => button.click());
    assert.equal(counts.overview, beforeRefresh.overview + 1);
    assert.equal(counts.activity, beforeRefresh.activity + 1);
    await page.waitForSelector('.activity-empty[role="alert"] button');
    assert((await page.$eval('.team-activity', (element) => element.textContent)).includes('caso_primero'));
    assert.equal(await focused('.refresh-overview'), true);
    await control('.activity-empty[role="alert"] button');
    await contrast('.activity-empty[role="alert"] span');
    await noOverflow();
    fs.mkdirSync('out', { recursive: true });
    await page.screenshot({ path: `out/overview-refresh-error-${width}.png`, fullPage: true });

    phase = 'retryActivity';
    const beforeRetry = counts.activity;
    await activate('.activity-empty[role="alert"] button');
    await busy('.activity-empty[role="alert"] button');
    await page.$eval('.activity-empty[role="alert"] button', (button) => button.click());
    assert.equal(counts.activity, beforeRetry + 1);
    await page.waitForFunction(() => document.querySelector('.activity-row')?.textContent.includes('caso_segundo'));
    assert.equal(await focused('#team-activity-title'), true);

    // A newer poll beats a slower overview; all three surfaces agree.
    phase = 'race';
    await activate('.refresh-overview');
    await busy('.refresh-overview');
    await verifySession('ADMIN', []);
    await waitForReportCount(2);
    await wait(1700);
    await waitForReportCount(2);
    assert.equal((await page.$eval('.console-side a[href*="pestana=denuncias"] .tab-badge', (badge) => badge.textContent)).trim(), '2');
    assert.equal((await page.$eval('.main-nav a[href*="/moderacion"] .mail-badge', (badge) => badge.textContent)).trim(), '2');

    // Losing audit leaves the independently authorised safety badge in place.
    phase = 'revoke';
    await activate('.refresh-overview');
    await busy('.refresh-overview');
    await verifySession('STAFF', ['moderation.reports', 'moderation.safety']);
    await page.waitForFunction(() => !document.querySelector('.refresh-overview')
      && !!document.querySelector('.console-side a[href*="pestana=senales"] .tab-badge'));
    await wait(1700);
    assert.equal(await page.$('.main-nav a[href*="/moderacion"] .mail-badge'), null);
    assert.equal(await page.$('.console-side a[href*="pestana=denuncias"] .tab-badge'), null);
    assert.equal((await page.$eval('.console-side a[href*="pestana=senales"] .tab-badge', (badge) => badge.textContent)).trim(), '2');
    assert.equal(await page.$('.team-activity'), null);

    phase = 'restored';
    await verifySession('ADMIN', []);
    await page.waitForFunction(() => [...document.querySelectorAll('.console-side a')]
      .some((link) => link.textContent.includes('Resumen')));
    await page.evaluate(() => [...document.querySelectorAll('.console-side a')]
      .find((link) => link.textContent.includes('Resumen')).click());
    await page.waitForSelector('.refresh-overview');
    await page.waitForSelector('.activity-row');
    await waitForReportCount(3);

    phase = 'appeals';
    await verifySession('ADMIN', []);
    await page.waitForSelector('.main-nav a[href="/moderacion?pestana=apelaciones"]');

    // Initial failure retains focus during retry and restores it to the new refresh control.
    phase = 'overviewFail';
    await page.goto(base + '/moderacion', { waitUntil: 'networkidle2' });
    await page.waitForSelector('.overview-failed button');
    await control('.overview-failed button');
    phase = 'retrySummary';
    const beforeSummaryRetry = counts.overview;
    await activate('.overview-failed button');
    await busy('.overview-failed button');
    await page.$eval('.overview-failed button', (button) => button.click());
    assert.equal(counts.overview, beforeSummaryRetry + 1);
    await page.waitForSelector('.refresh-overview');
    await page.waitForFunction(() => document.activeElement?.classList.contains('refresh-overview'));
    await page.waitForSelector('.activity-row');

    // Language setting stays local; the accompanying PUT is also blocked.
    languageChange = true;
    await page.$eval('.lang-switch button[lang="en"]', (button) => button.click());
    await page.waitForFunction(() => document.querySelector('#team-activity-title')?.textContent.includes('Recent team activity'));
    phase = 'refreshFail';
    await activate('.refresh-overview');
    await page.waitForFunction(() => document.querySelector('.activity-empty[role="alert"]')?.textContent.includes('Could not refresh activity'));
    assert((await page.$eval('.activity-empty[role="alert"] button', (button) => button.textContent)).includes('Retry'));
    await contrast('.activity-empty[role="alert"] span');
    await noOverflow();
    await page.$eval('.lang-switch button[lang="es"]', (button) => button.click());
    await page.waitForFunction(() => document.documentElement.lang === 'es');
    languageChange = false;
    console.log(`${width}px/${fontSize}px: resumen, actividad, foco, carreras, permisos y destinos ES/EN OK`);
  }
  assert.deepEqual(writes, [], 'No se realizan escrituras API');
  assert.deepEqual(errors, [], 'Sin errores JavaScript');
} finally {
  await browser.close();
}
