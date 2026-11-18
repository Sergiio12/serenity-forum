// Ejercicio de navegador sin escrituras reales: simula respuestas desordenadas,
// fallos y confirmaciones desfasadas en denuncias y señales. La sesión y el
// resto de lecturas sí pasan por la API; las mutaciones simuladas se interceptan.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const user = process.env.SERENITY_USER ?? 'EquipoSerenidad';
const password = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';
const widths = (process.env.SERENITY_MODERATION_WIDTHS ?? '1366,390').split(',').map(Number);
if (widths.some((width) => !Number.isInteger(width) || width < 240)) {
  throw new Error('SERENITY_MODERATION_WIDTHS debe contener anchos válidos separados por comas');
}
const browser = await launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));

const report = (id, status) => ({
  id, postId: null, threadId: 4, threadTitle: `Caso ${status}`, reporterUsername: 'lector',
  reason: `motivo ${status}`, category: 'RULE_BREAK', status, resolutionNote: null,
  handledByUsername: null, createdAt: '2026-09-01T12:00:00Z', handledAt: null,
  contextType: 'HILO', contextLabel: 'Caso', contextOwner: null, content: null,
});
const pageOf = (item) => ({ items: [item], page: 0, size: 15, totalElements: 1, totalPages: 1 });
const member = { username: 'persona_demo', role: 'MEMBER', title: '', trophyPoints: 0, postCount: 1,
  likesReceived: 0, staff: false, online: false, createdAt: '2026-09-01T12:00:00Z', avatarUrl: null };
const quarantine = { postId: 41, postKey: 'p41', threadId: 4, threadKey: 't4', threadTitle: 'Caso de prueba',
  author: member, content: 'Mensaje en revisión', createdAt: '2026-09-01T12:00:00Z', sensitiveContent: false };
const appeal = { id: 42, username: 'persona_demo', banId: 7, message: 'Solicito una revisión', status: 'PENDING',
  assignedToUsername: null, resolutionNote: null, createdAt: '2026-09-01T12:00:00Z', resolvedAt: null,
  banReason: 'Motivo', banCreatedAt: '2026-08-01T12:00:00Z', banExpiresAt: null };
const sanction = { id: 7, username: 'persona_demo', issuedByUsername: 'EquipoSerenidad', reason: 'Motivo',
  createdAt: '2026-08-01T12:00:00Z', expiresAt: null, remainingSeconds: -1,
  liftedAt: null, liftedByUsername: null, liftNote: null };
const isolation = { id: 8, username: 'persona_demo', targetUsername: 'victima_demo', reason: 'Motivo',
  issuedByUsername: 'EquipoSerenidad', createdAt: '2026-08-01T12:00:00Z' };
const safetySignal = (key) => ({
  key, member: { username: 'persona_demo', role: 'MEMBER', title: '', trophyPoints: 0, postCount: 1,
    likesReceived: 0, staff: false, online: false, createdAt: '2026-09-01T12:00:00Z', avatarUrl: null },
  source: 'LEXICON', severity: 'HIGH', contentType: 'POST', threadId: 4, threadKey: null,
  threadTitle: 'Caso de prueba', postId: 9, postKey: null, profilePostId: null, profileCommentId: null,
  profileOwnerUsername: null, excerpt: 'Extracto simulado', contentDeleted: false, matchedTerms: [],
  reporterUsername: null, reporterNote: null, assessmentNote: null, status: 'OPEN', outcome: null,
  reviewNote: null, reviewedByUsername: null, reviewedAt: null, createdAt: '2026-09-01T12:00:00Z',
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Check the transient status text too, in all four themes, against its actual
// composited background. Freeze transitions while switching to avoid measuring
// an intermediate frame; the injected style is removed afterwards.
async function statusContrast(selector) {
  const results = await page.$eval(selector, (element) => {
    const html = document.documentElement;
    const originalTheme = html.getAttribute('data-theme');
    const originalCalm = html.classList.contains('calm-mode');
    const style = document.createElement('style');
    style.textContent = '*,*::before,*::after{transition-duration:0s!important;animation-duration:0s!important}';
    document.head.append(style);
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
    for (const [theme, calm] of [['light', false], ['dark', false], ['light', true], ['dark', true]]) {
      html.setAttribute('data-theme', theme);
      html.classList.toggle('calm-mode', calm);
      const layers = [];
      for (let node = element; node; node = node.parentElement) {
        const color = parse(getComputedStyle(node).backgroundColor);
        if (color[3] > 0) layers.unshift(color);
        if (color[3] === 1) break;
      }
      const bg = layers.reduce((base, layer) => blend(layer, base), [255, 255, 255, 1]);
      const fg = blend(parse(getComputedStyle(element).color), bg);
      const [high, low] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
      results.push({ theme: `${calm ? 'calm-' : ''}${theme}`, ratio: (high + 0.05) / (low + 0.05) });
    }
    if (originalTheme === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', originalTheme);
    html.classList.toggle('calm-mode', originalCalm);
    style.remove();
    return results;
  });
  for (const result of results) assert(result.ratio >= 4.5, `${selector} ${result.theme}: ${result.ratio.toFixed(2)}:1`);
}

const pressText = (selector, text) => page.evaluate(({ selector: scope, text: label }) => {
  const button = [...document.querySelectorAll(scope)].find((item) => item.textContent.trim() === label);
  if (!button) throw new Error(`No existe ${label} en ${scope}`);
  button.focus();
  button.click();
}, { selector, text });

try {
  await spanish(page);
  await signIn(page, base, api, user, password);
  await page.evaluateOnNewDocument(() => {
    const original = Storage.prototype.setItem;
    window.__moderationStorageWrites = [];
    Storage.prototype.setItem = function (key, value) {
      window.__moderationStorageWrites.push([key, String(value)]);
      return original.call(this, key, value);
    };
  });
  await page.setRequestInterception(true);
  let posts = 0;
  let safetyPosts = 0;
  let bulkPosts = 0;
  let quarantinePosts = 0;
  let appealPosts = 0;
  let sanctionPosts = 0;
  let sanctionCreatePosts = 0;
  let isolationPosts = 0;
  let quarantineItems = [quarantine];
  let currentAppeal = appeal;
  let approveSucceeds = false;
  let assignSucceeds = false;
  let createSanctionSucceeds = false;
  let failSafetyPage = true;
  const safetyPages = [];
  const unexpectedWrites = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.pathname === '/api/conversations/unread-count') {
      void request.respond({ status: 200, contentType: 'application/json', body: '{"count":1}' }).catch(() => {});
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/reports') {
      const status = url.searchParams.get('status') ?? 'OPEN';
      const id = status === 'RESOLVED' ? 81 : status === 'DISMISSED' ? 82 : 77;
      const delay = status === 'RESOLVED' ? 1400 : status === 'DISMISSED' ? 100 : 0;
      setTimeout(() => void request.respond({ status: 200, contentType: 'application/json',
        body: JSON.stringify(pageOf(report(id, status === 'ALL' ? 'OPEN' : status))) }).catch(() => {}), delay);
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/quarantine') {
      void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(quarantineItems) }).catch(() => {});
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/appeals') {
      void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(pageOf(currentAppeal)) }).catch(() => {});
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/bans') {
      void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(pageOf(sanction)) }).catch(() => {});
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/isolations') {
      void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify([isolation]) }).catch(() => {});
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/safety') {
      const number = Number(url.searchParams.get('page') ?? 0);
      safetyPages.push(number);
      if (number === 2 && failSafetyPage) {
        failSafetyPage = false;
        void request.respond({ status: 503, contentType: 'application/problem+json', body: '{}' }).catch(() => {});
      } else {
        void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({
          items: [safetySignal('fixture-1'), safetySignal('fixture-2')], page: number, size: 20,
          totalElements: 41, totalPages: 3,
        }) }).catch(() => {});
      }
      return;
    }
    if (request.method() === 'GET' && url.pathname === '/api/moderation/safety/overview') {
      void request.respond({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ open: 2, openHigh: 1, reviewed: 0 }) }).catch(() => {});
      return;
    }
    if (request.method() === 'POST' && url.pathname === '/api/reports/77/resolve') {
      posts += 1;
      setTimeout(() => void request.respond({ status: 503, contentType: 'application/problem+json',
        body: JSON.stringify({ detail: 'Fallo simulado' }) }).catch(() => {}), 1200);
      return;
    }
    if (request.method() === 'POST' && url.pathname === '/api/moderation/quarantine/41/approve') {
      quarantinePosts += 1;
      if (approveSucceeds) {
        quarantineItems = [];
        setTimeout(() => void request.respond({ status: 204 }).catch(() => {}), 300);
      } else {
        setTimeout(() => void request.respond({ status: 503, contentType: 'application/problem+json',
          body: JSON.stringify({ detail: 'Fallo simulado en cuarentena' }) }).catch(() => {}), 800);
      }
      return;
    }
    if (request.method() === 'POST' && url.pathname === '/api/moderation/appeals/42/assign') {
      appealPosts += 1;
      if (assignSucceeds) {
        currentAppeal = { ...appeal, assignedToUsername: 'EquipoSerenidad' };
        setTimeout(() => void request.respond({ status: 200, contentType: 'application/json',
          body: JSON.stringify(currentAppeal) }).catch(() => {}), 300);
      } else {
        setTimeout(() => void request.respond({ status: 503, contentType: 'application/problem+json',
          body: JSON.stringify({ detail: 'Fallo simulado al asignar' }) }).catch(() => {}), 800);
      }
      return;
    }
    if (request.method() === 'POST' && url.pathname === '/api/moderation/users/persona_demo/ban') {
      sanctionCreatePosts += 1;
      const response = createSanctionSucceeds
        ? { status: 200, contentType: 'application/json', body: JSON.stringify(sanction) }
        : { status: 503, contentType: 'application/problem+json', body: JSON.stringify({ detail: 'Fallo simulado al sancionar' }) };
      setTimeout(() => void request.respond(response).catch(() => {}), 1800);
      return;
    }
    if (request.method() === 'POST' && url.pathname === '/api/moderation/bans/7/lift') {
      sanctionPosts += 1;
      setTimeout(() => void request.respond({ status: 503, contentType: 'application/problem+json',
        body: JSON.stringify({ detail: 'Fallo simulado al levantar' }) }).catch(() => {}), 800);
      return;
    }
    if (request.method() === 'POST' && url.pathname === '/api/moderation/users/persona_demo/isolate') {
      isolationPosts += 1;
      setTimeout(() => void request.respond({ status: 503, contentType: 'application/problem+json',
        body: JSON.stringify({ detail: 'Fallo simulado al aislar' }) }).catch(() => {}), 800);
      return;
    }
    if (request.method() === 'POST' && url.pathname === '/api/moderation/safety/fixture-1/review') {
      safetyPosts += 1;
      setTimeout(() => void request.respond({ status: 503, contentType: 'application/problem+json',
        body: JSON.stringify({ detail: 'Fallo simulado en señales' }) }).catch(() => {}), 800);
      return;
    }
    if (request.method() === 'POST' && url.pathname === '/api/reports/bulk') {
      bulkPosts += 1;
      void request.respond({ status: 503, contentType: 'application/problem+json', body: '{}' }).catch(() => {});
      return;
    }
    // Nunca permitir que una futura regresión envíe datos de los fixtures a la API.
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())
        && (url.pathname.startsWith('/api/reports') || url.pathname.startsWith('/api/moderation/')
          || url.pathname.startsWith('/api/posts/'))) {
      unexpectedWrites.push(`${request.method()} ${url.pathname}`);
      void request.abort().catch(() => {});
      return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) {
    quarantineItems = [quarantine];
    currentAppeal = appeal;
    approveSucceeds = false;
    assignSucceeds = false;
    createSanctionSucceeds = false;
    const initialPosts = posts;
    const initialSafetyPosts = safetyPosts;
    const initialQuarantinePosts = quarantinePosts;
    const initialAppealPosts = appealPosts;
    const initialSanctionPosts = sanctionPosts;
    const initialSanctionCreatePosts = sanctionCreatePosts;
    const initialIsolationPosts = isolationPosts;
    await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
    await page.goto(base + '/moderacion?pestana=denuncias', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#report-77');
    const link = width < 720 ? '.mobile-dock a[href="/mensajes"]' : '.main-nav a[href="/mensajes"]';
    await page.waitForSelector(`${link} .visually-hidden`);
    const hidden = await page.$eval(`${link} .visually-hidden`, (el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return { width: rect.width, height: rect.height, position: style.position, clip: style.clipPath,
        text: el.textContent.trim(), visibility: style.visibility };
    });
    assert.deepEqual(hidden, { width: 1, height: 1, position: 'absolute', clip: 'inset(50%)',
      text: '1 mensaje sin leer', visibility: 'visible' });
    const cdp = await page.createCDPSession();
    const tree = await cdp.send('Accessibility.getFullAXTree');
    assert(tree.nodes.some((node) => !node.ignored && node.role?.value === 'link'
      && /Mensajes.*1 mensaje sin leer/.test(node.name?.value ?? '')), 'El enlace debe anunciar el mensaje sin leer');
    await cdp.detach();

    await pressText('.filter-row button', 'Resueltas');
    await pressText('.filter-row button', 'Descartadas');
    await page.waitForSelector('#report-82');
    await wait(1600);
    assert.equal(await page.$eval('.filter-row button[aria-pressed="true"]', (button) => button.textContent.trim()), 'Descartadas');
    assert.equal(await page.$('#report-81'), null, 'Una respuesta anterior no debe reemplazar el filtro actual');
    assert(await page.$('#report-82'));

    await pressText('.filter-row button', 'Abiertas');
    await page.waitForSelector('#report-77');
    const note = '#report-77 .resolution input';
    const resolve = '#report-77 .resolution .btn-primary';
    await page.type(note, 'nota que debe conservarse');
    await pressText('#report-77 .resolution button', 'Resolver');
    await page.waitForSelector('.confirm-dialog');
    await pressText('.confirm-dialog button', 'Resolver');
    await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-busy') === 'true', {}, resolve);
    assert(await page.$('#report-77'), 'La fila no debe desaparecer antes de confirmar el servidor');
    assert.equal(await page.$eval(note, (input) => input.readOnly), true);
    assert.equal(await page.evaluate(() => document.body.innerText.includes('Denuncia resuelta.')), false);
    await page.$eval(resolve, (button) => button.click()); // el botón ocupado debe ignorarlo
    await page.waitForFunction(() => document.body.innerText.includes('Fallo simulado'));
    assert(await page.$('#report-77'));
    assert.equal(await page.$eval(note, (input) => input.value), 'nota que debe conservarse');
    assert.equal(await page.$eval(note, (input) => input.readOnly), false);
    assert.equal(await page.$eval(resolve, (button) => button.getAttribute('aria-busy')), null);
    assert.equal(await page.$eval(resolve, (button) => document.activeElement === button), true, 'El foco debe volver al botón');
    assert.equal(posts, initialPosts + 1, 'Un solo POST simulado por confirmación');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);

    // El diálogo está abierto, pero la navegación o una actualización externa
    // puede cambiar la cola: no se confirma un lote sobre una selección vieja.
    await page.$eval('#report-77 .pick', (input) => input.click());
    await pressText('.bulk-bar button', 'Resolver');
    await page.waitForSelector('.confirm-dialog');
    await pressText('.filter-row button', 'Todas');
    await pressText('.confirm-dialog button', 'Resolver');
    await page.waitForFunction(() => document.body.innerText.includes('La cola cambió mientras confirmabas.'));
    assert.equal(bulkPosts, 0, 'Una confirmación desfasada no debe enviar el lote');

    await page.goto(base + '/moderacion?pestana=cuarentena', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#quarantine-41');
    const approve = '#quarantine-41 .row-actions button:first-child';
    await pressText('#quarantine-41 .row-actions button', 'Aprobar y publicar');
    await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-busy') === 'true', {}, approve);
    assert.equal(await page.$eval('#quarantine-41 .row-actions button:last-child', (button) => button.disabled), true);
    await page.$eval(approve, (button) => button.click());
    assert(await page.$('#quarantine-41'), 'Cuarentena permanece hasta recibir respuesta');
    await page.waitForFunction(() => document.body.innerText.includes('Fallo simulado en cuarentena'));
    assert.equal(await page.$eval(approve, (button) => document.activeElement === button), true);
    assert.equal(await page.$eval(approve, (button) => button.getAttribute('aria-busy')), null);
    assert.equal(quarantinePosts, initialQuarantinePosts + 1, 'Una sola aprobación simulada');
    await pressText('#quarantine-41 .row-actions button', 'Rechazar');
    await page.waitForSelector('.confirm-dialog');
    await pressText('.quarantine-panel .section-head button', 'Refrescar');
    await wait(200);
    await pressText('.confirm-dialog button', 'Rechazar mensaje');
    await wait(150);
    assert.deepEqual(unexpectedWrites, [], 'No rechazar tras refrescar la cola confirmada');
    approveSucceeds = true;
    await pressText('#quarantine-41 .row-actions button', 'Aprobar y publicar');
    await page.waitForSelector('.quarantine-panel .empty-state');
    await page.waitForFunction(() => document.activeElement?.matches('.console-side [aria-current="page"]'));
    assert.equal(quarantinePosts, initialQuarantinePosts + 2, 'El reintento válido se envía una sola vez');

    await page.goto(base + '/moderacion?pestana=apelaciones', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#appeal-42');
    const appealFields = '#appeal-42 .resolution input';
    await page.type('#appeal-42 input[aria-label="Reasignar la apelación a otro moderador"]', 'Equipo');
    await page.type('#appeal-42 input[aria-label^="Nota de resolución"]', 'Nota privada de apelación');
    await pressText('#appeal-42 .resolution button', 'Asignármela');
    const assigned = '#appeal-42 .resolution button:first-of-type';
    await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-busy') === 'true', {}, assigned);
    assert.equal(await page.$$eval(appealFields, (inputs) => inputs.every((input) => input.readOnly)), true);
    assert.equal(await page.$$eval('#appeal-42 .resolution button', (buttons) => buttons
      .filter((button) => button.getAttribute('aria-busy') !== 'true').every((button) => button.disabled)), true);
    await page.$eval(assigned, (button) => button.click());
    await page.waitForFunction(() => document.body.innerText.includes('Fallo simulado al asignar'));
    assert.equal(await page.$eval(assigned, (button) => document.activeElement === button), true);
    assert.equal(await page.$eval('#appeal-42 input[aria-label^="Nota de resolución"]', (input) => input.value), 'Nota privada de apelación');
    assert.equal(appealPosts, initialAppealPosts + 1, 'Una sola asignación simulada');
    assignSucceeds = true;
    await pressText('#appeal-42 .resolution button', 'Asignármela');
    await page.waitForFunction(() => document.querySelector('#appeal-42')?.innerText.includes('EquipoSerenidad'));
    await page.waitForFunction(() => document.activeElement?.id === 'appeal-42');
    assert.equal(appealPosts, initialAppealPosts + 2);
    assert.equal(await page.$eval('#appeal-42 input[aria-label^="Nota de resolución"]', (input) => input.value), 'Nota privada de apelación');
    await pressText('#appeal-42 .resolution button', 'Aceptar');
    await page.waitForSelector('.confirm-dialog');
    await pressText('.filter-row button', 'Todas');
    await pressText('.confirm-dialog button', 'Aceptar');
    await wait(150);
    assert.deepEqual(unexpectedWrites, [], 'No resolver una apelación con filtro desfasado');
    assert.equal(await page.evaluate(() => window.__moderationStorageWrites
      .some(([, value]) => value.includes('Nota privada de apelación'))), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);

    await page.goto(base + '/moderacion?pestana=sanciones', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#ban-7');
    await pressText('#ban-7 .card-actions button', 'Levantar');
    await page.waitForSelector('.confirm-dialog');
    await pressText('.confirm-dialog button', 'Levantar');
    const lift = '#ban-7 .card-actions button:last-child';
    await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-busy') === 'true', {}, lift);
    await page.$eval(lift, (button) => button.click());
    await page.waitForFunction(() => document.body.innerText.includes('Fallo simulado al levantar'));
    assert.equal(await page.$eval(lift, (button) => document.activeElement === button), true);
    assert.equal(sanctionPosts, initialSanctionPosts + 1, 'Una sola solicitud de levantamiento');

    await pressText('.toolbar button', 'Nueva sanción');
    await page.waitForSelector('.ban-dialog');
    await page.type('#ban-target', 'persona_demo');
    await page.type('#ban-reason', 'Motivo privado de prueba');
    await page.$eval('.ban-dialog input[type="checkbox"]', (input) => input.click());
    await pressText('.duration-presets button', '24 h');
    await page.$eval('.ban-dialog .btn-danger', (button) => { button.focus(); button.click(); button.click(); });
    await page.waitForFunction(() => document.querySelector('.ban-dialog .btn-danger')?.getAttribute('aria-busy') === 'true');
    assert.equal(await page.$eval('#ban-target', (input) => input.readOnly), true);
    assert.equal(await page.$eval('#ban-reason', (input) => input.readOnly), true);
    assert.equal(await page.$eval('.ban-dialog input[type="checkbox"]', (input) => input.disabled), true);
    assert.equal(await page.$eval('.ban-dialog [role="status"]', (el) => el.innerText.includes('no cancela la solicitud')), true);
    await statusContrast('.ban-dialog [role="status"]');
    for (let tab = 0; tab < 8; tab++) {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => !!document.activeElement?.closest('.ban-dialog')), true,
        'El teclado permanece en el diálogo mientras se aplica la sanción');
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('.ban-dialog', { hidden: true });
    await page.waitForSelector('.sanction-pending[role="status"]');
    assert.equal(await page.$eval('.sanction-pending', (el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.right <= innerWidth + 1
        && el.innerText.includes('no cancela la solicitud');
    }), true, 'El aviso permanece visible y no desborda');
    await statusContrast('.sanction-pending');
    const newSanction = '.toolbar .btn-primary';
    assert.equal(await page.$eval(newSanction, (button) => button.getAttribute('aria-busy')), 'true');
    assert.equal(await page.$eval(newSanction, (button) => button.disabled), false);
    assert.equal(await page.$eval(newSanction, (button) => document.activeElement === button), true,
      'Al cerrar, el foco vuelve al botón que abrió el diálogo');
    await page.waitForFunction(() => document.body.innerText.includes('Fallo simulado al sancionar'));
    assert.equal(sanctionCreatePosts, initialSanctionCreatePosts + 1, 'Una única solicitud, incluso con dos clics');
    assert.equal(await page.$('.sanction-pending'), null);
    await pressText('.toolbar button', 'Nueva sanción');
    await page.waitForSelector('.ban-dialog');
    assert.equal(await page.$eval('#ban-target', (input) => input.value), 'persona_demo');
    assert.equal(await page.$eval('#ban-reason', (input) => input.value), 'Motivo privado de prueba');
    assert.equal(await page.$eval('.ban-dialog [role="status"]', (el) => el.innerText.includes('Revísalos antes de volver a enviar')), true);
    await statusContrast('.ban-dialog [role="status"]');
    assert.equal(await page.$eval('.ban-dialog input[type="checkbox"]', (input) => input.checked), false);
    assert.equal(await page.$eval('.ban-dialog input[aria-label="Días"]', (input) => Number(input.value)), 1);
    createSanctionSucceeds = true;
    await pressText('.ban-dialog button', 'Aplicar sanción');
    await page.waitForFunction(() => document.querySelector('.ban-dialog .btn-danger')?.getAttribute('aria-busy') === 'true');
    await pressText('.ban-dialog button', 'Cerrar');
    await page.waitForFunction(() => document.body.innerText.includes('Sanción aplicada.'));
    assert.equal(sanctionCreatePosts, initialSanctionCreatePosts + 2, 'El reintento también se envía una sola vez');
    assert.equal(await page.$('.sanction-pending'), null);
    assert.equal(await page.evaluate(() => window.__moderationStorageWrites
      .some(([, value]) => value.includes('Motivo privado de prueba'))), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);

    await page.goto(base + '/moderacion?pestana=aislamientos', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#isolation-8');
    await page.type('.isolation-form input[aria-label="Miembro aislado"]', 'persona_demo');
    await page.type('.isolation-form input[aria-label="Perfil objetivo de la restricción"]', 'victima_demo');
    await page.type('.isolation-form input[aria-label^="Motivo de la restricción"]', 'Borrador de aislamiento');
    await pressText('.isolation-form button', 'Aislar');
    const create = '.isolation-form button';
    await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-busy') === 'true', {}, create);
    assert.equal(await page.$$eval('.isolation-form input', (inputs) => inputs.every((input) => input.readOnly)), true);
    assert.equal(await page.$eval('#isolation-8 button', (button) => button.disabled), true);
    await page.$eval(create, (button) => button.click());
    await page.waitForFunction(() => document.body.innerText.includes('Fallo simulado al aislar'));
    assert.equal(await page.$eval(create, (button) => document.activeElement === button), true);
    assert.equal(await page.$eval('.isolation-form input[aria-label^="Motivo de la restricción"]', (input) => input.value), 'Borrador de aislamiento');
    assert.equal(isolationPosts, initialIsolationPosts + 1, 'Una sola creación simulada');
    assert.equal(await page.evaluate(() => window.__moderationStorageWrites
      .some(([, value]) => value.includes('Borrador de aislamiento'))), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);

    failSafetyPage = true;
    safetyPages.length = 0;
    await page.goto(base + '/moderacion?pestana=senales', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#safety-fixture-1');
    await pressText('#safety-fixture-1 .row-action', 'Marcar como revisada');
    await page.type('#safety-fixture-1 textarea', 'Nota privada de prueba');
    await pressText('#safety-fixture-2 .row-action', 'Marcar como revisada');
    await pressText('#safety-fixture-1 .row-action', 'Continuar revisión');
    assert.equal(await page.$eval('#safety-fixture-1 textarea', (input) => input.value), 'Nota privada de prueba');
    const submitReview = '#safety-fixture-1 .review-form button[type="submit"]';
    await pressText(submitReview, 'Registrar revisión');
    await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute('aria-busy') === 'true', {}, submitReview);
    assert.equal(await page.$eval('#safety-fixture-1 textarea', (input) => input.readOnly), true);
    assert.equal(await page.$eval('#safety-fixture-2 .row-action', (button) => button.disabled), true);
    await page.$eval(submitReview, (button) => button.click());
    await page.waitForFunction(() => document.body.innerText.includes('Fallo simulado en señales'));
    assert.equal(await page.$eval('#safety-fixture-1 textarea', (input) => input.value), 'Nota privada de prueba');
    assert.equal(await page.$eval(submitReview, (button) => document.activeElement === button), true);
    assert.equal(safetyPosts, initialSafetyPosts + 1, 'Un solo POST simulado por revisión');

    await page.$eval('app-pagination button[aria-label="Página 3"]', (button) => button.click());
    await page.waitForSelector('.safety-panel [role="alert"] button');
    await pressText('.safety-panel [role="alert"] button', 'Reintentar');
    await page.waitForSelector('app-pagination button[aria-label="Página 3"][aria-current="page"]');
    assert.deepEqual(safetyPages.slice(-2), [2, 2], 'El reintento debe conservar la página solicitada');
    assert.equal(await page.evaluate(() => window.__moderationStorageWrites
      .some(([, value]) => value.includes('Nota privada de prueba'))), false, 'El borrador no debe persistir en Storage');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    console.log(`${width}px: lector, filtros, fallos, éxito, foco y envíos únicos en seis secciones OK`);
  }
  assert.deepEqual(unexpectedWrites, []);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
