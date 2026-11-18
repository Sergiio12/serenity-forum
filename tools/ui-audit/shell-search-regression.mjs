// Teclado y reflujo de la búsqueda pública. No envía escrituras a la API.
import assert from 'node:assert/strict';
import { launch, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const respond = (request, body) => request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
const suggestions = {
  threads: Array.from({ length: 5 }, (_, index) => ({ id: index + 4,
    title: `Una conversación tranquila ${index + 1}`, categorySlug: 'ansiedad', replyCount: index })),
  members: Array.from({ length: 5 }, (_, index) => ({ username: `miembro_${index}`, role: 'MEMBER', trophyPoints: 0 })),
};
const setLanguage = async (page, lang) => {
  await page.$eval(`.lang-switch button:${lang === 'es' ? 'first' : 'last'}-child`, (button) => button.click());
  await page.waitForFunction((expected) => document.documentElement.lang === expected, {}, lang);
};
const enterTerm = async (page, value) => page.$eval('.header-search input', (input, term) => {
  input.focus(); input.value = term; input.dispatchEvent(new Event('input', { bubbles: true }));
}, value);

async function runDesktop(width, height, font) {
  const browser = await launch({ width, height }, { defaultFontSize: font });
  const page = await browser.newPage();
  const errors = [], writes = [], held = new Set();
  try {
    await spanish(page);
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (request.method() === 'GET' && url.pathname === '/api/search/quick') {
        if (url.searchParams.get('q')?.startsWith('pendiente')) { held.add(request); }
        else { void respond(request, suggestions); }
      } else if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method()) && url.pathname.startsWith('/api/')) {
        writes.push(`${request.method()} ${url.pathname}`); void request.abort().catch(() => {});
      } else { void request.continue().catch(() => {}); }
    });
    for (const lang of ['es', 'en']) {
      await page.goto(base + '/', { waitUntil: 'networkidle2' }); await setLanguage(page, lang);
      await enterTerm(page, 'calma'); await page.waitForSelector('.quick-results');
      const semantics = await page.$eval('.header-search', (form) => {
        const input = form.querySelector('input'), list = form.querySelector('[role="listbox"]');
        const more = form.querySelector('.quick-more'), results = form.querySelector('.quick-results');
        const box = results.getBoundingClientRect();
        return { expanded: input.getAttribute('aria-expanded'), controls: input.getAttribute('aria-controls'),
          list: list.id, options: list.querySelectorAll('[role="option"]').length, moreInside: !!more.closest('[role="listbox"]'),
          top: box.top, bottom: box.bottom, height: innerHeight, client: results.clientHeight, scroll: results.scrollHeight };
      });
      assert.equal(semantics.expanded, 'true'); assert.equal(semantics.controls, semantics.list);
      assert.equal(semantics.options, 10); assert.equal(semantics.moreInside, false);
      assert(semantics.top >= -1 && semantics.bottom <= semantics.height + 1, `Sugerencias fuera de pantalla: ${JSON.stringify(semantics)}`);
      if (height <= 320) assert(semantics.scroll > semantics.client, 'El panel bajo debe poder desplazarse');

      // Escape desde el enlace de búsqueda completa devuelve el foco al cuadro.
      await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
      assert(await page.$eval('.quick-more', (button) => document.activeElement === button));
      await page.keyboard.press('Escape'); await page.waitForSelector('.quick-results', { hidden: true });
      assert(await page.$eval('.header-search input', (input) => document.activeElement === input));
      await enterTerm(page, 'calma'); await page.waitForSelector('.quick-results');
      for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowDown');
      const active = await page.evaluate(() => {
        const input = document.querySelector('.header-search input'), list = document.querySelector('.quick-results');
        const option = document.getElementById(input.getAttribute('aria-activedescendant'));
        const outer = list.getBoundingClientRect(), inner = option.getBoundingClientRect();
        return { id: option.id, selected: option.getAttribute('aria-selected'), top: inner.top, bottom: inner.bottom,
          listTop: outer.top, listBottom: outer.bottom, scroll: list.scrollTop, focused: document.activeElement === input };
      });
      assert.equal(active.id, 'quick-option-9'); assert.equal(active.selected, 'true');
      assert(active.focused && active.top >= active.listTop - 1 && active.bottom <= active.listBottom + 1,
        `La sugerencia activa no es visible: ${JSON.stringify(active)}`);
      await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => location.pathname === '/t/4');
      assert.equal(new URL(page.url()).pathname, '/t/4');

      // Sin sugerencia activa, Enter abre la búsqueda completa con la consulta.
      await page.goto(base + '/', { waitUntil: 'networkidle2' }); await enterTerm(page, 'ansiedad');
      await page.waitForSelector('.quick-results'); await page.keyboard.press('Enter');
      await page.waitForFunction(() => location.pathname === '/busqueda');
      assert.equal(new URL(page.url()).searchParams.get('q'), 'ansiedad');

      // Escape cancela la lectura pendiente; ni esa respuesta ni un clic fuera la reabren.
      await page.goto(base + '/', { waitUntil: 'networkidle2' });
      let pending = page.waitForRequest((request) => new URL(request.url()).searchParams.get('q') === 'pendiente');
      await enterTerm(page, 'pendiente'); const escapeRead = await pending;
      await page.keyboard.press('Escape'); await respond(escapeRead, suggestions); held.delete(escapeRead); await pause(250);
      assert.equal(await page.$('.quick-results'), null);
      assert.equal(await page.$eval('.header-search input', (input) => input.value), 'pendiente');
      pending = page.waitForRequest((request) => new URL(request.url()).searchParams.get('q') === 'pendiente2');
      await enterTerm(page, 'pendiente2'); const outsideRead = await pending;
      await page.$eval('#main-content', (main) => main.click());
      await respond(outsideRead, suggestions); held.delete(outsideRead); await pause(250);
      assert.equal(await page.$('.quick-results'), null);

      // Al pasar a móvil desde la lista, el cuadro visible conserva consulta y foco.
      await enterTerm(page, 'calma'); await page.waitForSelector('.quick-results');
      await page.$eval('.quick-more', (button) => button.focus());
      await page.setViewport({ width: 320, height: 844 });
      await page.waitForFunction(() => {
        const input = document.querySelector('.search-bar input');
        return input?.value === 'calma' && document.activeElement === input && !document.querySelector('.quick-results');
      });
      await page.setViewport({ width, height });
      await page.waitForFunction(() => {
        const input = document.querySelector('.header-search input');
        return input?.value === 'calma' && document.activeElement === input && !document.querySelector('.search-bar');
      });

      // Reproduce de forma determinista el blur que algunos navegadores emiten antes del resize.
      await enterTerm(page, 'calma'); await page.waitForSelector('.quick-results');
      await page.$eval('.quick-more', (button) => button.focus());
      await page.evaluate(() => {
        const form = document.querySelector('.header-search'), focused = document.activeElement;
        form.style.display = 'none'; focused.blur();
      });
      await page.waitForFunction(() => {
        const input = document.querySelector('.search-bar input');
        return input?.value === 'calma' && document.activeElement === input && !document.querySelector('.quick-results');
      });
      await page.setViewport({ width: 320, height: 844 });
      await page.$eval('.header-search', (form) => form.style.removeProperty('display'));
      await page.setViewport({ width, height });
      await page.waitForFunction(() => {
        const input = document.querySelector('.header-search input');
        return input?.value === 'calma' && document.activeElement === input && !document.querySelector('.search-bar');
      });

      // Un traslado voluntario al contenido no debe abrir la búsqueda ni robar el foco.
      await page.evaluate(() => {
        document.querySelector('.header-search').style.display = 'none';
        document.querySelector('#main-content').focus();
      });
      await pause(120);
      assert.equal(await page.$('.search-bar'), null);
      assert(await page.$eval('#main-content', (main) => document.activeElement === main));
      await page.$eval('.header-search', (form) => form.style.removeProperty('display'));
      console.log(`${width}×${height} / ${font}px / ${lang}: sugerencias, teclado, cambio de tamaño y lecturas canceladas OK`);
    }
    assert.deepEqual(writes, []); assert.deepEqual(errors, []);
  } finally {
    for (const request of held) await request.abort().catch(() => {});
    await browser.close();
  }
}

async function runMobile() {
  const browser = await launch({ width: 320, height: 844 }, { defaultFontSize: 24 });
  const page = await browser.newPage();
  const errors = [], writes = [];
  try {
    await spanish(page);
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method()) && path.startsWith('/api/')) {
        writes.push(`${request.method()} ${path}`); void request.abort().catch(() => {});
      } else { void request.continue().catch(() => {}); }
    });
    for (const lang of ['es', 'en']) {
      await page.goto(base + '/c/ansiedad', { waitUntil: 'networkidle2' }); await setLanguage(page, lang);
      // El atajo desde la navegación sustituye esa capa, en vez de perder el foco al cerrarlas juntas.
      await page.$eval('.nav-toggle', (button) => button.focus()); await page.keyboard.press('Enter');
      await page.waitForSelector('.main-nav.open');
      await page.$eval('.main-nav a', (link) => link.focus()); await page.keyboard.press('/');
      await page.waitForSelector('.search-bar input');
      await page.waitForFunction(() => document.activeElement === document.querySelector('.search-bar input'));
      assert.equal(await page.$('.main-nav.open'), null);
      const measured = await page.$eval('.search-bar', (form) => {
        const input = form.querySelector('input'), button = form.querySelector('button');
        const ir = input.getBoundingClientRect(), br = button.getBoundingClientRect(), style = getComputedStyle(button);
        return { page: document.documentElement.scrollWidth, width: innerWidth, inputLeft: ir.left, inputRight: ir.right,
          buttonLeft: br.left, buttonRight: br.right, buttonWidth: br.width, buttonHeight: br.height,
          border: parseFloat(style.borderTopWidth), icon: !!button.querySelector('svg'), tabindex: input.getAttribute('tabindex'),
          role: form.getAttribute('role'), controls: document.querySelector('.search-toggle').getAttribute('aria-controls'), id: form.id };
      });
      assert(measured.page <= measured.width + 1 && measured.inputLeft >= -1 && measured.inputRight <= measured.width + 1
        && measured.buttonLeft >= -1 && measured.buttonRight <= measured.width + 1 && measured.buttonWidth >= 24
        && measured.buttonHeight >= 24 && measured.border >= 1 && measured.icon, `Búsqueda móvil recortada: ${JSON.stringify(measured)}`);
      assert.equal(measured.tabindex, null); assert.equal(measured.role, 'search'); assert.equal(measured.controls, measured.id);
      await page.setViewport({ width: 320, height: 240 });
      await page.waitForFunction(() => {
        const dock = document.querySelector('.mobile-dock'), style = getComputedStyle(dock);
        // En una ventana bajísima la barra pasa al flujo: deja de cubrir nada.
        return style.visibility === 'hidden' || style.position === 'static';
      });
      const short = await page.$eval('.search-bar button', (button) => {
        const rect = button.getBoundingClientRect(), hit = document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2);
        const dock = getComputedStyle(document.querySelector('.mobile-dock'));
        return { top: rect.top, bottom: rect.bottom, height: Math.min(innerHeight, document.documentElement.clientHeight),
          reachable: !!hit && button.contains(hit), dock: dock.visibility, dockPosition: dock.position };
      });
      assert(short.top >= 0 && short.bottom <= short.height && short.reachable
        && (short.dock === 'hidden' || short.dockPosition === 'static'),
      `El dock tapa la búsqueda en una ventana baja: ${JSON.stringify(short)}`);
      await page.setViewport({ width: 320, height: 844 });
      assert.equal(await page.$eval('.mobile-dock', (dock) => getComputedStyle(dock).visibility), 'visible');
      await page.keyboard.press('Tab');
      assert(await page.$eval('.search-bar button', (button) => document.activeElement === button));
      await page.keyboard.press('Escape'); await page.waitForSelector('.search-bar', { hidden: true });
      assert(await page.$eval('.search-toggle', (button) => document.activeElement === button));
      await page.keyboard.press('/'); await page.waitForSelector('.search-bar input');
      await page.waitForFunction(() => document.activeElement === document.querySelector('.search-bar input'));
      await page.keyboard.type('calma');
      await page.setViewport({ width: 1600, height: 900 });
      await page.waitForFunction(() => {
        const input = document.querySelector('.header-search input');
        return input?.value === 'calma' && document.activeElement === input && !document.querySelector('.search-bar');
      });
      await page.setViewport({ width: 320, height: 844 });
      try {
        await page.waitForFunction(() => {
          const input = document.querySelector('.search-bar input');
          return input?.value === 'calma' && document.activeElement === input;
        }, { timeout: 8000 });
      } catch (error) {
        const state = await page.evaluate(() => {
          const app = window.ng.getComponent(document.querySelector('app-root'));
          return { width: innerWidth, active: document.activeElement?.outerHTML.slice(0, 150), open: app.searchOpen(),
            query: app.searchQuery(), mobile: document.querySelector('.search-bar input')?.value,
            desktop: document.querySelector('.header-search input')?.value };
        });
        throw new Error(`No se conservó la búsqueda al pasar a móvil: ${JSON.stringify(state)}`, { cause: error });
      }
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => location.pathname === '/busqueda');
      assert.equal(new URL(page.url()).searchParams.get('q'), 'calma');
      assert.equal(await page.$('.feedback-outlet .card'), null);

      // Volver con el historial también cierra la búsqueda; no queda sobre la página nueva.
      await page.evaluate(() => window.ng.getComponent(document.querySelector('app-root')).router.navigateByUrl('/c/ansiedad'));
      await page.waitForSelector('.page-head h1');
      await page.$eval('.page-head h1', (heading) => heading.focus()); await page.keyboard.press('/');
      await page.waitForSelector('.search-bar input');
      await page.evaluate(() => history.back());
      await page.waitForFunction(() => location.pathname === '/busqueda' && !document.querySelector('.search-bar'));
      assert.equal(await page.$eval('.search-toggle', (button) => button.hasAttribute('aria-controls')), false);
      console.log(`320×844 / 24px / ${lang}: búsqueda móvil, foco, historial y envío sin escritura OK`);
    }
    assert.deepEqual(writes, []); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}

await runDesktop(1366, 900, 16);
await runDesktop(1600, 320, 24);
await runMobile();
