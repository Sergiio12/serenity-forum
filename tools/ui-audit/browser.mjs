// Abre el Chromium que haya: el del entorno (SERENITY_CHROME=/ruta/a/chrome o
// chrome.exe) o, si no, el binario empaquetado de @sparticuz/chromium. Este
// último viene pensado para AWS Lambda y trae sus bibliotecas en un tar
// comprimido con brotli que solo extrae dentro de Lambda; aquí se extrae a
// mano y se añade a LD_LIBRARY_PATH antes de lanzar.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';

/**
 * `defaultFontSize` reproduce la letra por defecto que la persona fija en los ajustes del
 * navegador (16 px si no lo toca): a diferencia de poner `font-size` en `<html>`, cambia la
 * raíz de `rem` y también la referencia de las consultas de medios en `em`, como en un
 * navegador real.
 */
export async function launch(viewport = { width: 1366, height: 900 }, { defaultFontSize = 16 } = {}) {
  const extra = defaultFontSize === 16 ? [] : [`--blink-settings=defaultFontSize=${defaultFontSize}`];
  const explicit = process.env.SERENITY_CHROME;
  if (explicit) {
    return puppeteer.launch({ executablePath: explicit, args: extra, headless: true, defaultViewport: viewport });
  }
  const { default: chromium } = await import('@sparticuz/chromium');
  const executablePath = await chromium.executablePath();
  const libDir = path.join(os.tmpdir(), 'serenity-chromium-lib');
  if (process.platform === 'linux' && !fs.existsSync(path.join(libDir, 'lib'))) {
    // El tar de bibliotecas vive en <paquete>/bin; el binario se extrae a /tmp.
    const entry = new URL(import.meta.resolve('@sparticuz/chromium')).pathname;
    const packed = path.join(path.dirname(entry), '..', 'bin', 'al2023.tar.br');
    if (fs.existsSync(packed)) {
      fs.mkdirSync(libDir, { recursive: true });
      const tar = path.join(libDir, 'libs.tar');
      fs.writeFileSync(tar, zlib.brotliDecompressSync(fs.readFileSync(packed)));
      execFileSync('tar', ['-xf', tar, '-C', libDir]);
    }
  }
  const env = { ...process.env };
  const ldPath = [path.join(libDir, 'lib'), path.dirname(executablePath), env.LD_LIBRARY_PATH].filter(Boolean).join(':');
  env.LD_LIBRARY_PATH = ldPath;
  return puppeteer.launch({ executablePath, args: [...chromium.args, ...extra], headless: true, defaultViewport: viewport, env });
}

/**
 * Una sola sesión por ejecución y, entre ejecuciones, la última guardada en el directorio
 * temporal del sistema (`SERENITY_SESSION_CACHE` para cambiar la ruta, vacío para no guardar):
 * el guardián de inicios de sesión de la API admite 8 por cuarto de hora y una tanda de
 * auditoría, capturas y regresión visual los agotaba. La sesión guardada se valida con
 * `/api/auth/me` antes de usarla; si caducó se inicia otra.
 */
let session;
export async function signIn(page, base, api, identifier, password) {
  if (!session) session = await restoreSession(api, identifier);
  if (!session) {
    const res = await fetch(`${api}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    if (!res.ok) throw new Error(`login ${res.status}`);
    const body = await res.json();
    session = { token: body.token, user: body.user };
    const cache = sessionCachePath(identifier);
    if (cache) fs.writeFileSync(cache, JSON.stringify(session), { mode: 0o600 });
  }
  // La SPA guarda la sesión en sessionStorage; hay que estar en el origen para escribirla.
  await page.goto(base + '/', { waitUntil: 'networkidle0' });
  await page.evaluate((s) => sessionStorage.setItem('serenity.session', JSON.stringify(s)), session);
}

function sessionCachePath(identifier) {
  if (process.env.SERENITY_SESSION_CACHE === '') return null;
  if (process.env.SERENITY_SESSION_CACHE) return process.env.SERENITY_SESSION_CACHE;
  const safe = String(identifier).toLowerCase().replace(/[^a-z0-9_.-]/g, '_');
  return path.join(os.tmpdir(), `serenity-ui-session-${safe}.json`);
}

async function restoreSession(api, identifier) {
  const cache = sessionCachePath(identifier);
  if (!cache || !fs.existsSync(cache)) return null;
  try {
    const saved = JSON.parse(fs.readFileSync(cache, 'utf8'));
    if (!saved?.token || saved.user?.username?.toLowerCase() !== String(identifier).toLowerCase()) return null;
    const res = await fetch(`${api}/api/auth/me`, { headers: { authorization: `Bearer ${saved.token}` } });
    return res.ok ? saved : null;
  } catch {
    return null;
  }
}

/** La interfaz en español, que es el idioma fuente, con independencia del del sistema. */
export async function spanish(page) {
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'languages', { get: () => ['es-ES', 'es'] });
    Object.defineProperty(navigator, 'language', { get: () => 'es-ES' });
  });
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'es-ES,es;q=0.9' });
}

// Las rutas reales de app.routes.ts (una de cada pantalla). Las de equipo
// (/moderacion, /admin) solo se recorren si la cuenta tiene acceso: con una
// cuenta de miembro redirigen y la captura es la portada.
export const PAGES = [
  '/', '/login', '/register', '/contrasena/olvidada', '/c/ansiedad', '/c/ansiedad/recursos', '/t/4', '/miembros',
  '/miembros/nube_tinta', '/busqueda?q=ansiedad', '/ajustes', '/notificaciones', '/c/ansiedad/nuevo', '/mensajes',
  '/mensajes/nueva', '/marcadores', '/vigilados', '/etiquetas', '/etiquetas/ansiedad', '/clasificacion', '/trofeos',
  '/ayuda', '/novedades', '/calendario', '/conectados', '/moderacion', '/admin', '/no-existe',
  // Pestañas que no son la primera: la medición en vivo solo ve lo que carga (U-57).
  '/ajustes?tab=perfil', '/ajustes?tab=notificaciones', '/ajustes?tab=privacidad', '/ajustes?tab=apariencia',
  '/moderacion?pestana=denuncias', '/moderacion?pestana=cuarentena', '/moderacion?pestana=senales',
  '/moderacion?pestana=apelaciones', '/moderacion?pestana=sanciones', '/moderacion?pestana=aislamientos',
  '/moderacion?pestana=registro', '/admin?pestana=estructura', '/admin?pestana=etiquetas',
  '/admin?pestana=automoderacion', '/admin?pestana=seguridad', '/admin?pestana=configuracion',
  '/admin?pestana=registros',
];
/** Rutas que piden sesión: anónimas redirigen al acceso, así que no se capturan. */
export const PRIVATE = ['/ajustes', '/notificaciones', '/c/ansiedad/nuevo', '/mensajes', '/mensajes/nueva',
  '/marcadores', '/vigilados', '/moderacion', '/admin'];
/** Rutas de acceso: con sesión redirigen a la portada. */
export const GUEST_ONLY = ['/login', '/register', '/contrasena/olvidada'];
export const VIEWPORTS = [[1366, 900], [390, 844]];
