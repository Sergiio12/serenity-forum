// La confirmación de identidad se ensaya en el navegador con sesión real,
// pero TODAS las escrituras se responden en Chromium, nunca en la API.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const user = process.env.SERENITY_ADMIN ?? 'admin';
const password = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';
const widths = (process.env.SERENITY_MODERATION_WIDTHS ?? '1366,390').split(',').map(Number);
const fontSize = Number(process.env.SERENITY_STEPUP_FONT ?? 16);
if (widths.some((width) => !Number.isInteger(width) || width < 240) || !Number.isFinite(fontSize) || fontSize < 12) {
  throw new Error('Anchos o tamaño de letra inválidos');
}
const browser = await launch({ width: widths[0], height: 900 }, { defaultFontSize: fontSize });
const page = await browser.newPage();
const errors = [];
const unexpectedWrites = [];
page.on('pageerror', (error) => errors.push(error.message));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reply = (request, status, body, delay = 0) => {
  setTimeout(() => void request.respond({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {}), delay);
};
const sanction = { id: 7, username: 'persona_demo', issuedByUsername: 'EquipoSerenidad', reason: 'Motivo simulado',
  createdAt: '2026-08-01T12:00:00Z', expiresAt: null, remainingSeconds: -1, liftedAt: null };
const report = { id: 1, postId: 11, threadId: 8, threadTitle: 'Caso simulado', reporterUsername: 'persona_demo',
  reason: 'Motivo simulado', category: 'RULE_BREAK', status: 'OPEN', resolutionNote: null, handledByUsername: null,
  createdAt: '2026-01-01T00:00:00Z', handledAt: null };
let session;
let phase = 'cancel';
let attempts = 0;
let proofs = 0;
let renewed = false;
let languageChange = false;

async function pressText(selector, text) {
  await page.evaluate(({ target, label }) => {
    const button = [...document.querySelectorAll(target)].find((element) => element.textContent.trim() === label);
    if (!button) throw new Error(`No existe ${label} en ${target}`);
    button.scrollIntoView({ block: 'center' });
    button.focus();
    button.click();
  }, { target: selector, label: text });
}
async function openProof(label = 'Levantar') {
  await pressText('#ban-7 .card-actions button', label);
  await page.waitForSelector('.confirm-dialog');
  await pressText('.confirm-dialog button', label);
  await page.waitForSelector('.step-up-dialog');
  await page.waitForFunction(() => document.activeElement?.id === 'step-up-password');
}
async function checkDialog() {
  const state = await page.$eval('.step-up-dialog', (dialog) => {
    const rect = dialog.getBoundingClientRect();
    const css = getComputedStyle(dialog);
    const field = dialog.querySelector('input').getBoundingClientRect();
    return {
      role: dialog.getAttribute('role'), modal: dialog.getAttribute('aria-modal'), labelled: dialog.getAttribute('aria-labelledby'),
      width: rect.width, left: rect.left, right: rect.right, viewport: innerWidth,
      scrollWidth: dialog.scrollWidth, clientWidth: dialog.clientWidth, scrollLeft: dialog.scrollLeft,
      contentLeft: rect.left + parseFloat(css.borderLeftWidth) + parseFloat(css.paddingLeft),
      contentRight: rect.right - parseFloat(css.borderRightWidth) - parseFloat(css.paddingRight),
      fieldLeft: field.left, fieldRight: field.right,
      buttons: [...dialog.querySelectorAll('button')].map((button) => ({
        icon: !!button.querySelector('app-icon svg'), border: parseFloat(getComputedStyle(button).borderTopWidth),
        width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height,
        left: button.getBoundingClientRect().left, right: button.getBoundingClientRect().right,
      })),
    };
  });
  assert.equal(state.role, 'dialog');
  assert.equal(state.modal, 'true');
  assert.equal(state.labelled, 'step-up-title');
  assert(state.left >= -1 && state.right <= state.viewport + 1, `Diálogo fuera de pantalla: ${JSON.stringify(state)}`);
  assert(state.scrollWidth <= state.clientWidth + 1 && state.scrollLeft === 0
    && state.fieldLeft >= state.contentLeft - 1 && state.fieldRight <= state.contentRight + 1,
  `Campo recortado dentro del diálogo: ${JSON.stringify(state)}`);
  assert(state.buttons.length === 3, 'La prueba también muestra la opción de llave de acceso');
  assert(state.buttons.every((button) => button.icon && button.border >= 1 && button.width >= 24 && button.height >= 24
      && button.left >= state.contentLeft - 1 && button.right <= state.contentRight + 1),
    `Controles recortados o sin icono, contorno o tamaño: ${JSON.stringify(state)}`);
}

try {
  await spanish(page);
  await signIn(page, base, api, user, password);
  session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')));
  assert.equal(session.user.role, 'ADMIN', 'La prueba necesita una sesión de administrador');
  // Simulate the optional passkey control and a neutral language, without changing the account.
  session.user = { ...session.user, passkeyCount: 1, lang: 'es' };
  assert(await page.evaluate(() => 'PublicKeyCredential' in window && !!navigator.credentials?.create), 'Chromium debe admitir llaves');
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === 'GET' && pathname === '/api/auth/me') { reply(request, 200, session.user); return; }
    if (request.method() === 'GET' && pathname === '/api/moderation/bans') {
      reply(request, 200, { items: [sanction], page: 0, size: 15, totalElements: 1, totalPages: 1 }); return;
    }
    if (request.method() === 'GET' && pathname === '/api/reports') {
      reply(request, 200, { items: [report], page: 0, size: 15, totalElements: 1, totalPages: 1 }); return;
    }
    if (request.method() === 'GET' && pathname === '/api/moderation/warnings') { reply(request, 200, []); return; }
    if (request.method() === 'POST' && pathname === '/api/moderation/bans/7/lift') {
      attempts++;
      if (phase === 'retry401' && renewed) { reply(request, 401, { detail: 'Sesión simulada expirada.' }); return; }
      if (phase === 'success' && renewed) { reply(request, 200, { ...sanction, liftedAt: '2026-08-02T12:00:00Z' }); return; }
      reply(request, 403, { type: 'urn:serenity:problem:step-up-required', detail: 'Confirma que eres tú.' }); return;
    }
    if (request.method() === 'POST' && pathname === '/api/auth/reauth') {
      proofs++;
      if (phase === 'late') { reply(request, 200, { ...session, token: 'token-tardío-simulado' }, 1000); return; }
      renewed = true;
      reply(request, 200, session, 300); return;
    }
    if (pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
      const background = ['/api/presence/ping', '/api/notifications/stream-ticket'].includes(pathname);
      const language = languageChange && request.method() === 'PUT' && pathname === '/api/members/me/settings';
      if (!background && !language) unexpectedWrites.push(`${request.method()} ${pathname}`);
      reply(request, 503, {}); return;
    }
    void request.continue().catch(() => {});
  });

  for (const width of widths) {
    await page.setViewport({ width, height: width <= 600 ? 844 : 900 });
    await page.goto(base + '/', { waitUntil: 'networkidle2' });
    await page.evaluate((value) => sessionStorage.setItem('serenity.session', JSON.stringify(value)), session);
    await page.goto(base + '/moderacion?pestana=sanciones', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#ban-7');
    phase = 'cancel';
    renewed = false;
    const initialAttempts = attempts;
    const initialProofs = proofs;
    await openProof();
    await checkDialog();
    fs.mkdirSync('out', { recursive: true });
    await wait(400); // the overlay animation must settle before the screenshot
    await page.screenshot({ path: `out/stepup-${width}-${fontSize}.png` });
    await page.type('#step-up-password', 'contraseña-temporal');
    await page.$eval('.step-up-dialog button[type="submit"]', (button) => button.focus());
    await page.keyboard.press('Tab');
    assert.equal(await page.$eval('#step-up-password', (input) => document.activeElement === input), true,
      'Tab permanece dentro del diálogo');
    await page.keyboard.down('Shift');
    await page.keyboard.press('Tab');
    await page.keyboard.up('Shift');
    assert.equal(await page.$eval('.step-up-dialog button[type="submit"]', (button) => document.activeElement === button), true,
      'Shift+Tab permanece dentro del diálogo');
    await pressText('.step-up-dialog button', 'Cancelar');
    await page.waitForFunction(() => !document.querySelector('.step-up-dialog'));
    await page.waitForFunction(() => document.querySelector('#ban-7 .card-actions button:last-child')?.getAttribute('aria-busy') !== 'true');
    assert.equal(await page.$eval('#ban-7 .card-actions button:last-child', (button) => document.activeElement === button), true,
      'Al cancelar, el foco vuelve a la acción de la sanción');
    assert.equal(proofs, initialProofs, 'Cancelar no envía la contraseña');
    assert.equal(attempts, initialAttempts + 1);

    await openProof();
    assert.equal(await page.$eval('#step-up-password', (input) => input.value), '', 'La contraseña no reaparece');
    phase = 'late';
    await page.type('#step-up-password', 'otra-contraseña');
    await pressText('.step-up-dialog button', 'Confirmar');
    await page.waitForFunction(() => document.querySelector('.step-up-dialog button[type="submit"]')?.getAttribute('aria-busy') === 'true');
    await pressText('.step-up-dialog button', 'Cancelar');
    await page.waitForFunction(() => !document.querySelector('.step-up-dialog'));
    await wait(1200);
    assert.equal(attempts, initialAttempts + 2, 'Una prueba cancelada no repite la sanción');
    assert.equal((await page.evaluate(() => JSON.parse(sessionStorage.getItem('serenity.session')))).token, session.token,
      'El token tardío no sustituye la sesión');

    await page.$eval('.moderation-navigation a[href*="pestana=denuncias"]', (link) => link.click());
    await page.waitForSelector('#report-1 .resolution input');
    await page.$eval('#report-1 .resolution input', (input) => {
      input.value = 'borrador de la misma sesión';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.$eval('.moderation-navigation a[href*="pestana=sanciones"]', (link) => link.click());
    await page.waitForSelector('#ban-7');
    phase = 'success';
    renewed = false;
    await openProof();
    await page.type('#step-up-password', 'contraseña-vigente');
    await pressText('.step-up-dialog button', 'Confirmar');
    await page.waitForFunction(() => !document.querySelector('.step-up-dialog'));
    await wait(800);
    assert.equal(attempts, initialAttempts + 4, 'Una prueba aceptada reintenta exactamente una vez');
    assert((await page.evaluate(() => document.body.textContent)).includes('Sanción levantada.'),
      'Una reautenticación de la misma cuenta conserva el resultado visible de la acción');
    await page.$eval('.moderation-navigation a[href*="pestana=denuncias"]', (link) => link.click());
    await page.waitForSelector('#report-1 .resolution input');
    assert.equal(await page.$eval('#report-1 .resolution input', (input) => input.value), 'borrador de la misma sesión',
      'El step-up no borra un borrador de la misma sesión');
    await page.$eval('.moderation-navigation a[href*="pestana=sanciones"]', (link) => link.click());
    await page.waitForSelector('#ban-7');

    languageChange = true;
    await page.$eval('.lang-switch button[lang="en"]', (button) => button.click());
    await page.waitForFunction(() => [...document.querySelectorAll('#ban-7 .card-actions button')]
      .some((button) => button.textContent.trim() === 'Lift'));
    phase = 'retry401';
    renewed = false;
    await openProof('Lift');
    assert((await page.$eval('#step-up-title', (element) => element.textContent)).includes('Confirm it is you'));
    await checkDialog();
    assert.equal(await page.$eval('#step-up-password', (input) => input.value), '');
    await page.type('#step-up-password', 'contraseña-vigente');
    await pressText('.step-up-dialog button', 'Confirm');
    await page.waitForFunction(() => location.pathname === '/login');
    assert.equal(attempts, initialAttempts + 6, 'La acción confirmada se reintenta una vez');
    assert.equal(proofs, initialProofs + 3);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('serenity.session')), null,
      'Un 401 del reintento cierra la sesión renovada');
    await page.$eval('.lang-switch button[lang="es"]', (button) => button.click());
    await page.waitForFunction(() => document.documentElement.lang === 'es');
    languageChange = false;
    console.log(`${width}px/${fontSize}px: diálogo ES/EN, foco, cancelación, éxito, borrador y 401 del reintento OK`);
  }
  assert.deepEqual(unexpectedWrites, [], 'No se envían escrituras inesperadas');
  assert.deepEqual(errors, [], 'Sin errores JavaScript');
} finally {
  await browser.close();
}
