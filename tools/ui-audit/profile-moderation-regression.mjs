// La sesión es de demostración. Las respuestas de moderación son simuladas y
// TODAS las escrituras posteriores al acceso se interceptan en Chromium.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_PROFILE_WIDTHS ?? '1366,390').split(',').map(Number);
const font = Number(process.env.SERENITY_PROFILE_FONT ?? 16);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(font) || font < 12) {
  throw new Error('Anchos o tamaño de letra inválidos');
}
const browser = await launch({ width: widths[0], height: 900 }, { defaultFontSize: font });
const page = await browser.newPage();
const errors = [];
const unexpectedWrites = [];
page.on('pageerror', (error) => errors.push(error.message));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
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
const warning = (reason) => ({ id: 17, username: 'nube_tinta', issuedByUsername: 'equipo_demo',
  reason, points: 2, createdAt: '2026-01-01T00:00:00Z' });
const permissions = ['moderation.warnings', 'moderation.isolation', 'moderation.audit', 'moderation.bans'];
let fakeUser, originalProfile, heldRead, heldPost, heldIsolation, heldProfile, onRead, onPost, onIsolation, onProfile;
let account = 'A';
let profileMode = 'normal';
let profileReads = 0;
let accountBPoints = 7;
let warningMode = 'normal';
let warningData = [];
let warningReads = 0;
let warningPosts = 0;
let unbanPosts = 0;
let isolationDeletes = 0;
let isolationData = [];
let banned = true;

async function navigate(path) {
  await page.evaluate((destination) => window.ng.getComponent(document.querySelector('app-root')).router.navigateByUrl(destination), path);
}
async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function openMenu() {
  if (await page.$('.mod-menu')) return;
  await activate('.mod-strip-btn');
  await page.waitForSelector('.mod-menu');
}
async function writeReason(text) {
  await page.$eval('app-warn-dialog textarea', (input, value) => {
    input.value = value; input.dispatchEvent(new Event('input', { bubbles: true }));
  }, text);
}
async function control(selector) {
  const state = await page.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return { left: rect.left, right: rect.right, width: rect.width, height: rect.height,
      viewport: innerWidth, border: parseFloat(style.borderTopWidth), icon: !!element.querySelector('app-icon svg'),
      text: element.textContent.trim() };
  });
  assert(state.left >= -1 && state.right <= state.viewport + 1 && state.width >= 24 && state.height >= 24
    && state.border >= 1 && state.icon && state.text, `Control recortado o sin contorno, icono o etiqueta: ${JSON.stringify(state)}`);
}
async function noOverflow(selector) {
  const state = await page.$eval(selector, (element) => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, client: element.clientWidth, scroll: element.scrollWidth,
      page: document.documentElement.scrollWidth, viewport: innerWidth };
  });
  assert(state.left >= -1 && state.right <= state.viewport + 1 && state.scroll <= state.client + 1
    && state.page <= state.viewport + 1, `Desborde: ${JSON.stringify(state)}`);
}
async function checkConfirmation(label) {
  await page.waitForSelector('.confirm-dialog');
  await page.waitForFunction(() => document.querySelector('.confirm-dialog')?.contains(document.activeElement));
  assert((await page.$eval('.confirm-dialog', (element) => element.textContent)).includes(label));
  await pause(300);
  await noOverflow('.confirm-dialog');
  await control('.confirm-actions button:first-child');
  await control('.confirm-actions button:last-child');
}

try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
  const profileResponse = await fetch(`${api}/api/members/nube_tinta`);
  assert(profileResponse.ok, `Perfil de demostración: ${profileResponse.status}`);
  originalProfile = await profileResponse.json();
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    const method = request.method();
    if (method === 'GET' && pathname === '/api/auth/me') { void reply(request, 200, fakeUser); return; }
    if (method === 'GET' && pathname === '/api/members/nube_tinta') {
      profileReads++;
      if (profileMode === 'fail') { profileMode = 'normal'; void reply(request, 503, { detail: 'Fallo simulado' }); return; }
      if (profileMode === 'hold') { profileMode = 'normal'; heldProfile = request; onProfile?.resolve(); return; }
      void reply(request, 200, { ...originalProfile, member: { ...originalProfile.member, banned },
        warningPoints: account === 'A' ? 31 : accountBPoints, viewerFollows: account === 'A' }); return;
    }
    if (method === 'GET' && pathname === '/api/moderation/users/nube_tinta/notes') { void reply(request, 200, []); return; }
    if (method === 'GET' && pathname === '/api/moderation/users/nube_tinta/warnings') {
      warningReads++;
      if (warningMode === 'fail') { warningMode = 'normal'; void reply(request, 503, { detail: 'Fallo simulado' }); return; }
      if (warningMode === 'hold') { warningMode = 'normal'; heldRead = request; onRead?.resolve(); return; }
      if (warningMode === 'watch') { warningMode = 'normal'; onRead?.resolve(); }
      void reply(request, 200, warningData); return;
    }
    if (method === 'GET' && pathname === '/api/moderation/users/nube_tinta/isolation') { void reply(request, 200, isolationData); return; }
    if (method === 'DELETE' && pathname === '/api/moderation/users/nube_tinta/isolate/otra_persona') {
      isolationDeletes++; heldIsolation = request; onIsolation?.resolve(); return;
    }
    if (method === 'GET' && pathname === '/api/moderation/users/nube_tinta/history') {
      void reply(request, 200, [{ id: 1, moderatorUsername: 'EquipoModeracion', action: 'WARN', targetType: 'USER',
        targetLabel: 'nube_tinta', detail: 'detalle_largo_simulado_'.repeat(6), createdAt: '2026-01-01T00:00:00Z' }]); return;
    }
    if (method === 'GET' && pathname === '/api/moderation/related/nube_tinta') { void reply(request, 200, []); return; }
    if (method === 'POST' && pathname === '/api/moderation/users/nube_tinta/warn') {
      warningPosts++; heldPost = request; onPost?.resolve(); return;
    }
    if (method === 'POST' && pathname === '/api/moderation/users/nube_tinta/unban') {
      unbanPosts++; void reply(request, 503, {}); return;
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
      account = 'A'; banned = true; profileMode = 'normal'; accountBPoints = 7; warningMode = 'normal'; warningData = [];
      profileReads = 0; warningReads = 0; warningPosts = 0; unbanPosts = 0; isolationDeletes = 0;
      isolationData = [{ id: 44, username: 'nube_tinta', targetUsername: 'otra_persona', reason: 'simulado',
        issuedByUsername: 'equipo_demo', createdAt: '2026-01-01T00:00:00Z' }];
      fakeUser = { ...session.user, id: 101, username: 'equipo_a', role: 'STAFF', permissions, lang };
      await page.evaluate((saved) => sessionStorage.setItem('serenity.session', JSON.stringify(saved)),
        { token: session.token, user: fakeUser });
      await page.goto(base + '/miembros/nube_tinta', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.mod-strip');
      await page.waitForFunction((language) => document.documentElement.lang === language, {}, lang);
      await openMenu();
      assert.equal(await page.$$('.profile-warn-open').then((items) => items.length), 1, 'La acción no debe duplicarse');
      await control('.profile-warn-open'); await control('.profile-unban');
      await activate('.profile-staff-panel-toggle');
      await page.waitForSelector('.staff-panel .history-row');
      await noOverflow('.staff-panel'); await noOverflow('.staff-grid'); await noOverflow('.history-row');
      await openMenu(); await activate('.profile-unban');
      await checkConfirmation(lang === 'es' ? 'Levantar suspensión' : 'Lift suspension');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.confirm-dialog', { hidden: true });
      assert.equal(unbanPosts, 0, 'Cancelar no puede levantar una suspensión');

      // La suspensión y su confirmación también caben con texto ampliado;
      // cancelar la confirmación conserva el motivo del formulario.
      banned = false;
      await page.evaluate(() => window.ng.getComponent(document.querySelector('app-profile')).retry());
      await page.waitForFunction(() => window.ng.getComponent(document.querySelector('app-profile'))?.profile()?.member.banned === false);
      await openMenu(); await activate('.profile-ban-open');
      await page.waitForSelector('.ban-dialog textarea'); await pause(300);
      await noOverflow('.ban-dialog'); await control('.ban-dialog .btn-danger'); await control('.ban-dialog .btn-ghost');
      await page.$eval('.ban-dialog textarea', (input) => {
        input.value = 'Motivo de prueba'; input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await activate('.ban-dialog .btn-danger');
      await checkConfirmation(lang === 'es' ? 'Suspender cuenta' : 'Suspend account');
      await page.keyboard.press('Escape'); await page.waitForSelector('.confirm-dialog', { hidden: true });
      assert.equal(await page.$eval('.ban-dialog textarea', (input) => input.value), 'Motivo de prueba');
      await activate('.ban-dialog .btn-ghost'); await page.waitForSelector('.ban-dialog', { hidden: true });

      // Un reintento lento permanece en el mismo botón y devuelve el foco al terminar.
      warningMode = 'fail';
      await openMenu(); await activate('.profile-warnings-toggle');
      await page.waitForSelector('.profile-warnings-retry');
      await control('.profile-warnings-retry');
      onRead = gate('lectura de avisos'); warningMode = 'hold';
      await activate('.profile-warnings-retry'); await onRead.promise;
      await page.waitForFunction(() => document.querySelector('.profile-warnings-retry')?.getAttribute('aria-busy') === 'true');
      const before = warningReads;
      await page.keyboard.press('Enter');
      assert.equal(warningReads, before, 'El reintento ocupado no debe repetirse');
      warningData = [warning('Aviso actualizado simulado_' + 'palabra_sin_espacios_'.repeat(6))];
      await reply(heldRead, 200, warningData); heldRead = null;
      await page.waitForFunction(() => document.activeElement?.classList.contains('profile-warnings-toggle'));
      await page.waitForFunction(() => document.querySelector('.mod-menu')?.textContent.includes('Aviso actualizado simulado'));
      await noOverflow('.mod-menu');

      // Al desaparecer una fila, el foco vuelve a un control útil, no al cuerpo.
      await activate('.profile-isolation-toggle');
      await page.waitForSelector('.profile-isolation-lift');
      await control('.profile-isolation-lift');
      await activate('.profile-isolation-lift');
      await checkConfirmation(lang === 'es' ? 'Retirar aislamiento' : 'Lift isolation');
      onIsolation = gate('retirada de aislamiento');
      await activate('.confirm-actions button:last-child'); await onIsolation.promise;
      await page.waitForSelector('.confirm-dialog', { hidden: true });
      await page.waitForFunction(() => document.activeElement?.classList.contains('profile-isolation-lift')
        || document.activeElement?.classList.contains('mod-strip-btn'));
      isolationData = [];
      await reply(heldIsolation, 200, null); heldIsolation = null;
      await page.waitForFunction(() => {
        const active = document.activeElement;
        return active?.classList.contains('profile-isolation-toggle') || active?.classList.contains('mod-strip-btn');
      });
      assert.equal(isolationDeletes, 1);

      // Escape en el diálogo superior devuelve al formulario sin perder su motivo.
      await openMenu();
      await activate('.profile-warn-open');
      await page.waitForSelector('app-warn-dialog textarea');
      await writeReason('Motivo privado conservado');
      await activate('app-warn-dialog .btn-primary');
      await checkConfirmation(lang === 'es' ? 'Enviar aviso formal' : 'Send formal warning');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.confirm-dialog', { hidden: true });
      await page.waitForSelector('app-warn-dialog textarea');
      assert.equal(await page.$eval('app-warn-dialog textarea', (input) => input.value), 'Motivo privado conservado');
      assert.equal(warningPosts, 0);

      // Una cuenta distinta invalida la confirmación antes de despachar el POST.
      await activate('app-warn-dialog .btn-primary');
      await page.waitForSelector('.confirm-dialog');
      account = 'B';
      fakeUser = { ...fakeUser, id: 102, username: 'equipo_b' };
      const immediate = await page.evaluate(({ next, token }) => {
        const component = window.ng.getComponent(document.querySelector('app-profile'));
        component.auth.applyResponse({ token, user: next });
        return { profile: component.profile(), confirm: component.confirm.current() };
      }, { next: fakeUser, token: session.token });
      assert.equal(immediate.profile, null, 'No debe verse el perfil contextual anterior');
      assert.equal(immediate.confirm, null, 'Una confirmación de otra sesión debe ocultarse de inmediato');
      await page.waitForSelector('.confirm-dialog', { hidden: true });
      await page.waitForSelector('app-warn-dialog', { hidden: true });
      await page.waitForFunction(() => window.ng.getComponent(document.querySelector('app-profile'))?.profile()?.warningPoints === 7);
      assert.equal(warningPosts, 0);

      // Al volver al perfil, el POST anterior sigue vivo y el formulario muestra su bloqueo.
      warningData = [];
      await openMenu(); await activate('.profile-warnings-toggle');
      await page.waitForFunction(() => window.ng.getComponent(document.querySelector('app-profile'))?.warningsOpen());
      await activate('.profile-warn-open'); await page.waitForSelector('app-warn-dialog textarea');
      await writeReason('Aviso pendiente simulado');
      onPost = gate('envío de aviso');
      await activate('app-warn-dialog .btn-primary'); await page.waitForSelector('.confirm-dialog');
      await activate('.confirm-actions button:last-child'); await onPost.promise;
      await navigate('/miembros/paso_a_paso');
      await page.waitForFunction(() => window.ng.getComponent(document.querySelector('app-profile'))?.profile()?.member.username === 'paso_a_paso');
      await navigate('/miembros/nube_tinta');
      await page.waitForFunction(() => window.ng.getComponent(document.querySelector('app-profile'))?.profile()?.member.username === 'nube_tinta');
      await openMenu(); await activate('.profile-warnings-toggle');
      await page.waitForFunction(() => window.ng.getComponent(document.querySelector('app-profile'))?.warningsOpen());
      await activate('.profile-warn-open');
      await page.waitForSelector('app-warn-dialog .btn-primary[aria-busy="true"]');
      assert(await page.$eval('app-warn-dialog textarea', (input) => input.readOnly));
      await activate('app-warn-dialog .btn-primary');
      assert.equal(warningPosts, 1, 'Una navegación no debe permitir duplicar el envío');
      warningData = [warning('Aviso pendiente simulado')];
      onRead = gate('relectura tras el envío'); warningMode = 'watch'; profileMode = 'fail';
      await reply(heldPost, 200, warningData[0]); heldPost = null;
      await onRead.promise;
      await page.waitForFunction(() => !window.ng.getComponent(document.querySelector('app-profile'))?.warnSending());
      await page.waitForFunction(() => window.ng.getComponent(document.querySelector('app-profile'))?.warnings()
        .some((item) => item.reason === 'Aviso pendiente simulado'));
      assert.equal(await page.$eval('app-warn-dialog textarea', (input) => input.readOnly), false);
      await pause(300); await noOverflow('app-warn-dialog .warn-dialog');
      await control('app-warn-dialog .btn-primary');
      await activate('app-warn-dialog .btn-ghost');
      await page.waitForSelector('app-warn-dialog', { hidden: true });
      assert.equal(warningPosts, 1);

      // Si falla el recuento tras un aviso, el perfil sigue disponible, los
      // puntos obsoletos se ocultan y un reintento lento conserva el foco.
      await page.waitForSelector('.profile-points-retry');
      await page.$eval('.profile-points-retry', (button) => button.scrollIntoView({ block: 'center' }));
      await control('.profile-points-retry'); await noOverflow('.points-needs-attention');
      assert(!(await page.$eval('.profile-warning-points', (element) => element.textContent)).includes('7'));
      onProfile = gate('reintento de puntos'); profileMode = 'hold';
      await activate('.profile-points-retry'); await onProfile.promise;
      await page.waitForFunction(() => document.querySelector('.profile-points-retry')?.getAttribute('aria-busy') === 'true');
      assert(await page.$eval('.profile-points-retry', (button) => button === document.activeElement));
      const reads = profileReads;
      await page.keyboard.press('Enter');
      assert.equal(profileReads, reads, 'El reintento ocupado no debe repetirse');
      accountBPoints = 9;
      await reply(heldProfile, 200, { ...originalProfile, member: { ...originalProfile.member, banned },
        warningPoints: accountBPoints, viewerFollows: false }); heldProfile = null;
      await page.waitForFunction(() => document.activeElement?.classList.contains('side-stats'));
      assert.equal((await page.$eval('.profile-warning-points', (element) => element.textContent)).trim(), '9');
      await noOverflow('.warning-points-row');
      console.log(`perfil moderador ${width}px / ${font}px / ${lang}: confirmación, sesión, avisos, puntos, reintento y foco OK`);
    }
  }
  assert.deepEqual(unexpectedWrites, [], 'Todas las escrituras ajenas a la prueba deben permanecer bloqueadas');
  assert.deepEqual(errors, [], 'No debe haber errores JavaScript');
} finally {
  if (heldRead) await reply(heldRead, 503, {});
  if (heldPost) await reply(heldPost, 503, {});
  if (heldIsolation) await reply(heldIsolation, 503, {});
  if (heldProfile) await reply(heldProfile, 503, {});
  await browser.close();
}
