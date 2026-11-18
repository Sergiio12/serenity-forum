// Portada y perfil con sus contenidos asíncronos realmente cargados. El tamaño
// del navegador, no una regla sobre html, cambia rem y las media queries en em.
// No sustituye la comprobación manual con zoom, lectores y dispositivos reales.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const viewports = [
  { width: 1366, height: 900, font: 16 },
  { width: 390, height: 844, font: 16 },
  { width: 320, height: 240, font: 24 },
  { width: 320, height: 240, font: 32 },
];
const writes = [], errors = [];
const home = ['.notice-title', '.notice-actions .btn', '.group-header h2', '.group-header .chevron',
  '.board-latest .latest-text', '.board-latest .latest-title', '.board-latest .username-link',
  '.trending-card .card-header', '.trend-meta a', '.tags-widget-card .card-header'];
const profile = ['.cover-id h1', '.cover-actions .btn', '.cover-about', '.cover-about .about-location',
  '.mod-strip-btn', '.staff-notes .card-header', '.side-block', '.side-stats dt', '.side-stats dd',
  '.trophy-title', '.rank-text'];
const longLocation = 'LocalidadExtraordinariamenteLargaSinEspacios'.repeat(2);

/** Comprueba geometría y texto de los elementos visibles, incluso fuera de la ventana vertical. */
async function checkBoxes(page, selectors, context) {
  const result = await page.evaluate((queries) => {
    const narrow = matchMedia('(max-width: 25em)').matches;
    const boxes = queries.flatMap((query) => [...document.querySelectorAll(query)].map((el) => {
      const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
      const visible = rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden';
      // En escritorio la columna compacta permite puntos suspensivos; el título
      // completo está en el atributo title. En móvil tiene que caber sin recorte.
      const compactTitle = query === '.board-latest .latest-title' && !narrow;
      const horizontal = el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2;
      const vertical = style.overflowY !== 'visible' && el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 2;
      return { query, visible, text: el.textContent.trim().slice(0, 80), left: rect.left, right: rect.right,
        width: rect.width, height: rect.height, scroll: el.scrollWidth, client: el.clientWidth,
        overflow: style.overflowX, clipped: !compactTitle && (horizontal || vertical),
        titleCorrect: !compactTitle || el.title === el.textContent.trim() };
    }));
    return { width: innerWidth, document: document.documentElement.scrollWidth, boxes };
  }, selectors);
  assert(result.document <= result.width + 1, `${context}: documento desbordado ${JSON.stringify(result)}`);
  const issues = result.boxes.filter((box) => box.visible && (box.left < -1 || box.right > result.width + 1
    || box.clipped || !box.titleCorrect));
  assert.deepEqual(issues, [], `${context}: contenido recortado o fuera de la pantalla ${JSON.stringify(issues)}`);
  return result.boxes.filter((box) => box.visible).length;
}

/** La página puede caber aunque un valor pise otra columna o salga de su tarjeta. */
async function checkStats(page, context) {
  const issues = await page.evaluate(() => [...document.querySelectorAll('.side-stats > div')].flatMap((row) => {
    const term = row.querySelector('dt'), value = row.querySelector('dd'), card = row.closest('.side-block');
    if (!term || !value || !card) return [];
    const a = term.getBoundingClientRect(), b = value.getBoundingClientRect();
    const r = row.getBoundingClientRect(), parent = card.getBoundingClientRect();
    const overlap = a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const outside = r.left < parent.left - 1 || r.right > parent.right + 1
      || a.left < r.left - 1 || a.right > r.right + 1 || b.left < r.left - 1 || b.right > r.right + 1;
    return overlap || outside ? [{ label: term.textContent.trim(), overlap, outside,
      row: r.toJSON(), term: a.toJSON(), value: b.toJSON(), card: parent.toJSON() }] : [];
  }));
  assert.deepEqual(issues, [], `${context}: estadísticas solapadas o fuera de su tarjeta ${JSON.stringify(issues)}`);
}

/** El texto puede caber letra por letra y ser ilegible: conserva una pista útil. */
async function checkFacts(page, context) {
  const issues = await page.evaluate(() => {
    const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return [...document.querySelectorAll('.facts li')].flatMap((row) => {
      const icon = row.querySelector('app-icon')?.getBoundingClientRect();
      const label = row.querySelector('.fact-label')?.getBoundingClientRect();
      const value = row.querySelector('.fact-value')?.getBoundingClientRect();
      const bounds = row.getBoundingClientRect();
      if (!icon || !label || !value) return [{ reason: 'faltan icono, etiqueta o valor' }];
      const iconWithLabel = icon.top < label.bottom && icon.bottom > label.top;
      const overlap = label.left < value.right - 1 && value.left < label.right - 1
        && label.top < value.bottom - 1 && value.top < label.bottom - 1;
      const squished = value.width < Math.min(8 * rootSize, bounds.width) - 1;
      return !iconWithLabel || overlap || squished ? [{ text: row.textContent.trim().slice(0, 60),
        iconWithLabel, overlap, squished, row: bounds.toJSON(), label: label.toJSON(), value: value.toJSON() }] : [];
    });
  });
  assert.deepEqual(issues, [], `${context}: información solapada o demasiado estrecha ${JSON.stringify(issues)}`);
}

for (const { width, height, font } of viewports) {
  const browser = await launch({ width, height, deviceScaleFactor: 1 }, { defaultFontSize: font });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await spanish(page);
    await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
    const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
    const user = session.user;
    assert.equal(user.role, 'ADMIN', 'La prueba necesita una cuenta de administrador de demostración');
    const response = await fetch(`${api}/api/members/nube_tinta`, { headers: { authorization: `Bearer ${session.token}` } });
    assert(response.ok, `No se pudo cargar el perfil de demostración: ${response.status}`);
    const profileFixture = await response.json();
    let language = 'es', longProfile = false;
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      const url = new URL(request.url()), method = request.method();
      if (method === 'GET' && url.pathname === '/api/auth/me') {
        void request.respond({ status: 200, contentType: 'application/json',
          body: JSON.stringify({ ...user, lang: language }) }).catch(() => {}); return;
      }
      if (method === 'GET' && url.pathname === '/api/members/nube_tinta' && longProfile) {
        void request.respond({ status: 200, contentType: 'application/json',
          body: JSON.stringify({ ...profileFixture, location: longLocation }) }).catch(() => {}); return;
      }
      if (url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        if (!['/api/presence/ping', '/api/notifications/stream-ticket'].includes(url.pathname)) writes.push(`${method} ${url.pathname}`);
        void request.respond({ status: 503, contentType: 'application/json', body: '{}' }).catch(() => {}); return;
      }
      void request.continue().catch(() => {});
    });
    for (const lang of ['es', 'en']) {
      language = lang;
      longProfile = false;
      await page.evaluate((value) => {
        localStorage.setItem('serenity.lang', value);
        const session = JSON.parse(sessionStorage.getItem('serenity.session'));
        session.user.lang = value; sessionStorage.setItem('serenity.session', JSON.stringify(session));
      }, lang);
      const context = `${width}×${height} / ${font}px / ${lang}`;
      await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((value) => document.documentElement.lang === value, {}, lang);
      // No medir el esqueleto: el fallo original aparecía al llegar estas respuestas.
      for (const selector of ['.group-card .board-row', '.board-latest .latest-title', '.trending-card .trend-meta a', '.tags-widget-card']) {
        await page.waitForSelector(selector, { visible: true });
      }
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize)), font, context);
      assert(await checkBoxes(page, home, `${context} portada`) > 15, `${context}: faltan contenidos de portada`);

      // Fuerza una etiqueta sin espacios y un nombre de usuario largo sin tocar la API.
      await page.$eval('.group-header h2', (element) => { element.textContent = 'ComunicacionesExtraordinariasDeBienvenida'; });
      await page.$eval('.board-latest .username-link', (element) => { element.textContent = 'nombre_de_20_letras'; });
      await checkBoxes(page, home, `${context} portada con textos largos`);

      await page.goto(`${base}/miembros/nube_tinta`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((value) => document.documentElement.lang === value, {}, lang);
      for (const selector of ['.cover-id h1', '.staff-notes .card-header', '.wall-post', '.side-stats']) {
        await page.waitForSelector(selector, { visible: true });
      }
      assert(await checkBoxes(page, profile, `${context} perfil`) > 10, `${context}: faltan contenidos del perfil`);
      await checkStats(page, `${context} perfil`);
      await page.$eval('.cover-id h1', (element) => { element.textContent = 'nombre_de_20_letras'; });
      await checkBoxes(page, profile, `${context} perfil con nombre largo`);

      // Una ubicación real puede tener hasta 100 caracteres y se muestra en
      // dos partes del perfil. Inyectamos el dato en el GET, nunca en la API.
      longProfile = true;
      await page.goto(`${base}/miembros/nube_tinta`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((value) => document.querySelector('.cover-about .about-location')?.textContent.includes(value)
        && [...document.querySelectorAll('.side-stats dd')].some((node) => node.textContent.includes(value)), {}, longLocation);
      await checkBoxes(page, profile, `${context} perfil con ubicación larga`);
      await checkStats(page, `${context} perfil con ubicación larga`);
      const infoTab = '.profile-tabs button:nth-child(4)';
      await page.$eval(infoTab, (button) => button.click());
      await page.waitForFunction((value) => [...document.querySelectorAll('.facts .fact-value')]
        .some((node) => node.textContent.includes(value)), {}, longLocation);
      await checkBoxes(page, [...profile, '.facts', '.facts li', '.facts .fact-value', '.figures li',
        '.figures strong', '.figures span'], `${context} información con ubicación larga`);
      await checkFacts(page, `${context} información con ubicación larga`);
      console.log(`${context}: portada y perfil cargados, controles y textos largos sin desbordes OK`);
    }
  } finally {
    await browser.close();
  }
}
assert.deepEqual(writes, [], `No se esperaban escrituras: ${writes.join(', ')}`);
assert.deepEqual(errors, [], `Errores de página: ${errors.join(', ')}`);
