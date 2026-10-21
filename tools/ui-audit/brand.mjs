// Genera los ficheros de marca a partir de assets/brand/mark.svg con el mismo
// Chromium del ui-audit: iconos de la PWA (192/512, transparentes), sus
// variantes maskable (fondo verde, margen seguro del 20 %) y la imagen social
// og-default.png (1200 × 630, tipografías del Jardín). Sin dependencias nuevas.
//
//   node brand.mjs            escribe en apps/web-angular/src/assets
//   node brand.mjs ./salida   escribe en otra carpeta (para comparar)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.resolve(here, '../../apps/web-angular/src/assets');
const outDir = path.resolve(process.argv[2] ?? assets);
const svg = fs.readFileSync(path.join(assets, 'brand/mark.svg'), 'utf8');
// El SVG va en línea (un <img> con data: o file: no se pinta en una página setContent).
const mark = (size, cls = '') => svg.replace(/<svg ([^>]*?)width="64" height="64"/, `<svg class="${cls}" $1width="${size}" height="${size}"`);
const font = (file) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(assets, 'fonts', file)).toString('base64')}) format('woff2')`;

const MASKABLE_BG = '#1e7a54';
const OG = { width: 1200, height: 630 };

function iconHtml(size, { maskable }) {
  const inner = maskable ? Math.round(size * 0.6) : size;
  return `<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${maskable ? MASKABLE_BG : 'transparent'}">
${mark(inner)}</body></html>`;
}

function ogHtml() {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
@font-face{font-family:'Fraunces';src:${font('fraunces.woff2')};font-weight:300 900;font-display:block}
@font-face{font-family:'Instrument Sans';src:${font('instrument-sans.woff2')};font-weight:400 700;font-display:block}
html,body{margin:0}
body{width:${OG.width}px;height:${OG.height}px;overflow:hidden;color:#e8ece9;font-family:'Instrument Sans',sans-serif;
  background:#131815 radial-gradient(900px 560px at 86% 8%, rgba(30,122,84,.42), transparent 70%);position:relative}
.grain{position:absolute;inset:0;background:radial-gradient(540px 420px at 10% 100%, rgba(42,144,104,.14), transparent 70%)}
.wrap{position:absolute;inset:0;display:flex;align-items:center;gap:64px;padding:0 112px}
svg{display:block}
.mark{flex:none;filter:drop-shadow(0 18px 40px rgba(0,0,0,.35))}
h1{margin:0 0 6px;font-family:'Fraunces',serif;font-weight:560;font-size:116px;line-height:1;letter-spacing:-.025em;
  font-variation-settings:'opsz' 144,'SOFT' 50}
h2{margin:0 0 26px;font-weight:400;font-size:38px;line-height:1.15;color:#b9c4bd}
p{margin:0;max-width:640px;font-size:27px;line-height:1.4;color:#99a69f}
em{font-family:'Fraunces',serif;font-style:italic;font-weight:500;color:#5cc493;font-variation-settings:'opsz' 36,'SOFT' 50,'WONK' 1}
.leaf{position:absolute;right:-120px;bottom:-200px;width:520px;height:520px;border-radius:52% 14% 52% 14%;
  background:linear-gradient(145deg, rgba(42,144,104,.16), rgba(23,95,65,.04));transform:rotate(-18deg)}
</style></head><body><div class="grain"></div><div class="leaf"></div>
<div class="wrap">${mark(240, 'mark')}
<div><h1>Serenity</h1><h2>Foro de salud mental</h2>
<p>Comparte, escucha y cuida tu bienestar. Una comunidad <em>amable</em>, sin juicios.</p></div></div>
</body></html>`;
}

async function render(page, html, width, height, file, omitBackground) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, omitBackground, clip: { x: 0, y: 0, width, height } });
  console.log(path.relative(process.cwd(), file));
}

const browser = await launch();
try {
  const page = await browser.newPage();
  fs.mkdirSync(path.join(outDir, 'icons'), { recursive: true });
  for (const size of [192, 512]) {
    await render(page, iconHtml(size, { maskable: false }), size, size, path.join(outDir, 'icons', `icon-${size}.png`), true);
    await render(page, iconHtml(size, { maskable: true }), size, size, path.join(outDir, 'icons', `icon-${size}-maskable.png`), false);
  }
  await render(page, ogHtml(), OG.width, OG.height, path.join(outDir, 'og-default.png'), false);
} finally {
  await browser.close();
}
