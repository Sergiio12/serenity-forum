// Chromium emulates forced colors and its light/dark palettes. This exercises
// real Angular screens and keyboard activation, not Windows High Contrast or a
// screen reader; those still need testing on the corresponding devices.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const viewports = [
  { width: 1366, height: 900, font: 16 },
  { width: 390, height: 844, font: 16 },
  { width: 320, height: 240, font: 32 },
];
const writes = [], errors = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const respond = (request, status, body) => request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});

/** Sample a keyboard focus ring and its adjacent composited system-color surface. */
async function focusRing(page, selector) {
  await page.keyboard.press('Tab'); // Use keyboard modality before programmatic focus.
  await page.$eval(selector, (element) => element.focus());
  await wait(100);
  const info = await page.$eval(selector, (element) => {
    const parse = (value) => {
      const parts = (value.match(/[\d.]+/g) || []).map(Number);
      return parts.length === 3 ? [...parts, 1] : parts;
    };
    const blend = (front, back) => [0, 1, 2].map((i) => front[i] * front[3] + back[i] * (1 - front[3])).concat(1);
    const luminance = (rgb) => {
      const c = rgb.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a, b) => { const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };
    const probe = document.createElement('span'); probe.style.backgroundColor = 'Canvas'; document.body.append(probe);
    let surface = parse(getComputedStyle(probe).backgroundColor); probe.remove();
    const style = getComputedStyle(element), layers = [];
    // An inset ring lies on the control; an outset ring lies on its parent.
    for (let node = parseFloat(style.outlineOffset) < 0 ? element : element.parentElement; node; node = node.parentElement) {
      layers.unshift(parse(getComputedStyle(node).backgroundColor));
    }
    for (const layer of layers) if (layer.length === 4) surface = blend(layer, surface);
    const outline = parse(style.outlineColor);
    return { focused: document.activeElement === element, focusVisible: element.matches(':focus-visible'),
      style: style.outlineStyle, width: parseFloat(style.outlineWidth), offset: parseFloat(style.outlineOffset),
      contrast: outline.length === 4 ? ratio(blend(outline, surface), surface) : 0, color: style.outlineColor };
  });
  assert(info.focused && info.focusVisible && info.style === 'solid' && info.width >= 2 && info.contrast >= 3,
    `Foco sin contorno legible en ${selector}: ${JSON.stringify(info)}`);
  return info;
}

async function currentState(page, selector, selected) {
  const style = await page.$eval(selector, (element) => {
    const css = getComputedStyle(element);
    return { line: css.textDecorationLine, decoration: css.textDecorationStyle,
      border: css.borderTopStyle, width: parseFloat(css.borderTopWidth) };
  });
  if (selected === 'link') assert(style.line.includes('underline') && style.decoration === 'double', JSON.stringify(style));
  if (selected === 'button') assert(style.border === 'double' && style.width >= 3, JSON.stringify(style));
  if (selected === 'inactive-link') assert(style.decoration !== 'double' || !style.line.includes('underline'), JSON.stringify(style));
  if (selected === 'inactive-button') assert(style.border !== 'double', JSON.stringify(style));
}

for (const { width, height, font } of viewports) {
  const browser = await launch({ width, height, deviceScaleFactor: 1 }, { defaultFontSize: font });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await spanish(page);
    await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
    const sessionUser = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')).user);
    assert.equal(sessionUser.role, 'ADMIN', 'La prueba necesita una sesión de administrador');
    let language = 'es';
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      const url = new URL(request.url()), method = request.method();
      if (method === 'GET' && url.pathname === '/api/auth/me') {
        void respond(request, 200, { ...sessionUser, lang: language }); return;
      }
      if (method === 'GET' && url.pathname === '/api/search/quick') {
        void respond(request, 200, { threads: [{ id: 4, title: 'Una conversación tranquila', replyCount: 1 }], members: [] }); return;
      }
      if (url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        if (!['/api/presence/ping', '/api/notifications/stream-ticket'].includes(url.pathname)) writes.push(`${method} ${url.pathname}`);
        void respond(request, 503, {}); return;
      }
      void request.continue().catch(() => {});
    });
    const client = await page.createCDPSession();
    for (const palette of ['light', 'dark']) for (const lang of ['es', 'en']) {
      language = lang;
      await client.send('Emulation.setEmulatedMedia', { features: [
        { name: 'forced-colors', value: 'active' }, { name: 'prefers-color-scheme', value: palette },
      ] });
      await page.evaluate((value) => {
        localStorage.setItem('serenity.lang', value);
        const session = JSON.parse(sessionStorage.getItem('serenity.session'));
        session.user.lang = value; sessionStorage.setItem('serenity.session', JSON.stringify(session));
      }, lang);
      await page.goto(`${base}/busqueda`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((value) => document.documentElement.lang === value, {}, lang);
      await page.waitForSelector('.search-box input[name="q"]');
      await page.keyboard.press('Tab');
      assert(await page.evaluate(() => document.activeElement?.matches(':focus-visible')), 'Tab no mostró foco');
      // Even before the scroll threshold, the back-to-top control must not
      // remain transparent if keyboard focus reaches it.
      await page.$eval('.back-to-top', (button) => button.focus({ preventScroll: true }));
      await wait(220);
      assert(await page.$eval('.back-to-top', (button) => document.activeElement === button
        && button.matches(':focus-visible') && Number(getComputedStyle(button).opacity) >= 0.99),
      'Volver arriba quedó invisible al recibir foco');
      await focusRing(page, '.search-box input[name="q"]');
      await focusRing(page, '.search-box button[type="submit"]');
      if (width < 500) {
        await currentState(page, '.mobile-dock a[aria-current="page"]', 'link');
        await currentState(page, '.mobile-dock a:not([aria-current])', 'inactive-link');
        const ring = await focusRing(page, '.mobile-dock a[aria-current="page"]');
        assert(ring.offset < 0, 'El foco del dock debe quedar dentro de la ventana');
      }

      await page.goto(`${base}/moderacion?pestana=sanciones`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.console-main .toolbar .btn-primary');
      await currentState(page, '.console-side a[aria-current="page"]', 'link');
      await currentState(page, '.console-side a:not([aria-current])', 'inactive-link');
      await currentState(page, '.toolbar button[aria-pressed="true"]', 'button');
      await currentState(page, '.toolbar button[aria-pressed="false"]', 'inactive-button');
      await focusRing(page, '.console-side a[aria-current="page"]');
      await focusRing(page, '.toolbar button[aria-pressed="true"]');
      await focusRing(page, '.console-main .toolbar .btn-primary');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.ban-dialog');
      await page.waitForFunction(() => document.activeElement?.id === 'ban-target');
      await focusRing(page, '#ban-target');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'ban-reason');
      await focusRing(page, '#ban-reason');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.ban-dialog', { hidden: true });

      await page.evaluate(() => window.ng.getComponent(document.querySelector('app-feedback-outlet')).feedback.info('Aviso', { duration: 0 }));
      await page.waitForSelector('.feedback-outlet .card');
      const noticeRing = await focusRing(page, '.feedback-outlet');
      assert(noticeRing.offset < 0, 'El contorno de la bandeja debe quedar dentro de la región');
      await focusRing(page, '.feedback-outlet .card-close');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.feedback-outlet .card', { hidden: true });

      await page.goto(`${base}/admin?pestana=seguridad`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.console-side [role="tab"][aria-selected="true"]');
      await currentState(page, '.console-side [role="tab"][aria-selected="true"]', 'button');
      await currentState(page, '.console-side [role="tab"][aria-selected="false"]', 'inactive-button');
      await focusRing(page, '.console-side [role="tab"][aria-selected="true"]');
      await focusRing(page, '.audit-toolbar input[name="actor"]');

      // The warning dialog uses button-based radio choices, not native radios.
      // Selecting a different value changes its shape without sending a warning.
      await page.goto(`${base}/t/4`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.post');
      const directWarning = await page.evaluate(() => [...document.querySelectorAll('.post [data-action="warn"]')]
        .some((button) => button.getBoundingClientRect().width > 0));
      if (!directWarning) {
        await page.waitForSelector('.post .post-action[aria-haspopup="menu"]');
        await page.$eval('.post .post-action[aria-haspopup="menu"]', (button) => button.click());
      }
      await page.waitForSelector('.post [data-action="warn"]', { visible: true });
      await page.$eval('.post [data-action="warn"]', (button) => button.click());
      await page.waitForSelector('.warn-dialog button[role="radio"][aria-checked="true"]');
      await currentState(page, '.warn-dialog button[role="radio"][aria-checked="true"]', 'button');
      await currentState(page, '.warn-dialog button[role="radio"][aria-checked="false"]', 'inactive-button');
      await focusRing(page, '.warn-dialog button[role="radio"][aria-checked="false"]');
      await page.keyboard.press('Enter');
      await currentState(page, '.warn-dialog button[role="radio"]:focus', 'button');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.warn-dialog', { hidden: true });

      await page.goto(`${base}/ajustes?tab=apariencia`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('button.switch[role="switch"]');
      const toggle = 'button.switch[role="switch"]';
      await focusRing(page, toggle);
      const knob = () => page.$eval(toggle, (button) => {
        const track = button.getBoundingClientRect(), element = button.querySelector('.knob'), rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return { checked: button.getAttribute('aria-checked'), x: rect.left - track.left,
          inside: rect.left >= track.left && rect.right <= track.right && rect.top >= track.top && rect.bottom <= track.bottom,
          border: parseFloat(style.borderTopWidth), icon: element.querySelector('svg')?.innerHTML };
      });
      const first = await knob();
      await page.keyboard.press('Space'); await wait(220);
      const second = await knob();
      assert(first.checked !== second.checked && Math.abs(first.x - second.x) >= 15
        && first.inside && second.inside && first.border >= 1 && second.border >= 1 && first.icon !== second.icon,
      `El interruptor no comunica ambos estados sin color: ${JSON.stringify({ first, second })}`);
      await page.keyboard.press('Space'); // Restore the local preference.

      if (width >= 1000) {
        await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.header-search input', { visible: true });
        await page.focus('.header-search input'); await page.keyboard.type('calma');
        await page.waitForSelector('.quick-option[role="option"]');
        await page.keyboard.press('ArrowDown');
        const option = await page.$eval('.quick-option[aria-selected="true"]', (element) => {
          const css = getComputedStyle(element);
          return { style: css.outlineStyle, width: parseFloat(css.outlineWidth), offset: parseFloat(css.outlineOffset) };
        });
        assert(option.style === 'solid' && option.width >= 2 && option.offset < 0,
          `La sugerencia activa no se distingue: ${JSON.stringify(option)}`);
        await page.keyboard.press('Escape');
      }
      console.log(`${width}×${height} / ${font}px / ${palette} / ${lang}: foco, selección, avisos y diálogo en colores forzados OK`);
    }
  } finally {
    await browser.close();
  }
}
assert.deepEqual(writes, [], `No se esperaban escrituras: ${writes.join(', ')}`);
assert.deepEqual(errors, [], `Errores de página: ${errors.join(', ')}`);
