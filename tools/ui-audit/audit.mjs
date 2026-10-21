// Mide la interfaz real y lista lo que un ojo tarda en ver: botones hermanos
// con alturas o radios distintos, objetivos interactivos de menos de 24 px,
// elementos que desbordan la pantalla, botones y campos sin nombre accesible y
// pistas o errores de campo que el campo no anuncia (`aria-describedby`).
//
//   SERENITY_BASE=http://localhost:4200 SERENITY_API=http://localhost:8080 npm run audit
//
// Salida: TSV (ancho, ruta, regla, contenedor, detalle). Los enlaces de texto
// dentro de párrafos y listas no cuentan como objetivos pequeños. Las rutas de
// invitado (acceso, alta, contraseña olvidada) se miden sin sesión.
import { launch, signIn, spanish, PAGES, GUEST_ONLY, VIEWPORTS } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const user = process.env.SERENITY_USER ?? 'nube_tinta';
const password = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';

function measure() {
  const out = [];
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const label = (el) => el.tagName.toLowerCase()
    + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : '')
    + (el.textContent?.trim() ? ' «' + el.textContent.trim().slice(0, 18) + '»' : '');
  const parents = new Set();
  document.querySelectorAll('button, a.btn, .btn').forEach((b) => visible(b) && parents.add(b.parentElement));
  for (const parent of parents) {
    const kids = [...parent.children].filter((c) => c.matches('button, a.btn, .btn') && visible(c));
    if (kids.length < 2) continue;
    const heights = kids.map((k) => Math.round(k.getBoundingClientRect().height));
    const radii = kids.map((k) => getComputedStyle(k).borderRadius);
    if (Math.max(...heights) - Math.min(...heights) > 2) out.push(['height', label(parent), kids.map((k, i) => label(k) + '=' + heights[i]).join(' | ')]);
    if (new Set(radii).size > 1) out.push(['radius', label(parent), kids.map((k, i) => label(k) + '=' + radii[i]).join(' | ')]);
  }
  document.querySelectorAll('button, a[href]').forEach((b) => {
    if (!visible(b) || b.closest('p, li, td, footer, nav, .breadcrumbs, .tags')) return;
    if (b.tagName === 'A' && !b.classList.contains('btn')) {
      // Un enlace de texto (sin fondo ni borde) dentro de una frase no es un botón: WCAG 2.5.8 lo exime.
      const cs = getComputedStyle(b);
      const plain = cs.borderStyle === 'none' && (cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent');
      if (cs.display === 'inline' || plain) return;
    }
    const r = b.getBoundingClientRect();
    if (r.height < 24 || r.width < 24) out.push(['small', label(b), Math.round(r.width) + 'x' + Math.round(r.height)]);
  });
  if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push(['overflow', 'document', document.documentElement.scrollWidth + '>' + window.innerWidth]);
  const scrolls = (el) => { // dentro de una franja con desplazamiento propio (pestañas, tablas) no es desborde
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === 'auto' || o === 'scroll') return true;
    }
    return false;
  };
  document.querySelectorAll('body *').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (visible(el) && r.right > window.innerWidth + 1 && getComputedStyle(el).position !== 'fixed' && !scrolls(el)) out.push(['overflow', label(el), Math.round(r.right) + '>' + window.innerWidth]);
  });
  document.querySelectorAll('button').forEach((b) => {
    if (visible(b) && !b.textContent.trim() && !b.getAttribute('aria-label') && !b.getAttribute('aria-labelledby') && !b.getAttribute('title')) out.push(['a11y-name', label(b), '']);
  });
  // Un campo necesita nombre propio (etiqueta, aria-label o aria-labelledby): el placeholder se va al escribir.
  const named = (el) => (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || el.closest('label')
    || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
  document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), textarea, select').forEach((el) => {
    if (visible(el) && !named(el)) out.push(['a11y-name', label(el), el.placeholder || '']);
  });
  // La pista o el error que acompaña a un campo se anuncia con él solo si el campo lo apunta con aria-describedby.
  document.querySelectorAll('.form-field .field-hint:not([aria-hidden="true"]), .form-field .field-error').forEach((note) => {
    const controls = [...note.closest('.form-field').querySelectorAll('input:not([type=hidden]), textarea, select')];
    if (controls.length !== 1 || !visible(note)) return;
    const ids = (controls[0].getAttribute('aria-describedby') || '').split(/\s+/);
    if (!note.id || !ids.includes(note.id)) out.push(['a11y-describe', label(controls[0]), note.textContent.trim().slice(0, 40)]);
  });
  return out.slice(0, 60);
}

const browser = await launch();
let findings = 0;
try {
  for (const [width, height] of VIEWPORTS) {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    await spanish(page);
    await signIn(page, base, api, user, password);
    const guest = await browser.newPage(); // sin iniciar sesión: la sesión vive en sessionStorage, por pestaña
    await guest.setViewport({ width, height });
    await spanish(guest);
    for (const path of PAGES) {
      const tab = GUEST_ONLY.includes(path) ? guest : page;
      try {
        await tab.goto(base + path, { waitUntil: 'networkidle0', timeout: 30000 });
      } catch (error) {
        console.log(`${width}\t${path}\tfail\t${error.message.slice(0, 80)}`);
        continue;
      }
      await new Promise((r) => setTimeout(r, 300));
      for (const [rule, where, detail] of await tab.evaluate(measure)) {
        findings += 1;
        console.log(`${width}\t${path}\t${rule}\t${where}\t${detail}`);
      }
    }
    await page.close();
    await guest.close();
  }
} finally {
  await browser.close();
}
console.error(`ui-audit: ${findings} hallazgo(s) en ${PAGES.length} rutas × ${VIEWPORTS.length} anchos.`);
