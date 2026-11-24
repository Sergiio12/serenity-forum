// La sesión inicial es de demostración; las notas y TODAS las escrituras API
// se interceptan en Chromium. Ninguna nota se crea o elimina en el servidor.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_STAFF_NOTES_WIDTHS ?? '1366,390').split(',').map(Number);
const font = Number(process.env.SERENITY_STAFF_NOTES_FONT ?? 16);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(font) || font < 12) {
  throw new Error('Anchos o tamaño de letra inválidos');
}
const browser = await launch({ width: widths[0], height: 900 }, { defaultFontSize: font });
const page = await browser.newPage();
const errors = [];
const unexpectedWrites = [];
page.on('pageerror', (error) => errors.push(error.message));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reply = (request, status, body) => request.respond({
  status, contentType: 'application/json', body: JSON.stringify(body),
}).catch(() => {});
const gate = (label) => {
  let resolve;
  const promise = new Promise((done, reject) => {
    resolve = done;
    setTimeout(() => reject(new Error(`No llegó ${label}`)), 15000).unref();
  });
  return { promise, resolve };
};
const sample = (id, text) => ({ id, note: text, authorUsername: 'admin', createdAt: '2026-10-01T10:00:00Z' });
let fakeUser;
let notes = [];
let readMode = 'normal';
let reads = 0;
let posts = 0;
let deletes = 0;
let heldRead;
let heldAdd;
let heldDelete;
let onRead;
let onAdd;
let onDelete;

async function navigate(path) {
  await page.evaluate((destination) => window.ng.getComponent(document.querySelector('app-root')).router.navigateByUrl(destination), path);
}
async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function geometry(selector) {
  return page.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return { left: rect.left, right: rect.right, width: rect.width, height: rect.height,
      border: parseFloat(style.borderTopWidth), icon: !!element.querySelector('app-icon svg'),
      text: element.textContent.trim(), viewport: innerWidth };
  });
}
async function checkControl(selector) {
  const state = await geometry(selector);
  assert(state.left >= -1 && state.right <= state.viewport + 1 && state.width >= 24 && state.height >= 24
    && state.border >= 1 && state.icon && state.text, `Control recortado o sin icono/contorno/etiqueta: ${JSON.stringify(state)}`);
}
async function checkReflow() {
  const result = await page.evaluate(() => {
    const card = document.querySelector('.staff-notes');
    const rect = card.getBoundingClientRect();
    return { viewport: innerWidth, width: document.documentElement.scrollWidth, left: rect.left, right: rect.right,
      cardWidth: card.clientWidth, cardScroll: card.scrollWidth };
  });
  assert(result.width <= result.viewport + 1 && result.left >= -1 && result.right <= result.viewport + 1
    && result.cardScroll <= result.cardWidth + 1, `Desborde de notas: ${JSON.stringify(result)}`);
}
async function checkDialog(lang) {
  await page.waitForSelector('.confirm-dialog');
  await page.waitForFunction(() => document.querySelector('.confirm-dialog')?.contains(document.activeElement));
  const text = await page.$eval('.confirm-dialog', (element) => element.textContent);
  assert(text.includes(lang === 'es' ? 'Eliminar nota' : 'Delete note'));
  assert(text.includes(lang === 'es' ? 'no se puede deshacer' : 'cannot be undone'));
  assert(text.includes(lang === 'es' ? 'Cancelar' : 'Cancel'));
  await wait(300);
  const dialog = await page.$eval('.confirm-dialog', (element) => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, width: element.clientWidth, scroll: element.scrollWidth, viewport: innerWidth };
  });
  assert(dialog.left >= -1 && dialog.right <= dialog.viewport + 1 && dialog.scroll <= dialog.width + 1,
    `Diálogo recortado: ${JSON.stringify(dialog)}`);
  await checkControl('.confirm-actions button:first-child');
  await checkControl('.confirm-actions button:last-child');
}

try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
  assert.equal(session.user.role, 'ADMIN', 'Se necesita la cuenta de administración de demostración');
  await page.evaluateOnNewDocument(() => {
    const write = Storage.prototype.setItem;
    window.__notesStorageWrites = [];
    Storage.prototype.setItem = function (key, value) {
      window.__notesStorageWrites.push([key, String(value)]);
      return write.call(this, key, value);
    };
  });
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    const method = request.method();
    if (method === 'GET' && pathname === '/api/auth/me') { void reply(request, 200, fakeUser); return; }
    if (method === 'GET' && pathname === '/api/moderation/users/nube_tinta/notes') {
      reads++;
      if (readMode === 'fail') { readMode = 'normal'; void reply(request, 503, { detail: 'Fallo simulado' }); return; }
      if (readMode === 'hold') { heldRead = request; onRead?.(); onRead = undefined; return; }
      if (readMode === 'watch') { readMode = 'normal'; onRead?.(); onRead = undefined; }
      void reply(request, 200, notes); return;
    }
    if (method === 'GET' && pathname === '/api/moderation/users/piano_y_lluvia/notes') { void reply(request, 200, []); return; }
    if (method === 'POST' && pathname === '/api/moderation/users/nube_tinta/notes') {
      posts++; heldAdd = request; onAdd?.(); onAdd = undefined; return;
    }
    if (method === 'DELETE' && pathname.startsWith('/api/moderation/notes/')) {
      deletes++; heldDelete = request; onDelete?.(); onDelete = undefined; return;
    }
    if (pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      if (!['/api/presence/ping', '/api/notifications/stream-ticket', '/api/members/me/settings'].includes(pathname)) {
        unexpectedWrites.push(`${method} ${pathname}`);
      }
      void reply(request, 503, {}); return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) {
    await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
    for (const lang of ['es', 'en']) {
      fakeUser = { ...session.user, role: 'STAFF', permissions: ['moderation.warnings'], lang };
      notes = [sample(101, `Contexto privado ${'palabra_larga_sin_espacios_'.repeat(8)}`), sample(102, 'Segunda nota simulada.')];
      readMode = 'normal'; reads = 0; posts = 0; deletes = 0;
      await page.evaluate((saved) => sessionStorage.setItem('serenity.session', JSON.stringify(saved)), { token: session.token, user: fakeUser });
      await page.goto(base + '/miembros/nube_tinta', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#staff-note-101 .note-remove');
      await page.waitForFunction((language) => document.documentElement.lang === language, {}, lang);
      await page.waitForFunction((label) => document.querySelector('#staff-note-101 .note-remove')?.textContent.includes(label),
        {}, lang === 'es' ? 'Eliminar' : 'Remove');
      await page.$eval('.staff-notes', (element) => element.scrollIntoView({ block: 'center' }));
      await checkReflow(); await checkControl('.note-composer button'); await checkControl('#staff-note-101 .note-remove');
      assert((await page.$eval('#staff-note-101 .note-remove', (element) => element.textContent)).includes(lang === 'es' ? 'Eliminar' : 'Remove'));
      fs.mkdirSync('out', { recursive: true });
      await page.$eval('.staff-notes', (element) => element.scrollIntoView({ block: 'center' }));
      await page.screenshot({ path: `out/staff-notes-${width}-${font}-${lang}.png` });

      // A pending confirmation is invalid the moment the permission goes away.
      await page.$eval('.note-composer textarea', (input) => {
        input.value = 'borrador_privado_simulado'; input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await activate('#staff-note-101 .note-remove');
      await checkDialog(lang);
      fakeUser = { ...fakeUser, permissions: [] };
      const visibleImmediately = await page.evaluate((user) => {
        const component = window.ng.getComponent(document.querySelector('app-staff-notes'));
        window.__staffNotesAuth = component.auth;
        component.auth.updateUser(user);
        return component.canShow();
      }, fakeUser);
      assert.equal(visibleImmediately, false);
      await page.waitForSelector('.confirm-dialog', { hidden: true });
      await page.waitForSelector('.staff-notes', { hidden: true });
      assert.equal(deletes, 0, 'Una confirmación revocada no debe enviar el borrado');
      fakeUser = { ...fakeUser, permissions: ['moderation.warnings'] };
      await page.evaluate((user) => window.__staffNotesAuth.updateUser(user), fakeUser);
      await page.waitForSelector('#staff-note-101 .note-remove');
      assert.equal(await page.$eval('.note-composer textarea', (input) => input.value), '', 'El permiso recuperado no recupera el borrador anterior');

      // Escape restores focus to a labelled action, including in the English dialog.
      await activate('#staff-note-101 .note-remove'); await checkDialog(lang);
      await page.keyboard.press('Escape');
      await page.waitForSelector('.confirm-dialog', { hidden: true });
      await page.waitForFunction(() => document.activeElement === document.querySelector('#staff-note-101 .note-remove'));
      assert.equal(deletes, 0);

      // Multiline notes use Enter for a line break and Ctrl+Enter to save once.
      const ownAddition = gate('POST multilínea'); onAdd = ownAddition.resolve;
      await page.$eval('.note-composer textarea', (field) => { field.scrollIntoView({ block: 'center' }); field.focus(); });
      await page.keyboard.type('Primera línea');
      await page.keyboard.press('Enter');
      await page.keyboard.type('Segunda línea');
      assert.equal(await page.$eval('.note-composer textarea', (field) => field.value), 'Primera línea\nSegunda línea');
      assert.equal(posts, 0, 'Enter normal solo añade una línea');
      await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control');
      await ownAddition.promise;
      assert.deepEqual(JSON.parse(heldAdd.postData()), { note: 'Primera línea\nSegunda línea' });
      await page.waitForFunction(() => {
        const field = document.querySelector('.note-composer textarea');
        return field?.readOnly && document.activeElement === field;
      });
      await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control');
      assert.equal(posts, 1, 'Ctrl+Enter no duplica un guardado pendiente');
      const ownNote = sample(105, 'Primera línea\nSegunda línea');
      notes = [ownNote, ...notes];
      await reply(heldAdd, 200, ownNote); heldAdd = null;
      await page.waitForSelector('#staff-note-105');
      await page.waitForFunction(() => document.activeElement?.id === 'staff-note-105');

      // The DELETE survives a route change; a new view cannot duplicate it.
      const deletion = gate('DELETE simulado'); onDelete = deletion.resolve;
      await activate('#staff-note-101 .note-remove');
      await checkDialog(lang);
      await activate('.confirm-actions button:last-child');
      await deletion.promise;
      await page.waitForFunction(() => document.querySelector('#staff-note-101 .note-remove')?.getAttribute('aria-busy') === 'true');
      assert(await page.$eval('#staff-note-101 .note-remove', (button) => !button.disabled));
      await navigate('/miembros/piano_y_lluvia');
      await page.waitForFunction(() => location.pathname === '/miembros/piano_y_lluvia');
      await navigate('/miembros/nube_tinta');
      await page.waitForSelector('#staff-note-101 .note-remove');
      await page.waitForFunction(() => document.querySelector('#staff-note-101 .note-remove')?.getAttribute('aria-busy') === 'true');
      await activate('#staff-note-101 .note-remove');
      assert.equal(deletes, 1, 'El borrado pendiente debe impedir duplicados');
      const beforeDeleteRead = reads;
      notes = notes.filter((item) => item.id !== 101);
      await reply(heldDelete, 200, null); heldDelete = null;
      await page.waitForSelector('#staff-note-101', { hidden: true });
      assert(reads > beforeDeleteRead, 'La vista reconstruida debe volver a leer las notas');

      // Unsent and pending drafts remain in memory across routes, not in Storage.
      await page.$eval('.note-composer textarea', (input) => {
        input.value = 'borrador_para_el_equipo'; input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await navigate('/miembros/piano_y_lluvia');
      await page.waitForFunction(() => location.pathname === '/miembros/piano_y_lluvia');
      await navigate('/miembros/nube_tinta');
      await page.waitForSelector('#staff-note-102');
      assert.equal(await page.$eval('.note-composer textarea', (input) => input.value), 'borrador_para_el_equipo');
      const previousPosts = posts;
      const addition = gate('POST simulado'); onAdd = addition.resolve;
      await activate('.note-composer button'); await addition.promise;
      await navigate('/miembros/piano_y_lluvia');
      await page.waitForFunction(() => location.pathname === '/miembros/piano_y_lluvia');
      await navigate('/miembros/nube_tinta');
      await page.waitForSelector('#staff-note-102');
      await page.waitForFunction(() => document.querySelector('.note-composer button')?.getAttribute('aria-busy') === 'true');
      assert.equal(await page.$eval('.note-composer textarea', (input) => input.value), 'borrador_para_el_equipo');
      await activate('.note-composer button');
      assert.equal(posts, previousPosts + 1, 'El guardado pendiente debe impedir duplicados');
      const added = sample(103, 'borrador_para_el_equipo');
      notes = [added, ...notes];
      const beforeAddRead = reads;
      await reply(heldAdd, 200, added); heldAdd = null;
      await page.waitForSelector('#staff-note-103');
      assert(reads > beforeAddRead);
      assert.equal(await page.$eval('.note-composer textarea', (input) => input.value), '');
      assert.equal(await page.evaluate(() => window.__notesStorageWrites.some(([, value]) => value.includes('borrador_para_el_equipo'))), false);

      // A retry stays focusable and visibly busy until the read completes.
      await navigate('/miembros/piano_y_lluvia');
      await page.waitForFunction(() => location.pathname === '/miembros/piano_y_lluvia');
      readMode = 'fail';
      await navigate('/miembros/nube_tinta');
      await page.waitForSelector('.note-error button');
      const reading = gate('reintento simulado'); onRead = reading.resolve; readMode = 'hold';
      await activate('.note-error button'); await reading.promise;
      const beforeRetry = reads;
      await page.waitForFunction(() => document.querySelector('.note-error button')?.getAttribute('aria-busy') === 'true');
      assert(await page.$eval('.note-error button', (button) => document.activeElement === button && !button.disabled));
      await page.keyboard.press('Enter');
      assert.equal(reads, beforeRetry, 'El reintento ocupado no se duplica');
      await checkControl('.note-error button'); await checkReflow();
      readMode = 'normal';
      await reply(heldRead, 200, notes); heldRead = null;
      await page.waitForSelector('.note-error', { hidden: true });
      await page.waitForFunction(() => document.activeElement === document.querySelector('.note-composer textarea'));

      // When the focused row disappears, keyboard focus moves to its neighbour.
      const rowDeletion = gate('DELETE con foco'); onDelete = rowDeletion.resolve;
      await activate('#staff-note-103 .note-remove');
      await checkDialog(lang);
      await activate('.confirm-actions button:last-child'); await rowDeletion.promise;
      await page.waitForFunction(() => document.activeElement === document.querySelector('#staff-note-103 .note-remove'));
      notes = notes.filter((item) => item.id !== 103);
      await reply(heldDelete, 200, null); heldDelete = null;
      await page.waitForSelector('#staff-note-103', { hidden: true });
      await page.waitForFunction(() => document.activeElement?.id === 'staff-note-105');

      // A sent write from the old session cannot touch the new account's draft or show success.
      await page.evaluate(() => {
        const feedback = window.ng.getComponent(document.querySelector('app-staff-notes')).feedback;
        const success = feedback.success.bind(feedback);
        window.__staffNoteSuccessCount = 0;
        feedback.success = (...args) => { window.__staffNoteSuccessCount++; return success(...args); };
      });
      await page.$eval('.note-composer textarea', (input) => {
        input.value = 'envio_de_sesion_anterior'; input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const oldAddition = gate('POST de sesión anterior'); onAdd = oldAddition.resolve;
      await activate('.note-composer button'); await oldAddition.promise;
      const newSessionRead = gate('lectura de sesión nueva'); onRead = newSessionRead.resolve; readMode = 'watch';
      fakeUser = { ...fakeUser, username: 'turno_siguiente' };
      const stillCurrent = await page.evaluate(({ user, token }) => {
        const component = window.ng.getComponent(document.querySelector('app-staff-notes'));
        component.auth.applyResponse({ token, user });
        return component.canShow();
      }, { user: fakeUser, token: session.token });
      assert.equal(stillCurrent, false);
      await newSessionRead.promise;
      await page.waitForFunction(() => {
        const input = document.querySelector('.note-composer textarea');
        return input && !input.readOnly && document.querySelector('.note-composer button')?.getAttribute('aria-busy') === 'true';
      });
      await page.$eval('.note-composer textarea', (input) => {
        input.value = 'borrador_de_sesion_nueva'; input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const postCount = posts;
      await activate('.note-composer button');
      assert.equal(posts, postCount, 'La sesión nueva no duplica el envío anterior');
      const oldSaved = sample(104, 'envio_de_sesion_anterior');
      notes = [oldSaved, ...notes];
      const staleRead = gate('relectura tras resultado anterior'); onRead = staleRead.resolve; readMode = 'watch';
      await reply(heldAdd, 200, oldSaved); heldAdd = null;
      await staleRead.promise;
      await page.waitForFunction(() => document.querySelector('.note-composer button')?.getAttribute('aria-busy') !== 'true');
      assert.equal(await page.$eval('.note-composer textarea', (input) => input.value), 'borrador_de_sesion_nueva');
      assert.equal(await page.evaluate(() => window.__staffNoteSuccessCount), 0, 'Una respuesta de otra sesión no anuncia éxito');
      console.log(`${width}px/${font}px ${lang}: notas, confirmación, sesiones, permisos, borradores, escrituras pendientes y foco OK`);
    }
  }
  assert.deepEqual(unexpectedWrites, [], 'No se realizan escrituras imprevistas');
  assert.deepEqual(errors, [], 'Sin errores JavaScript');
} finally {
  await browser.close();
}
