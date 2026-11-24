// El desplazamiento de una composición puede mover un botón entre pulsar y soltar.
// Reproduce rueda, ratón/tacto, redimensionamiento y avisos de fallos reales de la SPA.
// Las escrituras se interceptan y CDP no reemplaza un IME físico ni Safari/VoiceOver.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const paths = {
  filter: '/api/admin/word-filters',
  wall: '/api/members/nube_tinta/wall',
};
const isComment = (path) => /^\/api\/profile-posts\/[^/]+\/comments$/.test(path);

for (const mode of ['mouse', 'touch']) {
  const small = { width: 320, height: 240, deviceScaleFactor: 1, hasTouch: mode === 'touch' };
  const browser = await launch(small, { defaultFontSize: 24 });
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const writes = [], unexpected = [], errors = [];
  let fakeUser, failure = 0, phase = 'inicio';
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await spanish(page);
    await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
    const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
    assert.equal(session.user.role, 'ADMIN');
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      const { pathname: path } = new URL(request.url());
      const method = request.method();
      if (method === 'GET' && path === '/api/auth/me') {
        void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(fakeUser) }).catch(() => {});
        return;
      }
      if (path.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        if (method === 'POST' && (path === paths.filter || path === paths.wall || isComment(path))) {
          writes.push({ path, body: JSON.parse(request.postData() || '{}') });
          // Mensajes distintos evitan la deduplicación y ejercitan la bandeja real.
          void request.respond({ status: 503, contentType: 'application/json',
            body: JSON.stringify({ detail: `Fallo de prueba ${++failure}` }) }).catch(() => {});
          return;
        }
        if (!['/api/presence/ping', '/api/notifications/stream-ticket', '/api/members/me/settings'].includes(path)) {
          unexpected.push(`${method} ${path}`);
        }
        void request.respond({ status: 503, contentType: 'application/json', body: '{}' }).catch(() => {});
        return;
      }
      void request.continue().catch(() => {});
    });
    const client = await page.createCDPSession();

    async function navigate(path, selector, language) {
      await page.goto(base + path, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((lang) => document.documentElement.lang === lang, {}, language);
      await page.waitForSelector(selector, { visible: true });
    }

    async function prepare(selector, value) {
      await page.$eval(selector, (field, text) => {
        field.scrollIntoView({ block: 'center' }); field.focus(); field.value = text;
        field.setSelectionRange(text.length, text.length);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }, value);
    }

    async function produceErrors(selector, matches) {
      for (let index = 0; index < 2; index++) {
        await prepare(selector, `intento ${index + 1}`);
        const before = writes.length;
        await page.keyboard.press('Enter');
        await page.waitForFunction((n) => document.querySelectorAll('.feedback-outlet .card--error').length >= n, {}, index + 1);
        await page.waitForFunction((sel) => document.querySelector(sel)?.closest('form')
          ?.querySelector('button[type="submit"]')?.getAttribute('aria-busy') !== 'true', {}, selector);
        assert.equal(writes.length, before + 1);
        assert(matches(writes.at(-1).path));
      }
    }

    async function wheelTo(button) {
      // Scroll the page, not the focused input or the button programmatically.
      let box = await page.$eval(button, (node) => node.getBoundingClientRect().toJSON());
      const targetY = await page.evaluate((height) => {
        const tray = document.querySelector('.feedback-outlet').getBoundingClientRect();
        const dock = document.querySelector('.mobile-dock'), dockStyle = getComputedStyle(dock);
        const bottom = dockStyle.position === 'fixed' ? Math.min(innerHeight, dock.getBoundingClientRect().top) : innerHeight;
        return Math.max(tray.bottom + height / 2 + 2, (tray.bottom + bottom) / 2);
      }, box.height);
      await page.mouse.move(319, 239);
      await page.mouse.wheel({ deltaY: (box.top + box.bottom) / 2 - targetY });
      await wait(350);
      box = await page.$eval(button, (node) => node.getBoundingClientRect().toJSON());
      const point = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
      const hit = await page.evaluate(({ x, y, buttonSelector }) => {
        const node = document.querySelector(buttonSelector), target = document.elementFromPoint(x, y);
        return { belongs: !!target && node.contains(target), target: target?.outerHTML.slice(0, 180),
          tray: document.querySelector('.feedback-outlet')?.getBoundingClientRect().toJSON(),
          dock: document.querySelector('.mobile-dock')?.getBoundingClientRect().toJSON(),
          active: document.activeElement?.outerHTML.slice(0, 120), scrollY };
      }, { ...point, buttonSelector: button });
      assert(hit.belongs, `${button}: el botón debe quedar alcanzable con rueda en ${JSON.stringify({ point, hit })}`);
      return point;
    }

    async function heldPress(point) {
      // Hold beyond one animation frame, like a real mouse or finger press.
      if (mode === 'touch') {
        const finger = await page.touchscreen.touchStart(point.x, point.y);
        await wait(140);
        await finger.end();
      } else {
        await page.mouse.move(point.x, point.y);
        await page.mouse.down();
        await wait(140);
        await page.mouse.up();
      }
    }

    async function ordinaryPointerSubmit(selector, button) {
      const text = 'reintento sin composición';
      await prepare(selector, text);
      const point = await wheelTo(button);
      const before = writes.length;
      const [request] = await Promise.all([
        page.waitForRequest((entry) => entry.method() === 'POST' && new URL(entry.url()).pathname === paths.filter),
        heldPress(point),
      ]);
      assert.equal(JSON.parse(request.postData()).pattern, text);
      await wait(200);
      assert.equal(writes.length, before + 1, 'El clic normal debe enviar solo una vez');
      assert.deepEqual(unexpected, [], 'Una pulsación mantenida no debe activar otra acción');
      assert(new URL(page.url()).pathname === '/admin', 'Una pulsación mantenida no debe navegar al dock');
    }

    async function pointerSubmit(selector, button, matches, text, property) {
      await prepare(selector, '');
      await page.evaluate((fieldSelector, buttonSelector) => {
        window.__imePointerTrace = [];
        const field = document.querySelector(fieldSelector), action = document.querySelector(buttonSelector);
        for (const type of ['pointerdown', 'pointerup', 'click', 'compositionend']) {
          document.addEventListener(type, (event) => {
            if (event.target === field || action.contains(event.target)) {
              window.__imePointerTrace.push({ type, action: action.contains(event.target) });
            }
          }, { capture: true, signal: (window.__imeTraceAbort = window.__imeTraceAbort || new AbortController()).signal });
        }
      }, selector, button);
      const before = writes.length;
      await client.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
      await page.setViewport({ ...small, width: 390, height: 844 });
      await wait(150);
      await page.setViewport(small);
      await wait(150);
      const state = await page.$eval(selector, (field) => ({ value: field.value, focused: document.activeElement === field,
        width: innerWidth, pageWidth: document.documentElement.scrollWidth }));
      assert.deepEqual(state, { value: text, focused: true, width: 320, pageWidth: 320 }, 'La composición debe sobrevivir al resize');
      assert.equal(writes.length, before, 'Redimensionar no debe enviar la acción');
      assert((await page.$$('.feedback-outlet .card--error')).length >= 2, 'Los avisos reales siguen presentes');

      // Solo rueda después de empezar a escribir: el campo puede quedar fuera.
      const point = await wheelTo(button);
      const [request] = await Promise.all([
        page.waitForRequest((entry) => entry.method() === 'POST' && matches(new URL(entry.url()).pathname)),
        heldPress(point),
      ]);
      assert.equal(JSON.parse(request.postData())[property], text, `${button}: se perdió el candidato confirmado`);
      await wait(200);
      assert.equal(writes.length, before + 1, `${button}: debe haber exactamente un envío`);
      const trace = await page.evaluate(() => {
        const events = window.__imePointerTrace;
        window.__imeTraceAbort.abort(); window.__imeTraceAbort = null;
        return events;
      });
      const down = trace.findIndex((event) => event.type === 'pointerdown' && event.action);
      const up = trace.findIndex((event) => event.type === 'pointerup' && event.action);
      const end = trace.findIndex((event) => event.type === 'compositionend');
      assert(down >= 0 && up > down && end > up, `${button}: el clic debe completarse antes del blur IME: ${JSON.stringify(trace)}`);
    }

    async function checkFocusAfterResize(button) {
      for (const viewport of [{ ...small, width: 390, height: 844 }, small]) {
        await page.setViewport(viewport); await wait(400);
        const state = await page.$eval(button, (node) => {
          const box = node.getBoundingClientRect(), header = document.querySelector('.site-header').getBoundingClientRect();
          const dock = document.querySelector('.mobile-dock'), tray = document.querySelector('.feedback-outlet').getBoundingClientRect();
          const dockTop = getComputedStyle(dock).display === 'none' ? innerHeight : Math.min(innerHeight, dock.getBoundingClientRect().top);
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          const outlet = document.querySelector('.feedback-outlet');
          return { focused: document.activeElement === node, hit: !!hit && node.contains(hit), top: box.top,
            bottom: box.bottom, header: header.bottom, dock: dockTop, trayTop: tray.top, trayBottom: tray.bottom,
            trayLimit: outlet.style.getPropertyValue('--feedback-max-height'), trayCssLimit: getComputedStyle(outlet).maxHeight,
            reserved: document.documentElement.style.getPropertyValue('--feedback-scroll-top'), scrollY };
        });
        assert(state.focused && state.hit && state.top >= state.header - 1 && state.bottom <= state.dock + 1
          && (state.bottom <= state.trayTop + 1 || state.top >= state.trayBottom - 1),
        `Foco oculto tras resize ${viewport.width}×${viewport.height}: ${JSON.stringify(state)}`);
      }
    }

    for (const language of ['es', 'en']) {
      phase = `${mode}/${language}: automoderación`;
      fakeUser = { ...session.user, lang: language };
      await page.evaluate(({ token, user, lang }) => {
        localStorage.setItem('serenity.lang', lang);
        sessionStorage.setItem('serenity.session', JSON.stringify({ token, user }));
      }, { token: session.token, user: fakeUser, lang: language });
      await navigate('/admin?pestana=automoderacion', 'app-word-filters input[name="pattern"]', language);
      const pattern = 'app-word-filters input[name="pattern"]', add = 'app-word-filters button[type="submit"]';
      await produceErrors(pattern, (path) => path === paths.filter);
      await ordinaryPointerSubmit(pattern, add);
      await pointerSubmit(pattern, add, (path) => path === paths.filter, '日本語のルール', 'pattern');
      await checkFocusAfterResize(add);

      phase = `${mode}/${language}: comentario y publicación`;
      await navigate('/miembros/nube_tinta', '#profile-wall [id^="wall-comment-"]', language);
      const commentButton = await page.$('#profile-wall [id^="wall-comment-"]');
      await commentButton.evaluate((node) => node.scrollIntoView({ block: 'center' }));
      await page.waitForFunction((node) => {
        const r = node.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !!hit && node.contains(hit);
      }, {}, commentButton);
      await commentButton.click(); await commentButton.dispose();
      const comment = '#profile-wall .comment-composer input', send = '#profile-wall .comment-composer button[type="submit"]';
      await page.waitForSelector(comment, { visible: true });
      await produceErrors(comment, isComment);
      await pointerSubmit(comment, send, isComment, '日本語のコメント', 'body');

      // El área de texto puede agrandarse con su tirador y seguir desplazándose.
      const editor = '#profile-wall .wall-composer textarea', publish = '#profile-wall .wall-composer > button';
      await page.setViewport({ ...small, width: 390, height: 844 });
      await page.$eval(editor, (field) => field.scrollIntoView({ block: 'center' }));
      await wait(250);
      const beforeSize = await page.$eval(editor, (field) => ({ rect: field.getBoundingClientRect().toJSON(),
        resize: getComputedStyle(field).resize }));
      assert.equal(beforeSize.resize, 'vertical');
      await page.mouse.move(beforeSize.rect.right - 3, beforeSize.rect.bottom - 3);
      await page.mouse.down(); await page.mouse.move(beforeSize.rect.right - 3, beforeSize.rect.bottom + 67, { steps: 5 });
      await page.mouse.up(); await wait(200);
      const afterSize = await page.$eval(editor, (field) => field.getBoundingClientRect().height);
      assert(afterSize > beforeSize.rect.height + 40, `No se pudo redimensionar el editor: ${beforeSize.rect.height} → ${afterSize}`);
      await page.setViewport(small);
      await pointerSubmit(editor, publish, (path) => path === paths.wall, '日本語の投稿', 'body');
      assert.deepEqual(unexpected, []);
      assert.deepEqual(errors, []);
      console.log(`320×240 / 24px / ${language} / ${mode}: rueda, avisos 503 apilados, resize, composición y envío único OK`);
    }
  } catch (error) {
    console.error(`Fase: ${phase}; URL: ${page.url()}; últimas escrituras: ${JSON.stringify(writes.slice(-5))}`);
    throw error;
  } finally {
    await browser.close();
  }
}
