// Capturas de referencia y comparación visual, pantalla a pantalla.
//
//   npm run snapshots -- write ./snapshots [filtro]   # guarda la referencia
//   npm run snapshots -- check ./snapshots [filtro]   # compara con la referencia
//
// Toma cada ruta real de la SPA (PAGES) a página completa en escritorio y en
// móvil, con una sesión de equipo (SERENITY_USER, por defecto `admin`, para
// que las consolas y las franjas de moderación también se midan). Para que
// dos tomas sean comparables píxel a píxel se congelan las animaciones y las
// transiciones y se fija el reloj de la página (los «hace 3 min» no cambian
// entre una toma y la siguiente; los datos de la semilla sí deben ser los
// mismos). `check` compara byte a byte y, si difieren, cuenta los píxeles
// distintos y deja un `*.diff.png` con las diferencias en rojo. Sale con 1 si
// alguna pantalla cambió, para que sirva de puerta.
import fs from 'node:fs';
import path from 'node:path';
import { launch, signIn, spanish, PAGES, GUEST_ONLY, VIEWPORTS } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const [mode, dir = './snapshots', only] = process.argv.slice(2);
if (!['write', 'check'].includes(mode)) {
  console.error('uso: snapshots.mjs <write|check> [directorio] [filtro]');
  process.exit(2);
}
/** Reloj fijo, posterior a cualquier dato de la semilla: los tiempos relativos quedan estables. */
const FROZEN_CLOCK = process.env.SERENITY_SNAPSHOT_CLOCK ?? '2027-01-01T12:00:00Z';
/** Píxeles distintos tolerados por pantalla: el antialias de un glifo cambia un píxel suelto
 *  entre dos renderizados (medido: 1 px en 50 pantallas) y no es un hallazgo. */
const TOLERANCE = Number(process.env.SERENITY_SNAPSHOT_TOLERANCE ?? 4);
/** Diferencia por canal (0-255) por debajo de la cual dos píxeles cuentan como iguales: el
 *  tramado de un degradado cambia un nivel entre dos renderizados y no es un hallazgo. */
const THRESHOLD = Number(process.env.SERENITY_SNAPSHOT_THRESHOLD ?? 8);

const name = (path_) => (path_ === '/' ? 'home' : path_.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-'));
fs.mkdirSync(dir, { recursive: true });

/** Congela lo que haría distintas dos tomas de la misma interfaz. */
async function freeze(page) {
  await page.evaluateOnNewDocument((iso) => {
    const fixed = Date.parse(iso);
    const RealDate = Date;
    class FrozenDate extends RealDate {
      constructor(...args) {
        super(...(args.length ? args : [fixed]));
      }
      static now() {
        return fixed;
      }
    }
    window.Date = FrozenDate;
    const style = document.createElement('style');
    // Sin animaciones ni transiciones, sin cursor de texto, sin barras de
    // desplazamiento y sin avisos flotantes (dependen del momento, no del
    // estilo): todo lo que haría distintas dos tomas de la misma interfaz.
    style.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; scrollbar-width: none !important; }'
      + ' ::-webkit-scrollbar { display: none !important; } .feedback-outlet { visibility: hidden !important; }';
    document.addEventListener('DOMContentLoaded', () => document.head.appendChild(style));
  }, FROZEN_CLOCK);
}

/** Cuenta los píxeles distintos entre dos PNG del mismo tamaño y pinta un diff; distinto tamaño = todo distinto. */
async function pixelDiff(page, beforeFile, afterFile, diffFile) {
  const toDataUrl = (file) => 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
  const result = await page.evaluate(async (a, b, threshold) => {
    const load = (src) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    if (ia.width !== ib.width || ia.height !== ib.height) {
      return { different: Math.max(ia.width * ia.height, ib.width * ib.height), total: ia.width * ia.height, size: `${ia.width}×${ia.height} → ${ib.width}×${ib.height}`, diff: null };
    }
    const draw = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, img.width, img.height); };
    const da = draw(ia); const db = draw(ib);
    const out = new ImageData(ia.width, ia.height);
    let different = 0;
    for (let i = 0; i < da.data.length; i += 4) {
      const same = Math.abs(da.data[i] - db.data[i]) <= threshold && Math.abs(da.data[i + 1] - db.data[i + 1]) <= threshold
        && Math.abs(da.data[i + 2] - db.data[i + 2]) <= threshold;
      if (same) {
        const grey = 200 + Math.round(((da.data[i] + da.data[i + 1] + da.data[i + 2]) / 3) * 0.2);
        out.data[i] = grey; out.data[i + 1] = grey; out.data[i + 2] = grey;
      } else {
        different += 1;
        out.data[i] = 220; out.data[i + 1] = 30; out.data[i + 2] = 30;
      }
      out.data[i + 3] = 255;
    }
    const canvas = document.createElement('canvas'); canvas.width = ia.width; canvas.height = ia.height;
    canvas.getContext('2d').putImageData(out, 0, 0);
    return { different, total: ia.width * ia.height, size: `${ia.width}×${ia.height}`, diff: canvas.toDataURL('image/png') };
  }, toDataUrl(beforeFile), toDataUrl(afterFile), THRESHOLD);
  if (result.diff) {
    fs.writeFileSync(diffFile, Buffer.from(result.diff.split(',')[1], 'base64'));
  }
  return result;
}

const browser = await launch();
let changed = 0;
let missing = 0;
let taken = 0;
try {
  const scratch = mode === 'check' ? fs.mkdtempSync(path.join(dir, '.current-')) : dir;
  for (const [width, height] of VIEWPORTS) {
    const page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await spanish(page);
    await freeze(page);
    await signIn(page, base, api, process.env.SERENITY_USER ?? 'admin', process.env.SERENITY_PASSWORD ?? 'Serenidad2026');
    const routes = PAGES.filter((route) => !(only && !route.includes(only)) && !GUEST_ONLY.includes(route));
    if (mode === 'write' && width === VIEWPORTS[0][0]) {
      // Pasada de calentamiento: visitar un tablón o un hilo lo marca como
      // leído y cambia la portada; la referencia se toma con ese estado ya
      // asentado, para que `check` no lo confunda con un cambio de estilo.
      for (const route of routes) {
        await page.goto(base + route, { waitUntil: 'networkidle0', timeout: 30000 });
      }
    }
    for (const route of routes) {
      const file = `${width}-${name(route)}.png`;
      const target = path.join(scratch, file);
      await page.goto(base + route, { waitUntil: 'networkidle0', timeout: 30000 });
      await new Promise((r) => setTimeout(r, 600));
      await page.screenshot({ path: target, fullPage: true });
      taken += 1;
      if (mode === 'write') {
        console.log(`guardada\t${file}`);
        continue;
      }
      const reference = path.join(dir, file);
      if (!fs.existsSync(reference)) {
        missing += 1;
        console.log(`sin referencia\t${file}`);
        continue;
      }
      if (fs.readFileSync(reference).equals(fs.readFileSync(target))) {
        console.log(`idéntica\t${file}`);
        continue;
      }
      const diffFile = path.join(dir, file.replace(/\.png$/, '.diff.png'));
      const { different, total, size } = await pixelDiff(page, reference, target, diffFile);
      if (different <= TOLERANCE) {
        console.log(`idéntica\t${file}\t(${different} px dentro de la tolerancia)`);
        continue;
      }
      changed += 1;
      const pct = ((different / total) * 100).toFixed(2);
      console.log(`CAMBIÓ\t${file}\t${different} px (${pct} %) ${size}\t${path.relative('.', diffFile)}`);
    }
    await page.close();
  }
  if (mode === 'check') {
    fs.rmSync(scratch, { recursive: true, force: true });
    console.error(`ui-snapshots: ${taken} pantallas, ${changed} cambiada(s), ${missing} sin referencia.`);
    process.exitCode = changed > 0 ? 1 : 0;
  } else {
    console.error(`ui-snapshots: ${taken} referencias en ${dir} (reloj fijo ${FROZEN_CLOCK}).`);
  }
} finally {
  await browser.close();
}
