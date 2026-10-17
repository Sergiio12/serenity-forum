// Captura cada pantalla, en escritorio y móvil, anónima y con sesión, en el
// directorio indicado (por defecto ./out). Para mirar la interfaz de verdad
// antes y después de tocar un estilo.
//
//   SERENITY_BASE=http://localhost:4200 npm run shots -- ./out [filtro]
import fs from 'node:fs';
import { launch, signIn, spanish, PAGES, VIEWPORTS } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const out = process.argv[2] ?? './out';
const only = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const PRIVATE = ['/ajustes', '/notificaciones', '/c/ansiedad/nuevo', '/mensajes', '/marcadores', '/vigilados'];
const name = (path) => (path === '/' ? 'home' : path.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-'));

const browser = await launch();
try {
  for (const [width, height] of VIEWPORTS) {
    for (const authed of [false, true]) {
      const page = await browser.newPage();
      await page.setViewport({ width, height });
      await spanish(page);
      if (authed) await signIn(page, base, api, process.env.SERENITY_USER ?? 'nube_tinta', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
      for (const path of PAGES) {
        if (only && !path.includes(only)) continue;
        if (!authed && PRIVATE.includes(path)) continue;
        if (authed && ['/login', '/registro'].includes(path)) continue;
        const file = `${out}/${width}-${authed ? 'auth' : 'anon'}-${name(path)}.png`;
        try {
          await page.goto(base + path, { waitUntil: 'networkidle0', timeout: 30000 });
          await new Promise((r) => setTimeout(r, 400));
          await page.screenshot({ path: file, fullPage: true });
          console.log('ok', file);
        } catch (error) {
          console.log('fail', file, error.message.slice(0, 80));
        }
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
}
