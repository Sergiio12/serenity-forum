// Contraste de los estados interactivos medido en el navegador: cada control
// visible (botones, enlaces-botón, pestañas, chips, campos) en reposo, con el
// puntero encima y con el foco del teclado, en los dos temas. La política
// estática (`make a11y-check`) mide tokens; esto mide lo que se pinta de
// verdad, con el fondo compuesto que hay debajo de cada control.
//
// Hallazgos (TSV en stdout: ancho, tema, ruta, estado, control, métrica, valor):
//   text          texto por debajo de 4.5:1 (3:1 si es grande: ≥ 24 px, o ≥ 18.66 px en negrita)
//   placeholder   pista visible de un campo por debajo del contraste de texto AA
//   icon          botón solo-icono con el icono por debajo de 3:1
//   field-border  campo cuyo borde no llega a 3:1 frente a su entorno y cuyo fondo
//                 tampoco se distingue (1.4.11: el límite del componente debe verse)
//   focus         al recibir el foco del teclado no cambia ni el contorno ni la sombra
//   static-text   texto que no es un control (párrafos, chips, metadatos) por debajo de AA en reposo
//   clipped       una capa posicionada sale de la pantalla o corta contenido en horizontal
//
// Además de lo que hay en pantalla al cargar, abre las capas que solo existen tras un
// clic (LAYERS: menús de la cabecera, ficha de reacciones, selector, menú del mensaje,
// diálogos de denuncia y aviso, herramientas de moderación) y mide dentro de ellas.
//
// Uso: node states.mjs [filtro]   (SERENITY_USER para la cuenta; SERENITY_STATES_WIDTHS, por defecto 1366,390;
//      SERENITY_STATES_PAGES=/ruta,/otra para medir rutas que no están en la lista fija;
//      SERENITY_STATES_THEMES=light,dark,calm-light,calm-dark para incluir el modo calma)

import { GUEST_ONLY, PAGES, PRIVATE, launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const user = process.env.SERENITY_USER ?? 'nube_tinta';
const password = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';
const filter = process.argv[2];
/** Rutas a medir: las 28 de browser.mjs, o la lista de SERENITY_STATES_PAGES (p. ej. un perfil del equipo). */
const ROUTES = process.env.SERENITY_STATES_PAGES ? process.env.SERENITY_STATES_PAGES.split(',') : PAGES;
/** Temas a medir: light y dark por defecto; calm-light y calm-dark añaden la clase del modo calma. */
const THEMES = (process.env.SERENITY_STATES_THEMES ?? 'light,dark').split(',');
const applyTheme = (t) => {
  const calm = t.startsWith('calm-');
  document.documentElement.setAttribute('data-theme', calm ? t.slice(5) : t);
  document.documentElement.classList.toggle('calm-mode', calm);
};
/** `SERENITY_STATES_WIDTHS=0` deja solo la pasada de reflujo. */
const WIDTHS = (process.env.SERENITY_STATES_WIDTHS ?? '1366,390').split(',').map(Number).filter((w) => w > 0);
/**
 * `SERENITY_STATES_FONT=20` pasa la batería principal con la letra por defecto del navegador a
 * ese tamaño (la de los ajustes, no el zoom): `rem` y las consultas de medios en `em` responden
 * como en el navegador de quien la sube. Por defecto 16.
 */
const FONT = Number(process.env.SERENITY_STATES_FONT ?? 16) || 16;
/** `SERENITY_STATES_HEIGHT=667` mide en una ventana baja (un teléfono pequeño). Por defecto 900. */
const HEIGHT = Number(process.env.SERENITY_STATES_HEIGHT ?? 900) || 900;
/**
 * Pasada final de «reflujo» (WCAG 1.4.10): a 320 px con la letra por defecto, a 390 px con la
 * letra del navegador a 20 px y a 768 px con la letra a 24 px (lo que hace quien sube el tamaño
 * en los ajustes del navegador en vez de usar el zoom), ninguna ruta puede desplazarse en
 * horizontal. La letra se fija en el navegador (`defaultFontSize`), no con un estilo en `<html>`,
 * para que las consultas de medios en `em` respondan como en el navegador de la persona. Solo
 * mira el ancho del documento: tarda minuto y medio. `SERENITY_STATES_REFLOW=0` la desactiva.
 */
const REFLOW = process.env.SERENITY_STATES_REFLOW === '0' ? [] : [[320, 16], [390, 20], [768, 24]];
/**
 * Capas que solo existen tras un clic: ruta, pasos (selector CSS, o «texto=» / «texto^=»
 * para un botón por su rótulo) y el contenedor dentro del que se mide. Se abren una vez
 * por ancho y se miden en los dos temas; ninguna envía nada (abrir y cerrar con Escape).
 */
const LAYERS = [
  { path: '/', steps: ['.bell-btn'], scope: '.bell-dropdown' },
  { path: '/', steps: ['.user-btn'], scope: '.account-menu' },
  { path: '/', steps: ['.nav-toggle'], scope: '.main-nav.open', widths: [390] },
  { path: '/', steps: ['.search-toggle'], scope: '.search-bar', widths: [320, 390, 768] },
  { path: '/c/ansiedad', steps: ['[id^="category-pick-"]'], scope: '.inline-mod-bar', returnTo: '[id^="category-pick-"]' },
  // La ficha de miembro: el clic en el avatar la deja fijada (en táctil no hay hover).
  { path: '/t/4', steps: ['.postbit app-avatar'], scope: '.hover-layer' },
  { path: '/t/4', steps: ['.reactors-btn'], scope: '.reactors-card' },
  { path: '/t/4', steps: ['.picker-btn'], scope: '.picker' },
  { path: '/t/4', steps: ['.post-action[aria-haspopup="menu"]'], scope: '.post-menu', layout: 'compact' },
  // Se denuncia el primer mensaje que lo permita: ni los del equipo ni los propios lo ofrecen.
  { path: '/t/4', steps: ['*.post-action[aria-haspopup="menu"]', 'texto=Denunciar'], scope: '.report-dialog', layout: 'compact' },
  { path: '/t/4', steps: ['*.post-action[aria-haspopup="menu"]', 'texto^=Advertir a'], scope: '.warn-dialog', layout: 'compact' },
  { path: '/t/4', steps: ['*[data-action="report"]'], scope: '.report-dialog', layout: 'expanded' },
  { path: '/t/4', steps: ['*[data-action="warn"]'], scope: '.warn-dialog', layout: 'expanded' },
  { path: '/t/4', steps: ['texto=Prefijo y etiquetas'], scope: '.decorate-dialog' },
  { path: '/t/4', steps: ['#thread-manage'], scope: '.staff-panel', returnTo: '#thread-manage' },
  { path: '/t/4', steps: ['.mod-pick'], scope: '.inline-mod-bar', returnTo: '.mod-pick' },
  { path: '/miembros/nube_tinta', steps: ['.mod-strip-btn'], scope: '.mod-menu:not(.actions-direct)', layout: 'compact' },
  { path: '/miembros/nube_tinta', steps: ['.mod-strip-btn', 'texto=Avisar'], scope: '.warn-dialog', layout: 'compact' },
  { path: '/miembros/nube_tinta', steps: ['texto=Avisar'], scope: '.warn-dialog', layout: 'expanded' },
  // Diálogos que preceden a una acción: medirlos no la ejecuta (Escape cancela; nunca se pulsa Enter).
  { path: '/miembros/nube_tinta', steps: ['.mod-strip-btn', 'texto^=Suspender'], scope: '.ban-dialog', layout: 'compact' },
  { path: '/miembros/nube_tinta', steps: ['texto^=Suspender'], scope: '.ban-dialog', layout: 'expanded' },
  { path: '/miembros/nube_tinta', steps: ['.staff-notes .note-remove'], scope: '.confirm-dialog' },
  { path: '/t/4', steps: ['*.post-action[aria-haspopup="menu"]', 'texto=Eliminar'], scope: '.confirm-dialog', layout: 'compact' },
  { path: '/t/4', steps: ['*[data-action="delete"]'], scope: '.confirm-dialog', layout: 'expanded' },
  // Diálogos de las consolas: la ficha activa muestra «Levantar», la histórica solo «Cerrar».
  // Sin datos se omiten; SERENITY_STATES_BANS_FIXTURE las prueba sin escribir en la API.
  { path: '/moderacion?pestana=sanciones', steps: ['texto=Nueva sanción'], scope: '.ban-dialog' },
  { path: '/moderacion?pestana=sanciones', steps: ['texto=Ficha'], scope: '.ban-detail-dialog' },
  { path: '/moderacion?pestana=sanciones', steps: ['texto=Historial', 'texto=Ficha'], scope: '.ban-detail-dialog' },
  { path: '/admin', steps: ['texto=Permisos'], scope: '.permissions-dialog' },
  // Paneles en línea que sustituyen a su botón (U-59/U-60): se cierran con su «Cancelar»
  // (`close`, buscado dentro del panel o de `closeIn`) y el foco debe volver al botón indicado en
  // `returnTo` (o al disparador, si sigue en la página). Al abrir, el foco tiene que entrar en el
  // panel. «Editar perfil» solo existe en el perfil propio (nube_tinta) y «Editar» en el muro solo
  // para el equipo: con la otra cuenta se omiten.
  { path: '/t/4', steps: ['*.post-action[aria-haspopup="menu"]', 'texto=Editar'], scope: '.edit-area', close: 'texto=Cancelar',
    closeIn: '.post:has(.edit-area)', layout: 'compact' },
  { path: '/t/4', steps: ['*[data-action="edit"]'], scope: '.edit-area', close: 'texto=Cancelar',
    closeIn: '.post:has(.edit-area)', returnTo: '.post-expanded-actions [data-action="edit"]', layout: 'expanded' },
  { path: '/miembros/nube_tinta', steps: ['texto=Editar'], scope: '.wall-edit-area', close: 'texto=Cancelar',
    returnTo: '[id^="wall-edit-"]' },
  { path: '/miembros/nube_tinta', steps: ['texto=Editar perfil'], scope: '.edit-form', close: 'texto=Cancelar', returnTo: '#edit-profile' },
  { path: '/admin?pestana=estructura', steps: ['*texto=Editar'], scope: '.edit-panel', close: 'texto=Cancelar',
    returnTo: '[id^="edit-forum-"]' },
  { path: '/admin?pestana=etiquetas', steps: ['*texto=Renombrar'], scope: '.managed-tag-rename-form', close: 'texto=Cancelar',
    returnTo: '[id^="rename-"]' },
  { path: '/admin?pestana=etiquetas', steps: ['*texto^=Añadir sinónimo'], scope: '.managed-tag-alias-form', close: 'texto=Cancelar',
    returnTo: '[id^="alias-"]' },
];
/** Cualquier capa abierta de la lista: si queda algo tras cerrar, se recarga la página. */
const ANY_LAYER = [...new Set(LAYERS.map((l) => l.scope))].join(', ');
/** Controles distintos medidos por pantalla: un estilo se mide una vez (misma firma), no cien. */
const MAX_PER_PAGE = 40;

const CONTROLS = 'button, a.btn, .btn, [role="tab"], [role="menuitem"], '
  // Casillas, radios y deslizadores los pinta el navegador (accent-color): no se miden.
  + 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]), '
  + 'textarea, select, .chip, .tag-chip';
/** Para «cubierto» y tamaño de objetivo cuentan también los enlaces sueltos, no solo los botones. */
const TARGETS = `a[href], ${CONTROLS}`;

/** Corre dentro de la página una vez por carga: deja en window.__sc la aritmética de color. */
function installHelpers() {
  const parse = (c) => {
    // color-mix() devuelve color(srgb r g b [/ a]) con componentes 0..1.
    if (c.startsWith('color(srgb')) {
      const m = (c.match(/[\d.]+/g) || []).map(Number);
      return [m[0] * 255, m[1] * 255, m[2] * 255, m.length > 3 ? m[3] : 1];
    }
    const m = (c.match(/[\d.]+/g) || []).map(Number);
    if (m.length < 3) return [0, 0, 0, 0];
    return m.length === 3 ? [...m, 1] : [m[0], m[1], m[2], m[3]];
  };
  const lum = ([r, g, b]) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const blend = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
  const ratio = (a, b) => { const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x); return (l1 + 0.05) / (l2 + 0.05); };
  const surfaceBehind = (node) => {
    // Composición de abajo arriba de los fondos de los ancestros; el lienzo es el último recurso.
    const layers = [];
    for (let p = node; p; p = p.parentElement) {
      const c = parse(getComputedStyle(p).backgroundColor);
      if (c[3] > 0) layers.unshift(c);
      if (c[3] === 1) break;
    }
    let out = parse(getComputedStyle(document.documentElement).backgroundColor);
    if (out[3] === 0) out = [255, 255, 255, 1];
    for (const c of layers) out = blend(c, out);
    return out;
  };
  /** Fondo efectivo de un elemento para su texto: su color, o la parada peor de su degradado. */
  const backgroundOf = (el, cs, fg) => {
    const behind = surfaceBehind(el.parentElement);
    const own = parse(cs.backgroundColor);
    let bg = own[3] === 0 ? behind : blend(own, behind);
    const stops = cs.backgroundImage === 'none' ? [] : (cs.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(parse);
    if (stops.length > 0) {
      const fgSolid = fg[3] < 1 ? blend(fg, bg) : fg;
      bg = stops.map((c) => (c[3] < 1 ? blend(c, bg) : c)).sort((a, b) => ratio(fgSolid, a) - ratio(fgSolid, b))[0];
    }
    return { bg, behind };
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0';
  };
  window.__sc = { parse, lum, blend, ratio, surfaceBehind, backgroundOf, visible };
}

/** Corre dentro de la página: mide un control en su estado actual. */
function measureInPage(index) {
  const { parse, blend, ratio, backgroundOf } = window.__sc;
  const el = window.__serenityControls[index];
  const cs = getComputedStyle(el);
  const fg = parse(cs.color);
  const { bg, behind } = backgroundOf(el, cs, fg);
  const text = (el.value && el.tagName !== 'BUTTON' ? '' : el.textContent || '').trim();
  // Si todo el texto vive en un hijo con fondo propio (una pastilla sobre un degradado), el texto se
  // mide contra esa pastilla compuesta sobre el fondo del control, con el color del hijo.
  const pill = text ? [...el.children].find((k) => k.textContent.trim() === text) : null;
  const pillCs = pill ? getComputedStyle(pill) : null;
  const pillBg = pillCs ? parse(pillCs.backgroundColor) : [0, 0, 0, 0];
  const textFg = pillBg[3] > 0 ? parse(pillCs.color) : fg;
  const textBg = pillBg[3] > 0 ? (pillBg[3] < 1 ? blend(pillBg, bg) : pillBg) : bg;
  const size = parseFloat(cs.fontSize);
  const bold = parseInt(cs.fontWeight, 10) >= 700;
  const large = size >= 24 || (size >= 18.66 && bold);
  const svg = el.querySelector('svg');
  const icon = svg ? parse(getComputedStyle(svg).color) : null;
  // Un icono puede vivir sobre un fondo propio (p. ej. la perilla blanca de un
  // interruptor); se contrasta con ese fondo compuesto, no con el de su botón.
  const iconBg = svg && icon ? backgroundOf(svg, getComputedStyle(svg), icon).bg : bg;
  const border = parse(cs.borderTopColor);
  const hasBorder = cs.borderTopStyle !== 'none' && parseFloat(cs.borderTopWidth) > 0 && border[3] > 0;
  let placeholder = null, placeholderLarge = false;
  if (el.matches('input:placeholder-shown, textarea:placeholder-shown')) {
    const hint = getComputedStyle(el, '::placeholder'), color = parse(hint.color);
    color[3] *= Number(hint.opacity);
    const hintBg = backgroundOf(el, cs, color).bg;
    placeholder = ratio(color[3] < 1 ? blend(color, hintBg) : color, hintBg);
    const hintSize = parseFloat(hint.fontSize);
    placeholderLarge = hintSize >= 24 || (hintSize >= 18.66 && parseInt(hint.fontWeight, 10) >= 700);
  }
  return {
    text: text ? ratio(textFg[3] < 1 ? blend(textFg, textBg) : textFg, textBg) : null,
    large, placeholder, placeholderLarge,
    icon: !text && icon ? ratio(icon[3] < 1 ? blend(icon, iconBg) : icon, iconBg) : null,
    border: hasBorder ? ratio(border[3] < 1 ? blend(border, behind) : border, behind) : null,
    surface: ratio(bg, behind),
    outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? `${cs.outlineColor} ${cs.outlineWidth}` : '',
    shadow: cs.boxShadow === 'none' ? '' : cs.boxShadow,
    field: /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName),
    disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',
  };
}

/**
 * Corre dentro de la página: contraste en reposo de TODO el texto visible que no sea un
 * control (esos se miden aparte, con sus estados). Un resultado por firma de estilo.
 */
function auditTextInPage(controls, root) {
  const { parse, blend, ratio, backgroundOf, visible } = window.__sc;
  const out = [];
  const seen = new Set();
  const scope = root ? document.querySelector(root) : document.body;
  if (!scope) return out;
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeValue.trim().length > 1 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || el.closest(`${controls}, script, style, [aria-hidden="true"], .feedback-outlet, .skip-link`)) continue;
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const key = `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}|${cs.color}|${cs.fontSize}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const fg = parse(cs.color);
    const { bg } = backgroundOf(el, cs, fg);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
    const value = ratio(fg[3] < 1 ? blend(fg, bg) : fg, bg);
    const floor = large ? 3 : 4.5;
    if (value < floor) out.push({ label: `${key.split('|')[0]} «${n.nodeValue.trim().slice(0, 18)}»`, value, floor });
  }
  return out;
}

/** Detecta popovers cortados por los lados, incluso si el centro de sus botones sigue visible. */
function clippedLayerInPage(root) {
  const el = document.querySelector(root);
  if (!el) return [];
  const css = getComputedStyle(el);
  if (css.position !== 'fixed' && css.position !== 'absolute') return [];
  const box = el.getBoundingClientRect();
  const out = [];
  if (box.left < -1 || box.right > innerWidth + 1) {
    out.push(`el panel sale de la pantalla (${Math.round(box.left)}–${Math.round(box.right)} de ${innerWidth} px)`);
  }
  const excess = el.scrollWidth - el.clientWidth;
  if (excess > 1 && !/auto|scroll/.test(css.overflowX)) {
    out.push(`el contenido queda cortado ${excess} px en horizontal`);
  }
  return out;
}

/**
 * Corre dentro de la página: todos los controles visibles del ámbito (sin agrupar por firma)
 * cuyo centro no recibe el clic. Vale el propio control, un descendiente o un ancestro (el centro
 * cae en un hueco propio); si no, se anota quién lo tapa: un menú bajo la tarjeta siguiente, una
 * barra fija encima de un botón… Se mide una sola vez por página y capa: no depende del tema.
 */
function coveredInPage(selector, root) {
  const out = [];
  const scoped = root ? selector.split(',').map((part) => `${root} ${part.trim()}`).join(', ') : selector;
  const name = (el) => {
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '';
    return el.tagName.toLowerCase() + (cls ? '.' + cls : '');
  };
  for (const el of document.querySelectorAll(scoped)) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.opacity === '0' || cs.pointerEvents === 'none') continue;
    if (el.closest('[aria-hidden="true"], .feedback-outlet, .skip-link')) continue;
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const box = el.getBoundingClientRect();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    // Si ni desplazando llega a la pantalla (capa fija más alta que la ventana), no se puede pulsar.
    if (cy < 0 || cy > innerHeight || cx < 0 || cx > innerWidth) {
      out.push({ label: `${name(el)} «${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 18)}»`, by: 'la pantalla: queda fuera y no hay desplazamiento que lo traiga' });
      continue;
    }
    const hit = document.elementFromPoint(cx, cy);
    if (!hit || hit === el || el.contains(hit) || hit.contains(el)) continue;
    out.push({ label: `${name(el)} «${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 18)}»`, by: name(hit) });
  }
  return out;
}

/**
 * Corre dentro de la página: objetivos táctiles menores de 24×24 px cuyo círculo de 24 px
 * (centrado) toca otro objetivo (WCAG 2.5.8: el tamaño o la separación). Un enlace dentro de
 * un párrafo está exento (texto en línea). Se mide a lo ancho de móvil, con cada control
 * centrado en pantalla para que las barras fijas no se cuelen en la medida.
 */
function smallTargetsInPage(selector, root) {
  const out = [];
  const targets = 'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"]';
  const scoped = root ? selector.split(',').map((part) => `${root} ${part.trim()}`).join(', ') : selector;
  for (const el of document.querySelectorAll(scoped)) {
    const cs = getComputedStyle(el);
    let r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.opacity === '0' || cs.pointerEvents === 'none') continue;
    if (r.width >= 24 && r.height >= 24) continue;
    if (el.closest('[aria-hidden="true"], .feedback-outlet, .skip-link')) continue;
    // Enlace dentro de una frase (hay texto corrido junto a él): su tamaño lo fija la línea.
    const inSentence = [...el.parentElement.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (cs.display === 'inline' && el.tagName === 'A' && (inSentence || el.closest('p, dd, .rich-text'))) continue;
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    r = el.getBoundingClientRect();
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    const other = [[cx - 12, cy], [cx + 12, cy], [cx, cy - 12], [cx, cy + 12]]
      .map(([x, y]) => document.elementFromPoint(x, y)?.closest(targets))
      .find((hit) => hit && hit !== el && !el.contains(hit) && !hit.contains(el));
    if (!other) continue;
    const name = (n) => n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(/\s+/)[0] : '');
    out.push({ label: `${name(el)} «${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 18)}»`,
      value: `${Math.round(r.width)}×${Math.round(r.height)} px y a menos de 12 px de ${name(other)}` });
  }
  return out;
}

/** Corre dentro de la página: localiza los controles visibles, uno por firma. */
function collectInPage(selector, max, root) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0';
  };
  const signature = (el) => {
    const host = el.closest('[class*="component"], app-root > *, [ng-version] > *');
    const classes = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter((c) => !/^(ng-|cdk-|mat-|active|open|is-)/.test(c)).slice(0, 3).join('.') : '';
    const kind = el.tagName === 'INPUT' ? `input[${el.type}]` : el.tagName.toLowerCase();
    const hint = el.matches('input:placeholder-shown, textarea:placeholder-shown') ? '[placeholder]' : '';
    return `${host ? host.tagName.toLowerCase() + ' ' : ''}${kind}${hint}${classes ? '.' + classes : ''}`;
  };
  const seen = new Map();
  const scoped = root ? selector.split(',').map((part) => `${root} ${part.trim()}`).join(', ') : selector;
  for (const el of document.querySelectorAll(scoped)) {
    if (!visible(el) || el.closest('[aria-hidden="true"], .feedback-outlet, .skip-link')) continue;
    const key = signature(el);
    if (!seen.has(key)) seen.set(key, el);
    if (seen.size >= max) break;
  }
  window.__serenityControls = [...seen.values()];
  return [...seen.entries()].map(([key, el]) => ({ key, text: (el.textContent || '').trim().slice(0, 18) }));
}

/**
 * Localiza el objetivo de un paso de LAYERS: selector CSS o «texto=» / «texto^=» de un botón
 * visible; un sufijo «@n» elige la n-ésima coincidencia visible (1 por defecto). Devuelve el
 * elemento (o null) y cuántas coincidencias visibles hay.
 */
async function locate(tab, step, within = null) {
  const [spec, nth] = step.split('@');
  const handle = await tab.evaluateHandle((selector, index, scope) => {
    const root = scope ? document.querySelector(scope) : document;
    if (!root) return { el: null, count: 0 };
    const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    let matches;
    if (selector.startsWith('texto=') || selector.startsWith('texto^=')) {
      const prefix = selector.startsWith('texto^=');
      const wanted = selector.slice(prefix ? 7 : 6);
      matches = [...root.querySelectorAll('button, a')].filter((el) => {
        const t = (el.textContent || '').trim();
        return visible(el) && (prefix ? t.startsWith(wanted) : t === wanted);
      });
    } else {
      matches = [...root.querySelectorAll(selector)].filter(visible);
    }
    return { el: matches[index - 1] ?? null, count: matches.length };
  }, spec, Number(nth ?? 1), within);
  const el = (await handle.getProperty('el')).asElement();
  const count = await (await handle.getProperty('count')).jsonValue();
  await handle.dispose();
  return { el, count };
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Pulsa el objetivo de un paso y devuelve su manejador (quien llama lo libera), o null. */
async function clickStep(tab, step) {
  const { el } = await locate(tab, step);
  if (!el) return null;
  await el.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  await el.click();
  await pause(150);
  return el;
}

/**
 * Abre una capa siguiendo sus pasos. Un paso con prefijo «*» prueba cada coincidencia
 * visible hasta que el paso siguiente (o el contenedor final) aparece: sirve para «el menú
 * del primer mensaje que se pueda denunciar», que depende de quién mira.
 */
async function openLayer(tab, layer) {
  const triggers = [];
  const fail = async () => { for (const t of triggers) await t.dispose(); return null; };
  for (let k = 0; k < layer.steps.length; k++) {
    const step = layer.steps[k];
    const next = layer.steps[k + 1];
    const reached = async () => (next ? (await locate(tab, next)).el !== null : (await tab.$(layer.scope)) !== null);
    if (!step.startsWith('*')) {
      const el = await clickStep(tab, step);
      if (!el) return fail();
      triggers.push(el);
      continue;
    }
    const { count } = await locate(tab, step.slice(1));
    let ok = false;
    for (let n = 1; n <= count && !ok; n++) {
      const el = await clickStep(tab, `${step.slice(1)}@${n}`);
      ok = await reached();
      if (ok) triggers.push(el);
      else { await el?.dispose(); await tab.keyboard.press('Escape'); await pause(100); }
    }
    if (!ok) return fail();
  }
  if ((await tab.$(layer.scope)) === null) return fail();
  return triggers;
}

/** Dónde está el foco, para el informe: etiqueta y primera clase, o «nada». */
const focusWhere = (tab) => tab.evaluate(() => {
  const a = document.activeElement;
  return a ? a.tagName.toLowerCase() + (a.className && typeof a.className === 'string' ? '.' + a.className.trim().split(/\s+/)[0] : '') : 'nada';
});

/**
 * Al abrir un diálogo o un panel en línea el foco debe entrar en él (`focus-enter`); los menús
 * y popovers abiertos con el ratón pueden dejarlo en su botón, así que no se les exige.
 */
async function auditFocusEnter(tab, layer, report) {
  const expects = layer.close !== undefined
    || await tab.$eval(layer.scope, (el) => /dialog/.test(el.getAttribute('role') ?? ''));
  if (!expects) return;
  const entered = await tab.evaluate((scope) => document.querySelector(scope)?.contains(document.activeElement) ?? false, layer.scope);
  if (!entered) report('focus', 'focus-enter', `al abrir el foco queda en ${await focusWhere(tab)}`);
}

/**
 * Teclado de la capa abierta: en un modal (`aria-modal="true"`) Tab no sale de él; Escape la
 * cierra en todos los casos (o su botón `close`, en los paneles en línea) y el foco vuelve al
 * botón que la abrió (si ese botón ya no existe —una opción de menú—, al botón del paso anterior;
 * o al selector `returnTo`). WCAG 2.1.2, 2.4.3; APG «dialog» y «menu».
 */
async function auditKeyboard(tab, width, path, layer, triggers, report) {
  const modal = await tab.$eval(layer.scope, (el) => el.getAttribute('aria-modal') === 'true');
  const inside = () => tab.evaluate((scope) => document.querySelector(scope)?.contains(document.activeElement) ?? false, layer.scope);
  await tab.evaluate((scope) => {
    const first = document.querySelector(scope)?.querySelector('button, a[href], input, select, textarea, [tabindex="-1"]');
    first?.focus({ preventScroll: true });
  }, layer.scope);
  if (modal) {
    let out = 0;
    for (let i = 0; i < 12; i++) {
      await tab.keyboard.press('Tab');
      if (!(await inside())) out++;
    }
    if (out) report('focus', 'tab-trap', `Tab salió del modal ${out}/12 veces`);
    await tab.evaluate((scope) => {
      document.querySelector(scope)?.querySelector('button, a[href], input, select, textarea')?.focus({ preventScroll: true });
    }, layer.scope);
  }
  const how = layer.close ? `«${layer.close.replace(/^texto\^?=/, '')}»` : 'Escape';
  if (layer.close) {
    const { el } = await locate(tab, layer.close, layer.closeIn ?? layer.scope);
    if (!el) {
      report('focus', 'close', `el panel no tiene el botón ${how}`);
      return;
    }
    await el.focus();
    await el.click();
    await el.dispose();
  } else {
    await tab.keyboard.press('Escape');
  }
  await pause(200);
  if ((await tab.$(layer.scope)) !== null) {
    report('focus', 'escape', `${how} no cierra la capa`);
    return;
  }
  if (layer.returnTo) {
    const back = await tab.evaluate((selector) => {
      const a = document.activeElement;
      return a !== null && a !== document.body && a.closest(selector) !== null;
    }, layer.returnTo);
    if (!back) report('focus', 'focus-return', `tras ${how} el foco queda en ${await focusWhere(tab)} (se esperaba ${layer.returnTo})`);
    return;
  }
  let expected = null;
  for (let k = triggers.length - 1; k >= 0 && expected === null; k--) {
    if (await triggers[k].evaluate((el) => el.isConnected)) expected = triggers[k];
  }
  // Vale el propio disparador o, si no es enfocable (un avatar), el enlace o botón que lo acompaña.
  const returned = expected ? await tab.evaluate((el) => {
    const a = document.activeElement;
    if (a === el) return true;
    const focusable = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
    if (el.matches(focusable)) return false;
    return a !== null && a !== document.body && (el.contains(a) || (el.parentElement?.contains(a) ?? false));
  }, expected) : false;
  if (!returned) report('focus', 'focus-return', `tras ${how} el foco queda en ${await focusWhere(tab)}`);
}

/**
 * Foco no oculto (WCAG 2.4.11): recorre la página con Tab y señala el control que, al recibir el
 * foco, queda bajo la cabecera pegajosa o bajo la barra inferior del móvil (el navegador solo
 * desplaza lo justo para que asome; `scroll-padding` en `html` reserva esas franjas). Un control
 * más alto que el hueco libre no puede caber entero y se exime, igual que las áreas de texto (el
 * navegador trae a la vista el cursor, no la caja). Solo a lo ancho de móvil.
 */
/**
 * Esquema de títulos de la página (WCAG 1.3.1, 2.4.6): un solo h1, que debe ir
 * primero, y ningún salto de nivel hacia abajo (h2 → h4). Solo mira los títulos
 * visibles; el pie cuenta, porque el lector lo lista con los demás.
 */
function outlineInPage() {
  const visible = (h) => h.offsetParent !== null || getComputedStyle(h).position === 'fixed';
  const heads = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(visible)
    .map((h) => ({ level: Number(h.tagName[1]), text: h.textContent.replace(/\s+/g, ' ').trim().slice(0, 40) }));
  const findings = [];
  const h1 = heads.filter((h) => h.level === 1).length;
  if (h1 !== 1) findings.push(`${h1} h1`);
  if (heads.length > 0 && heads[0].level !== 1) findings.push(`empieza por h${heads[0].level} «${heads[0].text}»`);
  let previous = 0;
  for (const h of heads) {
    if (previous !== 0 && h.level > previous + 1) findings.push(`salto h${previous} → h${h.level} «${h.text}»`);
    previous = h.level;
  }
  return findings;
}

async function auditOutline(tab, width, path, counters) {
  for (const finding of await tab.evaluate(outlineInPage)) {
    counters.findings++;
    console.log(`${width}\t-\t${path}\trest\t-\toutline\t${finding}`);
  }
}

async function auditFocusObscured(tab, width, path, counters) {
  const count = await tab.evaluate(() => [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex="0"]')]
    .filter((e) => e.getClientRects().length && !e.closest('.site-header, .mobile-dock, .skip-link, .staff-bar')).length);
  await tab.evaluate(() => window.scrollTo(0, 0));
  const seen = new Set();
  for (let i = 0; i < Math.min(count + 12, 80); i++) {
    await tab.keyboard.press('Tab');
    const hit = await tab.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body || a.closest('.site-header, .mobile-dock, .skip-link, .staff-bar')) return null;
      // En un área de texto el navegador trae a la vista el cursor (las primeras líneas), no la caja.
      if (a.tagName === 'TEXTAREA' || a.isContentEditable) return null;
      const b = a.getBoundingClientRect();
      const header = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
      const dock = document.querySelector('.mobile-dock');
      const dockTop = dock && getComputedStyle(dock).display !== 'none' && dock.getBoundingClientRect().top < innerHeight
        ? dock.getBoundingClientRect().top : innerHeight;
      if (b.height > dockTop - header - 16) return null;
      if (b.top >= header - 1 && b.bottom <= dockTop + 1) return null;
      const cls = typeof a.className === 'string' && a.className ? '.' + a.className.trim().split(/\s+/)[0] : '';
      return `${a.tagName.toLowerCase()}${cls} «${(a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 18)}»: ${b.top < header ? 'bajo la cabecera' : 'bajo la barra inferior'} (${Math.round(b.top)}–${Math.round(b.bottom)} px)`;
    });
    if (hit && !seen.has(hit)) {
      seen.add(hit);
      counters.findings++;
      console.log(`${width}\t-\t${path}\tfocus\t${hit.split(':')[0]}\tfocus-obscured\t${hit.split(': ')[1]}`);
    }
  }
  await tab.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
}

/** Mide todos los controles (o los de `root`) de la pestaña en los dos temas. */
async function auditControls(tab, width, path, root, counters) {
  const where = root ? `${path} ${root}` : path;
  for (const theme of THEMES) {
    await tab.evaluate(applyTheme, theme);
    for (const t of await tab.evaluate(auditTextInPage, CONTROLS, root ?? null)) {
      counters.findings++;
      console.log(`${width}\t${theme}\t${where}\trest\t${t.label}\tstatic-text\t${t.value.toFixed(2)}:1 (suelo ${t.floor})`);
    }
    if (theme === THEMES[0]) {
      if (root) {
        for (const detail of await tab.evaluate(clippedLayerInPage, root)) {
          counters.findings++;
          console.log(`${width}\t${theme}\t${where}\trest\t${root}\tclipped\t${detail}`);
        }
      }
      for (const c of await tab.evaluate(coveredInPage, TARGETS, root ?? null)) {
        counters.findings++;
        console.log(`${width}\t${theme}\t${where}\trest\t${c.label}\tcovered\tel centro lo tapa ${c.by}`);
      }
      if (width <= 480) {
        for (const t of await tab.evaluate(smallTargetsInPage, TARGETS, root ?? null)) {
          counters.findings++;
          console.log(`${width}\t${theme}\t${where}\trest\t${t.label}\ttarget-size\t${t.value}`);
        }
      }
    }
    const controls = await tab.evaluate(collectInPage, CONTROLS, MAX_PER_PAGE, root ?? null);
    for (let i = 0; i < controls.length; i++) {
      const label = `${controls[i].key}${controls[i].text ? ' «' + controls[i].text + '»' : ''}`;
      const report = (state, metric, value) => {
        counters.findings++;
        console.log(`${width}\t${theme}\t${where}\t${state}\t${label}\t${metric}\t${value}`);
      };
      // Un diálogo recién abierto ya tiene el foco en su primer campo: el reposo se mide sin él.
      await tab.evaluate(() => document.activeElement?.blur?.());
      const rest = await tab.evaluate(measureInPage, i);
      if (rest.disabled) continue;
      counters.measured++;
      const states = [['rest', rest]];
      const handle = await tab.evaluateHandle((n) => window.__serenityControls[n], i);
      try {
        await handle.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
        await handle.hover();
        states.push(['hover', await tab.evaluate(measureInPage, i)]);
        await tab.mouse.move(2, 2);
        await tab.keyboard.press('Shift');
        await handle.evaluate((el) => el.focus({ preventScroll: true }));
        states.push(['focus', await tab.evaluate(measureInPage, i)]);
        await handle.evaluate((el) => el.blur());
      } catch {
        // Un control que se va al pasarle el puntero (menús) se mide solo en reposo.
      } finally {
        await handle.dispose();
      }
      for (const [state, m] of states) {
        const floor = m.large ? 3 : 4.5;
        if (m.text !== null && m.text < floor) report(state, 'text', `${m.text.toFixed(2)}:1 (suelo ${floor})`);
        const hintFloor = m.placeholderLarge ? 3 : 4.5;
        if (m.placeholder !== null) {
          if (!Number.isFinite(m.placeholder)) {
            report(state, 'placeholder', 'no se pudo calcular el contraste');
          } else {
            const samples = m.placeholderLarge ? counters.placeholderLarge : counters.placeholderNormal;
            samples.count++;
            samples.minimum = Math.min(samples.minimum, m.placeholder);
            if (m.placeholder < hintFloor) report(state, 'placeholder', `${m.placeholder.toFixed(2)}:1 (suelo ${hintFloor})`);
          }
        }
        if (m.icon !== null && m.icon < 3) report(state, 'icon', `${m.icon.toFixed(2)}:1 (suelo 3)`);
        if (m.field && state !== 'hover' && (m.border === null || m.border < 3) && m.surface < 1.5) {
          report(state, 'field-border', `borde ${m.border === null ? '—' : m.border.toFixed(2) + ':1'}, fondo ${m.surface.toFixed(2)}:1`);
        }
      }
      const focus = states.find(([s]) => s === 'focus')?.[1];
      if (focus && focus.outline === rest.outline && focus.shadow === rest.shadow && focus.border === rest.border) {
        report('focus', 'focus', 'sin cambio de contorno, sombra ni borde');
      }
    }
  }
}

/* Sin transiciones y con las animaciones ya acabadas: duración 0 en vez de `animation: none`
   para que lo que deja `animation-fill-mode` (p. ej. un transform que crea contexto de
   apilamiento y tapa un menú) siga ahí y la prueba de «cubierto» lo vea. */
const FREEZE = '*, *::before, *::after { transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; }';

/** Optional deterministic fixtures; block every write, including background activity. */
async function installAuditFixtures(page) {
  const notes = process.env.SERENITY_STATES_STAFF_NOTES_FIXTURE === '1';
  const bans = process.env.SERENITY_STATES_BANS_FIXTURE === '1';
  if (!notes && !bans && process.env.SERENITY_STATES_PROFILE_POINTS_FIXTURE !== '1') return;
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = new URL(request.url()), { pathname } = url;
    if (notes && request.method() === 'GET' && pathname === '/api/moderation/users/nube_tinta/notes') {
      void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify([{
        id: 9101, authorUsername: user, note: 'Nota de prueba para comprobar la legibilidad.', createdAt: '2026-10-01T10:00:00Z',
      }]) }).catch(() => {});
    } else if (bans && request.method() === 'GET' && pathname === '/api/moderation/bans') {
      const history = url.searchParams.get('filter') === 'history';
      const item = { id: 9102, username: 'persona_de_prueba', issuedByUsername: 'EquipoSerenidad',
        reason: 'Motivo de ejemplo para revisar una sanción y la legibilidad de su ficha detallada.',
        createdAt: '2026-10-01T10:00:00Z', expiresAt: null, remainingSeconds: -1,
        liftedAt: history ? '2026-10-02T10:00:00Z' : null, liftedByUsername: history ? 'EquipoSerenidad' : null,
        liftNote: history ? 'Revisión concluida.' : null };
      const body = { items: [item], page: 0, size: 15, totalElements: 1, totalPages: 1 };
      void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
    } else if (pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
      void request.respond({ status: 503, contentType: 'application/json', body: '{}' }).catch(() => {});
    } else { void request.continue().catch(() => {}); }
  });
}

/** Render the warning-points error without sending a moderation mutation. */
async function showPointsFailure(page, route) {
  if (process.env.SERENITY_STATES_PROFILE_POINTS_FIXTURE !== '1' || route !== '/miembros/nube_tinta') return;
  await page.waitForSelector('.profile-warning-points');
  await page.evaluate(() => window.ng.getComponent(document.querySelector('app-profile')).warningPointsFailed.set(true));
  await page.waitForSelector('.profile-points-retry');
}

const counters = {
  findings: 0, measured: 0, layers: 0,
  placeholderNormal: { count: 0, minimum: Infinity }, placeholderLarge: { count: 0, minimum: Infinity },
};
for (const width of WIDTHS) {
  const browser = await launch({ width, height: HEIGHT }, { defaultFontSize: FONT });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width, height: HEIGHT, deviceScaleFactor: 1 });
    await spanish(page);
    const anonymous = await browser.newPage();
    await anonymous.setViewport({ width, height: HEIGHT, deviceScaleFactor: 1 });
    await spanish(anonymous);
    await signIn(page, base, api, user, password);
    await installAuditFixtures(page);
    for (const path of ROUTES) {
      if (filter && !path.includes(filter)) continue;
      const tab = GUEST_ONLY.includes(path) ? anonymous : page;
      try {
        await tab.goto(base + path, { waitUntil: 'networkidle0', timeout: 30000 });
      } catch (error) {
        // Un flujo SSE que sigue abierto tras cargar impide la red ociosa; vale con la página pintada.
        const painted = await tab.$('main').catch(() => null);
        if (!painted) {
          console.log(`${width}\t-\t${path}\tfail\t-\t-\t${error.message.slice(0, 80)}`);
          continue;
        }
      }
      await tab.addStyleTag({ content: FREEZE });
      await tab.evaluate(installHelpers);
      await showPointsFailure(tab, path);
      await auditControls(tab, width, path, null, counters);
      if (width === WIDTHS[0]) await auditOutline(tab, width, path, counters);
      if (width <= 480) await auditFocusObscured(tab, width, path, counters);
      const expandedActions = await tab.evaluate(() => matchMedia('(min-width: 60em)').matches);
      for (const layer of LAYERS.filter((l) => l.path === path && (!l.widths || l.widths.includes(width))
        && (!l.layout || l.layout === (expandedActions ? 'expanded' : 'compact')))) {
        // La capa anterior se cerró con Escape o con su «Cancelar»; si algo quedó abierto se recarga la página.
        if (await tab.$(`[role="dialog"], [role="alertdialog"], [role="menu"], ${ANY_LAYER}`) !== null) {
          try {
            await tab.goto(base + path, { waitUntil: 'networkidle2', timeout: 30000 });
          } catch {
            // Con un flujo SSE abierto la red nunca queda ociosa del todo; se sigue con lo cargado.
          }
          await tab.addStyleTag({ content: FREEZE });
          await tab.evaluate(installHelpers);
        }
        const triggers = await openLayer(tab, layer);
        if (!triggers) {
          console.log(`${width}\t-\t${path}\tlayer\t${layer.scope}\tskip\tno se pudo abrir (${layer.steps.join(' → ')})`);
          continue;
        }
        counters.layers++;
        const report = (state, metric, value) => {
          counters.findings++;
          console.log(`${width}\t-\t${path} ${layer.scope}\t${state}\t${layer.scope}\t${metric}\t${value}`);
        };
        await auditFocusEnter(tab, layer, report);
        await auditControls(tab, width, path, layer.scope, counters);
        await auditKeyboard(tab, width, path, layer, triggers, report);
        for (const t of triggers) await t.dispose();
      }
    }
  } finally {
    await browser.close();
  }
}
for (const [width, fontSize] of REFLOW) {
  const browser = await launch({ width, height: 800 }, { defaultFontSize: fontSize });
  try {
    const page = await browser.newPage();
    await spanish(page);
    const anonymous = await browser.newPage();
    await spanish(anonymous);
    for (const tab of [page, anonymous]) await tab.setViewport({ width, height: 800, deviceScaleFactor: 1 });
    await signIn(page, base, api, user, password);
    await installAuditFixtures(page);
    {
      const rootFont = `${fontSize}px`;
      for (const path of ROUTES) {
        if (filter && !path.includes(filter)) continue;
        const isPrivate = PRIVATE.some((route) => path === route || path.startsWith(route + '?') || path.startsWith(route + '/'));
        const tabs = GUEST_ONLY.includes(path) ? [[anonymous, 'invitado']]
          : [[page, 'sesión'], ...(!isPrivate ? [[anonymous, 'invitado']] : [])];
        for (const [tab, viewer] of tabs) {
          await tab.goto(base + path, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
          await pause(250);
          const excess = await tab.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          if (excess <= 1) continue;
          counters.findings++;
          // El culpable: el elemento más externo que asoma por la derecha.
          const culprit = await tab.evaluate(() => {
            const W = document.documentElement.clientWidth;
            const name = (el) => el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/)[0] : '');
            // Lo que asoma dentro de una tira con desplazamiento propio no empuja la página.
            const inStrip = (el) => {
              for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
                if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) return true;
              }
              return false;
            };
            for (const el of document.querySelectorAll('body *')) {
              const r = el.getBoundingClientRect();
              const parent = el.parentElement;
              if (r.right > W + 1 && r.width > 0 && !inStrip(el) && !(parent && parent !== document.body && parent.getBoundingClientRect().right > W + 1)) {
                return `${name(el)}${parent ? ' en ' + name(parent) : ''}`;
              }
            }
            return '?';
          });
          console.log(`${width}\tletra ${rootFont}\t${path} (${viewer})\trest\t-\treflow\tla página se desplaza ${excess} px en horizontal (${culprit})`);
        }
      }
    }
  } finally {
    await browser.close();
  }
}
const placeholderSummary = (samples, label) => samples.count
  ? `${samples.count} ${label}, mínimo ${samples.minimum.toFixed(2)}:1`
  : `0 ${label}`;
console.error(`ui-states: ${counters.findings} hallazgo(s) en ${counters.measured} controles medidos `
  + `(${counters.layers} capas abiertas, ${THEMES.length} temas, ${WIDTHS.join('/')} px, alto ${HEIGHT} px, letra ${FONT} px`
  + `${REFLOW.length ? ', reflujo ' + REFLOW.map(([w, f]) => `${w} px/letra ${f} px`).join(', ') : ''}).\n`
  + `Pistas visibles por estado: ${placeholderSummary(counters.placeholderNormal, 'normales')}; `
  + `${placeholderSummary(counters.placeholderLarge, 'grandes')}.`);
process.exitCode = 0;
