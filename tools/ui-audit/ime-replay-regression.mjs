// Ensaya en Chromium la rama excepcional en que compositionend llega después
// del clic. Los eventos de composición son sintéticos: no certifican un IME
// físico, Safari ni el funcionamiento de lectores de pantalla.
import assert from 'node:assert/strict';
import { launch, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const browser = await launch({ width: 1366, height: 900, deviceScaleFactor: 1 });
const page = await browser.newPage();
page.setDefaultTimeout(10000);
const writes = [], errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.setRequestInterception(true);
page.on('request', (request) => {
  const { pathname } = new URL(request.url());
  if (pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
    writes.push(`${request.method()} ${pathname}`);
    void request.respond({ status: 503, contentType: 'application/json', body: '{}' }).catch(() => {});
  } else { void request.continue().catch(() => {}); }
});

const scenarios = ['valid', 'invalid', 'formnovalidate', 'cancel-click', 'cancel-other',
  'cancel-key', 'disabled', 'hidden', 'removed-field', 'timeout'];

try {
  await spanish(page);
  for (const viewport of [{ width: 1366, height: 900 }, { width: 320, height: 240 }]) {
    await page.setViewport({ ...viewport, deviceScaleFactor: 1 });
    for (const lang of ['es', 'en']) {
      await page.goto(`${base}/busqueda`, { waitUntil: 'domcontentloaded' });
      await page.evaluate((value) => localStorage.setItem('serenity.lang', value), lang);
      for (const scenario of scenarios) {
        await page.goto(`${base}/busqueda`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction((value) => document.documentElement.lang === value, {}, lang);
        await page.waitForSelector('.search-box form input[name="q"]', { visible: true });
        const result = await page.evaluate(async (kind) => {
          const form = document.querySelector('.search-box form');
          const field = form.querySelector('input[name="q"]');
          const button = form.querySelector('button[type="submit"]');
          const other = document.createElement('button');
          other.type = 'button'; other.textContent = 'Otra acción'; form.append(other);
          // Angular normally adds novalidate. Enable the browser's constraints
          // explicitly so this checks native submitter behavior, not ngSubmit.
          form.noValidate = false; field.required = true;
          button.name = 'test-submit'; button.value = 'save';
          button.formNoValidate = kind === 'formnovalidate';
          const trace = { invalid: 0, clicks: 0, other: 0, submits: 0, submitter: false, data: null,
            before: null, focusAfterOther: false, focusAfterEnd: false };
          field.addEventListener('invalid', () => { trace.invalid++; });
          button.addEventListener('click', (event) => {
            trace.clicks++;
            if (kind === 'cancel-click') event.preventDefault();
          });
          other.addEventListener('click', () => { trace.other++; });
          form.addEventListener('submit', (event) => {
            trace.submits++; trace.submitter = event.submitter === button;
            trace.data = Object.fromEntries(new FormData(form, event.submitter));
            event.preventDefault(); event.stopImmediatePropagation();
          }, true);
          field.focus();
          field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
          field.value = ['invalid', 'formnovalidate'].includes(kind) ? '' : '確定した候補';
          field.dispatchEvent(new Event('input', { bubbles: true }));
          button.click();
          trace.before = { focused: document.activeElement === button, clicks: trace.clicks, submits: trace.submits };
          if (kind === 'cancel-other') {
            // A click-only activation models the event sequence of an
            // assistive switch without claiming to test actual AT.
            other.click(); trace.focusAfterOther = document.activeElement === button;
          }
          if (kind === 'cancel-key') {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          }
          if (kind === 'disabled') button.disabled = true;
          if (kind === 'hidden') button.hidden = true;
          if (kind === 'removed-field') field.remove();
          if (kind === 'timeout') await new Promise((resolve) => setTimeout(resolve, 1100));
          field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: field.value }));
          await new Promise((resolve) => setTimeout(resolve, 30));
          trace.focusAfterEnd = document.activeElement === field;
          return trace;
        }, scenario);
        const context = `${viewport.width}×${viewport.height}/${lang}/${scenario}: ${JSON.stringify(result)}`;
        assert.deepEqual(result.before, { focused: true, clicks: 0, submits: 0 }, `Acción anticipada ${context}`);
        if (scenario === 'valid' || scenario === 'formnovalidate') {
          assert.equal(result.invalid, 0, context);
          assert.equal(result.clicks, 1, context);
          assert.equal(result.submits, 1, context);
          assert(result.submitter, `Falta el submitter original: ${context}`);
          assert.deepEqual(result.data, { q: scenario === 'valid' ? '確定した候補' : '', 'test-submit': 'save' }, context);
        } else if (scenario === 'invalid') {
          assert.equal(result.clicks, 1, context);
          assert.equal(result.invalid, 1, `La validación nativa no se ejecutó: ${context}`);
          assert(result.focusAfterEnd, `El campo inválido no recuperó el foco: ${context}`);
          assert.equal(result.submits, 0, context);
        } else if (scenario === 'cancel-click') {
          assert.equal(result.clicks, 1, context);
          assert.equal(result.submits, 0, `preventDefault no detuvo el envío: ${context}`);
        } else {
          assert.equal(result.clicks, 0, context);
          assert.equal(result.submits, 0, context);
          if (scenario === 'cancel-other') assert(result.other === 1 && result.focusAfterOther, context);
        }
      }
      // Now let Angular handle the native submit: its buffered ngModel must
      // contain the candidate before the exceptional click is replayed.
      await page.goto(`${base}/busqueda`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((value) => document.documentElement.lang === value, {}, lang);
      await page.waitForSelector('.search-box form input[name="q"]', { visible: true });
      const searches = [];
      const recordSearch = (request) => {
        const url = new URL(request.url());
        if (request.method() === 'GET' && url.pathname === '/api/search') searches.push(url.searchParams.get('q'));
      };
      page.on('request', recordSearch);
      const requested = page.waitForRequest((request) => request.method() === 'GET'
        && new URL(request.url()).pathname === '/api/search');
      const before = await page.evaluate(() => {
        const form = document.querySelector('.search-box form'), field = form.querySelector('input[name="q"]');
        const button = form.querySelector('button[type="submit"]');
        field.focus(); field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        field.value = '確定した候補'; field.dispatchEvent(new Event('input', { bubbles: true }));
        button.click();
        const focused = document.activeElement === button;
        field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: field.value }));
        return focused;
      });
      assert(before, 'La acción diferida debe conservar el foco del botón');
      await requested;
      await new Promise((resolve) => setTimeout(resolve, 200));
      page.off('request', recordSearch);
      assert.deepEqual(searches, ['確定した候補'], `ngModel envió otro valor o duplicó la búsqueda: ${searches}`);
      console.log(`${viewport.width}×${viewport.height} / ${lang}: IME diferido, modelo, submitter, validación y cancelaciones OK`);
    }
  }
  assert.deepEqual(writes, [], `No se esperaban escrituras: ${writes.join(', ')}`);
  assert.deepEqual(errors, [], `Errores de página: ${errors.join(', ')}`);
} finally {
  await browser.close();
}
