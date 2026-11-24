// Datos y escrituras simulados: la prueba no modifica el foro real.
import assert from 'node:assert/strict';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const widths = (process.env.SERENITY_WALL_WIDTHS ?? '1366,390').split(',').map(Number);
const font = Number(process.env.SERENITY_WALL_FONT ?? 16);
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

let fakeUser, wallPosts, readMode, heldRead, heldPublish, heldComment, heldReport;
let onRead, onPublish, onComment, onReport;
let reads = 0, publishes = 0, comments = 0, reports = 0, deletions = 0;

async function navigate(path) {
  await page.evaluate((destination) => window.ng.getComponent(document.querySelector('app-root')).router.navigateByUrl(destination), path);
}
async function activate(selector) {
  await page.$eval(selector, (element) => { element.scrollIntoView({ block: 'center' }); element.focus(); });
  await page.keyboard.press('Enter');
}
async function fill(selector, value) {
  await page.$eval(selector, (element, text) => {
    element.value = text; element.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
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
    const ranges = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(walker.currentNode);
      for (const line of range.getClientRects()) ranges.push({ left: line.left, right: line.right });
    }
    const outliers = Array.from(element.querySelectorAll('*')).map((child) => {
      const box = child.getBoundingClientRect();
      return { tag: child.tagName, class: child.className?.toString(), left: box.left, right: box.right,
        client: child.clientWidth, scroll: child.scrollWidth, overflow: getComputedStyle(child).overflowX };
    }).filter((box) => box.right > 0 && (box.left < rect.left - 1 || box.right > rect.right + 1
      || box.scroll > box.client + 1)).slice(0, 12);
    return { left: rect.left, right: rect.right, client: element.clientWidth, scroll: element.scrollWidth,
      page: document.documentElement.scrollWidth, viewport: innerWidth, outliers,
      clippedText: ranges.filter((range) => range.left < -1 || range.right > innerWidth + 1) };
  });
  assert(state.left >= -1 && state.right <= state.viewport + 1 && state.scroll <= state.client + 1
    && state.page <= state.viewport + 1 && state.clippedText.length === 0, `Desborde en ${selector}: ${JSON.stringify(state)}`);
}
const wallPage = () => ({ items: wallPosts, page: 0, size: 10, totalElements: wallPosts.length, totalPages: wallPosts.length ? 1 : 0 });

try {
  await spanish(page);
  await signIn(page, base, api, process.env.SERENITY_ADMIN ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
  const profile = await fetch(`${api}/api/members/nube_tinta`).then((response) => response.json());
  const author = { ...profile.member, username: 'autora_con_nombre_largo', role: 'MEMBER', staff: false };
  const comment = (id) => ({ id, author, body: 'Comentario_' + 'palabra_sin_espacios_'.repeat(5), likeCount: 0,
    likedByMe: false, likesUsernames: [], createdAt: '2026-01-01T00:00:00Z' });
  const post = (id, body = 'Un mensaje de prueba para el muro.') => ({ id, author, body, likeCount: 1, likedByMe: false,
    likesUsernames: ['lectora'], comments: [1, 2, 3, 4].map(comment), createdAt: '2026-01-01T00:00:00Z' });

  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    const method = request.method();
    if (method === 'GET' && pathname === '/api/auth/me') { void reply(request, 200, fakeUser); return; }
    if (method === 'GET' && pathname === '/api/members/nube_tinta/wall') {
      reads++;
      if (readMode === 'fail') { readMode = 'normal'; void reply(request, 503, {}); return; }
      if (readMode === 'hold') { readMode = 'normal'; heldRead = request; onRead?.resolve(); return; }
      void reply(request, 200, wallPage()); return;
    }
    if (method === 'GET' && pathname === '/api/members/paso_a_paso/wall') {
      void reply(request, 200, { items: [], page: 0, size: 10, totalElements: 0, totalPages: 0 }); return;
    }
    if (method === 'POST' && pathname === '/api/members/nube_tinta/wall') {
      publishes++; heldPublish = request; onPublish?.resolve(); return;
    }
    if (method === 'POST' && pathname === '/api/profile-posts/9001/comments') {
      comments++; heldComment = request; onComment?.resolve(); return;
    }
    if (method === 'POST' && pathname === '/api/reports') {
      reports++; heldReport = request; onReport?.resolve(); return;
    }
    if (method === 'DELETE' && pathname === '/api/profile-posts/9001') {
      deletions++; void reply(request, 503, {}); return;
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
      reads = 0; publishes = 0; comments = 0; reports = 0; deletions = 0;
      wallPosts = [post(9001, 'Una publicación con ' + 'palabra_sin_espacios_'.repeat(8)), post(9002)];
      readMode = 'fail';
      fakeUser = { ...session.user, id: 101, username: 'equipo_a', role: 'STAFF', permissions: [], lang };
      await page.evaluate((saved) => sessionStorage.setItem('serenity.session', JSON.stringify(saved)),
        { token: session.token, user: fakeUser });
      await page.goto(base + '/miembros/nube_tinta', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((language) => document.documentElement.lang === language, {}, lang);
      await page.waitForSelector('.wall-retry');
      assert(!(await page.$eval('#profile-wall', (element) => element.textContent)).includes('Nadie ha escrito'));
      await control('.wall-retry'); await noOverflow('.wall-error');
      onRead = gate('reintento del muro'); readMode = 'hold';
      await activate('.wall-retry'); await onRead.promise;
      await page.waitForFunction(() => document.querySelector('.wall-retry')?.getAttribute('aria-busy') === 'true');
      assert(await page.$eval('.wall-retry', (button) => button === document.activeElement));
      const previousReads = reads;
      await page.keyboard.press('Enter');
      assert.equal(reads, previousReads, 'El reintento ocupado no debe duplicarse');
      await reply(heldRead, 200, wallPage()); heldRead = null;
      await page.waitForSelector('#wall-post-9001');
      await page.waitForFunction(() => document.activeElement?.id === 'profile-wall');
      await pause(250);
      await noOverflow('.wall-card'); await noOverflow('#wall-post-9001 .wall-body');
      await control('#wall-comment-9001');
      assert.equal(await page.$$('#wall-edit-9001').then((items) => items.length), 0, 'STAFF sin permiso no edita');
      assert.equal(await page.$$('#wall-post-9001 .foot-left .danger').then((items) => items.length), 0, 'STAFF sin permiso no borra');

      // El permiso delegado a un miembro abre una sola acción directa de cada tipo.
      fakeUser = { ...fakeUser, role: 'MEMBER', permissions: ['moderation.posts'] };
      await page.evaluate((user) => window.ng.getComponent(document.querySelector('app-profile-wall')).auth.updateUser(user), fakeUser);
      await page.waitForSelector('#wall-edit-9001');
      assert.equal(await page.$$('#wall-edit-9001').then((items) => items.length), 1);
      assert.equal(await page.$$('#wall-post-9001 .foot-left .danger').then((items) => items.length), 1);
      await control('#wall-edit-9001'); await control('#wall-post-9001 .foot-left .danger');
      await control('#wall-post-9001 .foot-right button:first-child');
      await activate('#wall-post-9001 .foot-left .danger');
      await page.waitForSelector('.confirm-dialog');
      await page.waitForFunction(() => document.querySelector('.confirm-dialog')?.contains(document.activeElement));
      fakeUser = { ...fakeUser, permissions: [] };
      const immediate = await page.evaluate((user) => {
        const wall = window.ng.getComponent(document.querySelector('app-profile-wall'));
        wall.auth.updateUser(user);
        return wall.confirm.current();
      }, fakeUser);
      assert.equal(immediate, null, 'La confirmación no sobrevive a una revocación');
      await page.waitForSelector('.confirm-dialog', { hidden: true });
      assert.equal(deletions, 0);

      await activate('#wall-post-9001 .comments-more');
      await page.waitForFunction(() => document.querySelector('#wall-post-9001 .comments-more')?.getAttribute('aria-expanded') === 'true');
      assert.equal(await page.$$('#wall-post-9001 .comment-list li').then((items) => items.length), 4);
      await noOverflow('#wall-post-9001 .comment-body');
      await control('#wall-post-9001 .comments-more');
      assert((await page.$eval('#wall-post-9001 .comments-more', (button) => button.textContent)).includes(lang === 'es' ? 'Ocultar' : 'Hide'));
      await activate('#wall-comment-9001');
      await page.waitForSelector('#wall-post-9001 .comment-composer input');
      await page.waitForFunction(() => document.activeElement?.matches('#wall-post-9001 .comment-composer input'));
      await noOverflow('#wall-post-9001 .comment-composer');
      await control('#wall-post-9001 .comment-composer .btn-primary');
      await control('#wall-post-9001 .comment-composer .btn-ghost');
      await fill('#wall-post-9001 .comment-composer input', 'Primer comentario simulado');
      onComment = gate('comentario');
      await activate('#wall-post-9001 .comment-composer .btn-primary'); await onComment.promise;
      await page.waitForFunction(() => document.querySelector('#wall-post-9001 .comment-composer .btn-primary')?.getAttribute('aria-busy') === 'true');
      await page.keyboard.press('Enter');
      assert.equal(comments, 1, 'El comentario no debe enviarse dos veces');
      await fill('#wall-post-9001 .comment-composer input', 'Un borrador posterior');
      wallPosts[0] = { ...wallPosts[0], comments: [...wallPosts[0].comments, comment(5)] };
      await reply(heldComment, 201, wallPosts[0]); heldComment = null;
      await page.waitForFunction(() => document.querySelector('#wall-post-9001 .comment-composer input')?.value === 'Un borrador posterior');
      await activate('#wall-post-9001 .comment-composer .btn-ghost');
      await page.waitForFunction(() => document.activeElement?.id === 'wall-comment-9001');

      await activate('#wall-post-9001 .foot-left button'); // Denunciar, única acción de la izquierda sin permiso
      await page.waitForSelector('app-report-dialog textarea');
      await pause(250); await noOverflow('app-report-dialog .report-dialog');
      await control('app-report-dialog .btn-primary'); await control('app-report-dialog .btn-ghost');
      await fill('app-report-dialog textarea', 'Motivo de denuncia simulado');
      onReport = gate('denuncia');
      await activate('app-report-dialog .btn-primary'); await onReport.promise;
      await page.waitForFunction(() => document.querySelector('app-report-dialog textarea')?.readOnly);
      assert(await page.$$eval('app-report-dialog .report-category', (buttons) => buttons.every((button) => button.disabled)));
      await page.keyboard.press('Enter');
      assert.equal(reports, 1, 'La denuncia no debe enviarse dos veces');
      const failure = lang === 'es' ? 'Error simulado. Inténtalo de nuevo.' : 'Simulated error. Please try again.';
      await reply(heldReport, 503, { detail: failure }); heldReport = null;
      await page.waitForFunction(() => document.querySelector('app-report-dialog textarea')?.readOnly === false);
      const alert = await page.$eval('app-report-dialog .report-error', (item) => ({
        id: item.id, role: item.getAttribute('role'), text: item.textContent.trim(),
      }));
      assert.equal(alert.role, 'alert'); assert.equal(alert.text, failure);
      assert.equal(await page.$eval('app-report-dialog textarea', (input) => input.getAttribute('aria-describedby')), alert.id);
      assert.equal(await page.$eval('app-report-dialog textarea', (input) => input.value), 'Motivo de denuncia simulado');
      assert(await page.$eval('app-report-dialog .btn-primary', (button) => button === document.activeElement));
      await noOverflow('app-report-dialog .report-dialog');
      await fill('app-report-dialog textarea', 'Motivo corregido');
      assert.equal(await page.$('app-report-dialog .report-error'), null);
      onReport = gate('reintento de denuncia');
      await activate('app-report-dialog .btn-primary'); await onReport.promise;
      assert.equal(reports, 2);
      await reply(heldReport, 201, { id: 1 }); heldReport = null;
      await page.waitForSelector('app-report-dialog', { hidden: true });

      // La publicación no se cancela al salir y el bloqueo y borrador siguen al volver.
      await fill('.wall-composer textarea', 'Un mensaje en camino');
      onPublish = gate('publicación');
      await activate('.wall-composer .btn-primary'); await onPublish.promise;
      await navigate('/miembros/paso_a_paso');
      await page.waitForFunction(() => window.ng.getComponent(document.querySelector('app-profile'))?.profile()?.member.username === 'paso_a_paso');
      await navigate('/miembros/nube_tinta');
      await page.waitForSelector('.wall-composer .btn-primary[aria-busy="true"]');
      assert.equal(await page.$eval('.wall-composer textarea', (input) => input.value), 'Un mensaje en camino');
      await activate('.wall-composer .btn-primary');
      assert.equal(publishes, 1, 'Navegar no debe permitir duplicar el envío');
      const added = post(9003, 'Un mensaje en camino'); wallPosts = [added, ...wallPosts];
      await reply(heldPublish, 201, added); heldPublish = null;
      await page.waitForSelector('#wall-post-9003');
      await page.waitForFunction(() => document.querySelector('.wall-composer textarea')?.value === '');
      await noOverflow('.wall-card');

      // Ni la pregunta ni el borrador de la cuenta A pasan a la cuenta B.
      await fill('.wall-composer textarea', 'Borrador privado de la cuenta A');
      fakeUser = { ...fakeUser, permissions: ['moderation.posts'] };
      await page.evaluate((user) => window.ng.getComponent(document.querySelector('app-profile-wall')).auth.updateUser(user), fakeUser);
      await page.waitForSelector('#wall-post-9001 .foot-left .danger');
      await activate('#wall-post-9001 .foot-left .danger');
      await page.waitForSelector('.confirm-dialog');
      fakeUser = { ...fakeUser, id: 102, username: 'equipo_b', permissions: [] };
      const changed = await page.evaluate(({ user, token }) => {
        const wall = window.ng.getComponent(document.querySelector('app-profile-wall'));
        wall.auth.applyResponse({ token, user });
        return { posts: wall.posts(), confirm: wall.confirm.current() };
      }, { user: fakeUser, token: session.token });
      assert.deepEqual(changed.posts, []);
      assert.equal(changed.confirm, null);
      await page.waitForSelector('.confirm-dialog', { hidden: true });
      await page.waitForFunction(() => {
        const host = document.querySelector('app-profile-wall');
        const wall = host && window.ng.getComponent(host);
        return wall?.auth.user()?.username === 'equipo_b' && wall.canShow() && wall.posts().length > 0;
      }, { timeout: 15000 }).catch(async (error) => {
        const state = await page.evaluate(() => {
          const host = document.querySelector('app-profile-wall');
          const wall = host && window.ng.getComponent(host);
          const profile = window.ng.getComponent(document.querySelector('app-profile'));
          return { url: location.href, user: profile?.auth.user()?.username, profile: profile?.profile()?.member.username,
            wall: !!wall, visible: wall?.canShow(), count: wall?.posts().length, loading: wall?.loading(),
            failed: wall?.failed(), body: document.body.innerText.slice(-800) };
        });
        throw new Error(`El muro no volvió con la nueva sesión: ${JSON.stringify(state)} (${error.message})`);
      });
      assert.equal(await page.$eval('.wall-composer textarea', (input) => input.value), '');
      assert.equal(await page.evaluate(() => JSON.stringify(sessionStorage).includes('Borrador privado de la cuenta A')), false);
      assert.equal(deletions, 0);
      console.log(`muro ${width}px / ${font}px / ${lang}: permisos, reintento, comentarios, denuncia, sesión y foco OK`);
    }
  }
  // Una pestaña sin sesión lee el muro y solo al intentar reaccionar va al acceso.
  const guest = await browser.newPage();
  const guestWrites = [];
  guest.on('pageerror', (error) => errors.push(error.message));
  await spanish(guest);
  await guest.setRequestInterception(true);
  guest.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
      guestWrites.push(`${request.method()} ${pathname}`); void reply(request, 503, {}); return;
    }
    void request.continue().catch(() => {});
  });
  await guest.goto(base + '/miembros/nube_tinta?tab=muro#profile-wall', { waitUntil: 'domcontentloaded' });
  await guest.waitForSelector('.wall-post .foot-right button');
  await guest.$eval('.wall-post .foot-right button', (button) => { button.scrollIntoView({ block: 'center' }); button.focus(); });
  await guest.keyboard.press('Enter');
  await guest.waitForFunction(() => location.pathname === '/login');
  const destination = await guest.evaluate(() => new URLSearchParams(location.search).get('returnUrl'));
  assert.equal(destination, '/miembros/nube_tinta?tab=muro#profile-wall');
  await guest.goto(base + '/miembros/nube_tinta?tab=muro#profile-wall', { waitUntil: 'domcontentloaded' });
  await guest.waitForSelector('.wall-post .foot-left button');
  await guest.$eval('.wall-post .foot-left button', (button) => { button.scrollIntoView({ block: 'center' }); button.focus(); });
  await guest.keyboard.press('Enter');
  await guest.waitForFunction(() => location.pathname === '/login');
  assert.equal(await guest.evaluate(() => new URLSearchParams(location.search).get('returnUrl')),
    '/miembros/nube_tinta?tab=muro#profile-wall');
  assert.deepEqual(guestWrites, [], 'Un visitante no debe enviar ninguna acción privada');
  assert.equal(await guest.$$('.feedback-outlet .card').then((items) => items.length), 0);
  await guest.close();
  console.log('muro público: lectura y acceso silencioso sin POST ni aviso OK');
  assert.deepEqual(unexpectedWrites, [], 'Las escrituras ajenas a la prueba deben quedar bloqueadas');
  assert.deepEqual(errors, [], 'No debe haber errores JavaScript');
} finally {
  for (const held of [heldRead, heldPublish, heldComment, heldReport]) if (held) await reply(held, 503, {});
  await browser.close();
}
