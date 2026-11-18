// Ensaya el outlet real con avisos simulados. No se envían escrituras a la API.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_FEEDBACK_WIDTHS ?? '1366,390').split(',').map(Number);
const font = Number(process.env.SERENITY_FEEDBACK_FONT ?? 16);
const forcedHeight = process.env.SERENITY_FEEDBACK_HEIGHT ? Number(process.env.SERENITY_FEEDBACK_HEIGHT) : null;
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(font) || font < 12
    || (forcedHeight !== null && (!Number.isInteger(forcedHeight) || forcedHeight < 200))) {
  throw new Error('Anchos, altura o tamaño de letra inválidos');
}

const browser = await launch({ width: widths[0], height: forcedHeight ?? 900 }, { defaultFontSize: font });
const page = await browser.newPage();
page.setDefaultTimeout(10000);
const errors = [], unexpected = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const respond = (request, status, body) => request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
page.on('pageerror', (error) => errors.push(error.message));
let sessionUser, language = 'es';

async function focusedVisible(selector, { modal = false } = {}) {
  await wait(120);
  const result = await page.$eval(selector, (element) => {
    const box = element.getBoundingClientRect(), tray = document.querySelector('.feedback-outlet');
    const notice = tray.getBoundingClientRect(), header = document.querySelector('.site-header').getBoundingClientRect();
    const dock = document.querySelector('.mobile-dock'), dockBox = dock.getBoundingClientRect();
    const dockTop = getComputedStyle(dock).display === 'none' ? innerHeight : Math.min(innerHeight, dockBox.top);
    const inside = tray.contains(element), modalBox = element.closest('.modal-card')?.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { focused: document.activeElement === element, hit: !!hit && (hit === element || element.contains(hit)),
      left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: innerWidth, height: innerHeight,
      header: header.bottom, dockTop, inside, trayTop: notice.top, trayBottom: notice.bottom,
      modalTop: modalBox?.top, modalBottom: modalBox?.bottom,
      covered: !inside && box.left < notice.right && box.right > notice.left && box.top < notice.bottom && box.bottom > notice.top,
      parents: [...(element.closest('.ban-dialog') ? [element.closest('.form-field'), element.closest('.ban-dialog'), element.closest('.modal-backdrop')] : [])]
        .filter(Boolean).map((node) => ({ name: node.className, left: node.getBoundingClientRect().left,
          right: node.getBoundingClientRect().right, scroll: node.scrollWidth, client: node.clientWidth })),
      hitNode: hit ? `${hit.tagName}.${hit.className?.baseVal ?? hit.className ?? ''}` : null };
  });
  const vertical = modal ? result.top >= -1 && result.bottom <= result.height + 1
      && result.top >= result.modalTop - 1 && result.bottom <= result.modalBottom + 1
    : result.top >= result.header - 1 && result.bottom <= result.dockTop + 1 && !result.covered
      && (!result.inside || (result.top >= result.trayTop - 1 && result.bottom <= result.trayBottom + 1));
  assert(result.focused && result.hit && vertical && result.left >= -1 && result.right <= result.width + 1,
    `Foco oculto, recortado o tapado en ${selector}: ${JSON.stringify(result)}`);
}

async function checkButton(selector, touch) {
  const value = await page.$eval(selector, (button) => {
    const box = button.getBoundingClientRect(), css = getComputedStyle(button);
    return { width: box.width, height: box.height, border: Math.min(...['Top', 'Right', 'Bottom', 'Left']
      .map((edge) => parseFloat(css[`border${edge}Width`]))), radius: parseFloat(css.borderTopLeftRadius),
    icon: !!button.querySelector('app-icon svg'), name: button.getAttribute('aria-label') || button.textContent.trim() };
  });
  assert(value.width >= (touch ? 44 : 40) && value.height >= (touch ? 44 : 40) && value.border >= 1
    && value.radius <= 12 && value.icon && value.name, `Botón de aviso incompleto: ${JSON.stringify(value)}`);
  await focusedVisible(selector);
}

async function contrastButtons() {
  const results = await page.$eval('.feedback-outlet .card-actions button', (button) => {
    const root = document.documentElement, original = root.getAttribute('data-theme'), calm = root.classList.contains('calm-mode');
    const freeze = document.createElement('style');
    freeze.textContent = '*,*::before,*::after{transition-duration:0s!important;animation-duration:0s!important}';
    document.head.append(freeze);
    const color = (raw) => {
      const values = (raw.match(/[\d.]+/g) || []).map(Number);
      return raw.startsWith('color(srgb') ? values.slice(0, 3).map((n) => n * 255) : values.slice(0, 3);
    };
    const light = (rgb) => {
      const c = rgb.map((value) => { value /= 255; return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a, b) => { const [high, low] = [light(a), light(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };
    const measured = [];
    for (const [theme, quiet] of [['light', false], ['dark', false], ['light', true], ['dark', true]]) {
      root.setAttribute('data-theme', theme); root.classList.toggle('calm-mode', quiet);
      const style = getComputedStyle(button), parent = getComputedStyle(button.closest('.card'));
      const background = color(style.backgroundColor), border = color(style.borderTopColor);
      measured.push({ theme: `${quiet ? 'calm-' : ''}${theme}`, text: ratio(color(style.color), background),
        border: Math.min(ratio(border, background), ratio(border, color(parent.backgroundColor))) });
    }
    if (original === null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', original);
    root.classList.toggle('calm-mode', calm); freeze.remove(); return measured;
  });
  for (const { theme, text, border } of results) {
    assert(text >= 4.5 && border >= 3, `Contraste del aviso ${theme}: texto ${text.toFixed(2)}, borde ${border.toFixed(2)}`);
  }
}

async function checkDock() {
  const exists = await page.$eval('.mobile-dock', (dock) => getComputedStyle(dock).display !== 'none');
  if (!exists) return;
  await page.$eval('.mobile-dock a', (link) => link.focus()); await wait(260);
  const values = await page.$eval('.mobile-dock', (dock) => {
    const bounds = dock.getBoundingClientRect(), rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return [...dock.querySelectorAll('a')].map((link) => {
      const box = link.getBoundingClientRect(), label = link.querySelector(':scope > span:not(.dock-icon):not(.visually-hidden)');
      const icon = link.querySelector(':scope > .dock-icon, :scope > app-icon')?.getBoundingClientRect();
      const labelBox = label?.getBoundingClientRect(), range = document.createRange();
      if (label) range.selectNodeContents(label);
      const lines = label ? [...range.getClientRects()] : [];
      const inside = (rect) => rect.left >= box.left - 1 && rect.right <= box.right + 1
        && rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const style = getComputedStyle(link);
      return { text: link.textContent.trim(), width: box.width, height: box.height,
        font: parseFloat(style.fontSize), rootSize, icon: !!link.querySelector('app-icon svg'),
        wrap: style.overflowWrap, lines: lines.length,
        inside: !!icon && !!labelBox && lines.length > 0 && inside(icon) && inside(labelBox)
          && lines.every(inside) && label.scrollWidth <= label.clientWidth + 1 && icon.bottom <= lines[0].top + 1,
        reachable: !!hit && (hit === link || link.contains(hit)) };
    });
  });
  // Con letra al 200 % tres columnas conservan las palabras completas y el
  // rótulo baja de 0.75 rem para no ocupar media pantalla. Sigue siendo al
  // menos un 55 % de la raíz (17,6 px con 32 px) y nunca parte por cualquier
  // letra: el ajuste de palabras debe ser break-word, no anywhere.
  assert(values.length === 5 && values.every((item) => item.width >= 44 && item.height >= 44 && item.icon && item.inside
    && item.reachable && item.font >= Math.max(16, item.rootSize * 0.55) - 0.1
    && (item.rootSize < 24 || item.wrap !== 'anywhere') && item.lines <= 2),
  `Accesos del dock recortados, ilegibles o superpuestos: ${JSON.stringify(values)}`);
}

try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  sessionUser = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')).user);
  assert.equal(sessionUser.role, 'ADMIN', 'La prueba necesita una sesión de administrador');
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url()), method = request.method();
    if (method === 'GET' && url.pathname === '/api/auth/me') { void respond(request, 200, { ...sessionUser, lang: language }); return; }
    if (url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      if (!['/api/presence/ping', '/api/notifications/stream-ticket'].includes(url.pathname)) unexpected.push(`${method} ${url.pathname}`);
      void respond(request, 503, {}); return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) for (const lang of ['es', 'en']) {
    language = lang;
    const height = forcedHeight ?? (width < 500 ? 844 : 900);
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.evaluate((value) => {
      const session = JSON.parse(sessionStorage.getItem('serenity.session'));
      session.user.lang = value; sessionStorage.setItem('serenity.session', JSON.stringify(session));
      localStorage.setItem('serenity.lang', value);
    }, lang);
    await page.goto(`${base}/moderacion?pestana=sanciones`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction((value) => document.documentElement.lang === value, {}, lang);
    const trigger = '.console-main .toolbar .btn-primary';
    await page.waitForSelector(trigger); await checkDock();
    await page.$eval(trigger, (button) => button.focus());
    await page.evaluate((value) => {
      const feedback = window.ng.getComponent(document.querySelector('app-feedback-outlet')).feedback;
      feedback.clear(); window.__noticeAction = 0;
      const message = value === 'es' ? 'Un aviso importante que debe poder leerse completo, también con texto grande. '
        : 'An important notice that must remain readable, including when text is enlarged. ';
      feedback.critical(message.repeat(2), { actions: [{ label: value === 'es' ? 'Iniciar sesión' : 'Sign in',
        run: () => { window.__noticeAction += 1; } }] });
      feedback.warning(message, { duration: 0, actions: [{ label: value === 'es' ? 'Abrir el detalle' : 'Open details',
        run: () => { window.__noticeAction += 1; } }] });
      feedback.error(value === 'es' ? 'No se pudo completar la acción.' : 'The action could not be completed.', { duration: 0 });
      feedback.info(value === 'es' ? 'Hay información adicional.' : 'More information is available.', { duration: 0 });
    }, lang);
    await page.waitForFunction(() => document.querySelectorAll('.feedback-outlet .card').length === 4);
    await wait(300); await focusedVisible(trigger); await contrastButtons();
    assert.equal(await page.$eval('.feedback-outlet', (element) => element.getAttribute('aria-label')),
      lang === 'es' ? 'Avisos del sistema' : 'System notices');

    // At the document's top there is nowhere to scroll upward: the tray must
    // move or shorten rather than covering the breadcrumb or disappearing.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.$eval('app-breadcrumbs a.home', (link) => link.focus());
    await focusedVisible('app-breadcrumbs a.home');
    const tray = await page.$eval('.feedback-outlet', (element) => ({ height: element.getBoundingClientRect().height,
      cards: element.querySelectorAll('.card').length, visibility: getComputedStyle(element).visibility }));
    assert(tray.height >= 44 && tray.cards === 4 && tray.visibility === 'visible', `Bandeja inaccesible: ${JSON.stringify(tray)}`);
    await page.$eval(trigger, (button) => button.focus()); await focusedVisible(trigger);

    // The region itself is keyboard-scrollable; actions and close controls remain fully visible.
    await page.$eval('.feedback-outlet', (element) => element.focus());
    await page.waitForFunction(() => document.querySelector('.feedback-outlet').classList.contains('is-paused'));
    await wait(120); // let focus-within expand the tray and its position settle
    const dimensions = await page.$eval('.feedback-outlet', (element) => ({ client: element.clientHeight, total: element.scrollHeight }));
    if (dimensions.total > dimensions.client + 1) {
      await page.keyboard.press('End'); await wait(250);
      assert((await page.$eval('.feedback-outlet', (element) => element.scrollTop)) > 0, 'La bandeja no se desplaza con teclado');
      await page.keyboard.press('Home'); await wait(250);
    }
    const firstAction = '.feedback-outlet .card:nth-child(1) .card-actions button';
    const firstClose = '.feedback-outlet .card:nth-child(1) .card-close';
    await page.keyboard.press('Tab'); await checkButton(firstAction, width < 768);
    await page.keyboard.press('Tab'); await checkButton(firstClose, width < 768);
    await page.keyboard.press('Tab'); await checkButton('.feedback-outlet .card:nth-child(2) .card-actions button', width < 768);
    await page.keyboard.down('Shift'); await page.keyboard.press('Tab'); await page.keyboard.up('Shift');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.feedback-outlet .card').length === 3
      && document.activeElement === document.querySelector('.feedback-outlet .card:first-child .card-actions button'));
    await checkButton('.feedback-outlet .card:first-child .card-actions button', width < 768);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__noticeAction === 1 && document.querySelectorAll('.feedback-outlet .card').length === 2
      && document.activeElement === document.querySelector('.feedback-outlet .card:first-child .card-close'));
    for (let count = 2; count > 0; count--) {
      await checkButton('.feedback-outlet .card:first-child .card-close', width < 768);
      await page.keyboard.press('Enter');
      await page.waitForFunction((remaining) => document.querySelectorAll('.feedback-outlet .card').length === remaining, {}, count - 1);
      if (count > 1) await page.waitForFunction(() => document.activeElement === document.querySelector('.feedback-outlet .card:first-child .card-close'));
    }
    await page.waitForFunction((selector) => document.activeElement === document.querySelector(selector), {}, trigger);
    await focusedVisible(trigger);

    // A timed notice does not disappear under the reader; its progress and timer resume on leaving.
    await page.evaluate(() => window.ng.getComponent(document.querySelector('app-feedback-outlet')).feedback.success('Temporal', { duration: 700 }));
    await page.waitForSelector('.feedback-outlet .card--success');
    await page.$eval('.feedback-outlet', (element) => element.focus());
    await wait(900);
    assert(await page.$('.feedback-outlet .card--success'), 'El aviso desapareció mientras estaba enfocado');
    assert.equal(await page.$eval('.card-progress', (element) => getComputedStyle(element).animationPlayState), 'paused');
    await page.$eval(trigger, (button) => button.focus());
    await page.waitForSelector('.feedback-outlet .card--success', { hidden: true });

    // A new notice cannot steal focus or scroll the page behind a real modal.
    await page.evaluate(() => window.ng.getComponent(document.querySelector('app-feedback-outlet')).feedback.info('Aviso persistente', { duration: 0 }));
    await page.waitForSelector('.feedback-outlet .card--info');
    await page.$eval(trigger, (button) => button.focus()); await focusedVisible(trigger);
    await page.keyboard.press('Enter'); await page.waitForSelector('.ban-dialog');
    await page.waitForFunction(() => document.activeElement?.id === 'ban-target');
    const scroll = await page.evaluate(() => scrollY);
    await page.evaluate(() => window.ng.getComponent(document.querySelector('app-feedback-outlet')).feedback.warning('Aviso durante el diálogo', { duration: 0 }));
    await page.waitForSelector('.feedback-outlet .card--warning'); await wait(200);
    assert.equal(await page.evaluate(() => scrollY), scroll, 'El aviso desplazó el fondo del diálogo');
    await focusedVisible('#ban-target', { modal: true });
    await page.keyboard.press('Tab');
    assert(await page.evaluate(() => !!document.activeElement?.closest('.ban-dialog')), 'Tab salió del diálogo');
    await focusedVisible('#ban-reason', { modal: true });
    await page.$eval('.ban-dialog .check-line input', (input) => input.focus());
    await page.keyboard.press('Space'); await page.waitForSelector('.ban-dialog .duration-row input');
    for (let index = 1; index <= 4; index++) {
      const field = `.ban-dialog .duration-row label:nth-child(${index}) input`;
      await page.$eval(field, (input) => input.focus()); await focusedVisible(field, { modal: true });
    }
    for (const selector of ['.ban-dialog .ban-actions button:first-child', '.ban-dialog .ban-actions button:last-child']) {
      await page.$eval(selector, (button) => button.focus()); await focusedVisible(selector, { modal: true });
      assert(await page.$eval(selector, (button) => !!button.querySelector('app-icon svg')
        && parseFloat(getComputedStyle(button).borderTopWidth) >= 1), 'Acción del diálogo sin contorno o icono');
    }
    const sheet = await page.$eval('.ban-dialog', (dialog) => ({ client: dialog.clientWidth, scroll: dialog.scrollWidth }));
    assert(sheet.scroll <= sheet.client + 1, `El diálogo desborda horizontalmente: ${JSON.stringify(sheet)}`);
    await page.keyboard.press('Escape'); await page.waitForSelector('.ban-dialog', { hidden: true });
    await page.waitForFunction((selector) => document.activeElement === document.querySelector(selector), {}, trigger);
    await focusedVisible(trigger);
    const overflow = await page.evaluate(() => ({ width: innerWidth, page: document.documentElement.scrollWidth }));
    assert(overflow.page <= overflow.width + 1, `Desborde horizontal: ${JSON.stringify(overflow)}`);
    console.log(`${width}×${height} / ${font}px / ${lang}: avisos, lectura, temporización, foco, diálogo y contraste OK`);
  }
  assert.deepEqual(unexpected, [], 'Las escrituras deben quedar bloqueadas');
  assert.deepEqual(errors, [], 'Sin errores JavaScript');
} finally {
  await browser.close();
}
