// Prueba de extremo a extremo de las llaves de acceso (B-82, ADR 0043) con el
// autenticador virtual de Chromium (dominio CDP `WebAuthn`): registra una llave
// desde Ajustes, cierra la sesión y entra con contraseña + llave. No forma
// parte de `make check`: necesita la API y la SPA levantadas.
//
//   node tools/ui-audit/passkeys.mjs            (SPA en :4200, API en :8080)
//   SERENITY_USER=piano_y_lluvia node tools/ui-audit/passkeys.mjs
import { launch } from './browser.mjs';

const BASE = process.env.SERENITY_WEB ?? 'http://localhost:4200';
const API = process.env.SERENITY_API ?? 'http://localhost:8080';
const USER = process.env.SERENITY_USER ?? 'paso_a_paso';
const PASSWORD = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const fail = (message) => { console.error(`✖ ${message}`); process.exit(1); };
const ok = (message) => console.log(`✔ ${message}`);

async function apiLogin() {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: USER, password: PASSWORD }),
  });
  return { status: res.status, body: await res.json() };
}

const browser = await launch();
try {
  const page = await browser.newPage();
  const cdp = await page.target().createCDPSession();
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
  });

  // 1. Sesión por contraseña (la cuenta aún no tiene segundo factor). Si una
  //    ejecución anterior se quedó a medias, la administración retira el factor.
  let first = await apiLogin();
  if (!first.body.token && first.body.secondFactor?.passkey) {
    const admin = await fetch(`${API}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin', password: 'Serenidad2026' }),
    }).then((r) => r.json());
    const reset = await fetch(`${API}/api/admin/users/${USER}/second-factor`, {
      method: 'DELETE', headers: { authorization: `Bearer ${admin.token}` },
    });
    if (reset.status !== 204) fail(`no se pudo limpiar el segundo factor de ${USER}: ${reset.status}`);
    first = await apiLogin();
  }
  if (!first.body.token) fail(`la cuenta ${USER} no entra con contraseña: ${JSON.stringify(first.body)}`);
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await page.evaluate((s) => sessionStorage.setItem('serenity.session', JSON.stringify(s)),
    { token: first.body.token, user: first.body.user });

  // 2. Ajustes → Llaves de acceso → añadir.
  await page.goto(`${BASE}/ajustes`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#passkey-add', { timeout: 15000 });
  await page.click('#passkey-add');
  await page.waitForSelector('.passkey-add input[name="label"]');
  await page.type('.passkey-add input[name="label"]', 'Chromium virtual');
  await page.click('.passkey-add button[type="submit"]');
  await page.waitForSelector('.passkey-row', { timeout: 15000 });
  const rowText = await page.$eval('.passkey-row', (el) => el.textContent);
  if (!rowText.includes('Chromium virtual')) fail(`la llave no aparece en la lista: ${rowText}`);
  ok('llave registrada desde Ajustes');
  const creds = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
  if (creds.credentials.length !== 1) fail(`el autenticador virtual tiene ${creds.credentials.length} credenciales`);

  // 3. Ahora la contraseña sola solo da un desafío con passkey.
  const second = await apiLogin();
  if (second.body.token || !second.body.secondFactor?.passkey || second.body.secondFactor?.totp) {
    fail(`respuesta inesperada tras registrar: ${JSON.stringify(second.body)}`);
  }
  ok('la contraseña sola devuelve un desafío {totp:false, passkey:true}');

  // 4. Entrar por la SPA: contraseña → botón de llave → sesión.
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#identifier');
  await page.type('#identifier', USER);
  await page.type('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#passkey-signin', { timeout: 15000 });
  if (await page.$('#totp')) fail('la casilla TOTP se muestra en un desafío solo de llave');
  await page.click('#passkey-signin');
  await page.waitForFunction(() => sessionStorage.getItem('serenity.session') !== null, { timeout: 15000 });
  await sleep(300);
  if (page.url().includes('/login')) fail(`sigue en ${page.url()}`);
  ok(`sesión abierta con la llave; destino ${new URL(page.url()).pathname}`);

  // 5. Retirar la llave con la contraseña (deja la cuenta como estaba).
  await page.goto(`${BASE}/ajustes`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.passkey-row .btn-ghost', { timeout: 15000 });
  await page.click('.passkey-row .btn-ghost');
  await page.waitForSelector('.passkey-remove input[name="password"]');
  await page.type('.passkey-remove input[name="password"]', 'contraseña-mala');
  await page.click('.passkey-remove button[type="submit"]');
  await page.waitForSelector('.passkeys .form-error', { timeout: 10000 });
  ok('una contraseña incorrecta no retira la llave');
  await page.click('.passkey-remove input[name="password"]');
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  await page.type('.passkey-remove input[name="password"]', PASSWORD);
  await page.click('.passkey-remove button[type="submit"]');
  await page.waitForFunction(() => !document.querySelector('.passkey-row'), { timeout: 10000 });
  const third = await apiLogin();
  if (!third.body.token) fail('tras retirar la llave la contraseña debería bastar');
  ok('llave retirada: la cuenta vuelve a entrar solo con contraseña');
  await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
} finally {
  await browser.close();
}
