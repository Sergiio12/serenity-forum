// Contraste de los estados interactivos medido en el navegador: cada control
// visible (botones, enlaces-botón, pestañas, chips, campos) en reposo, con el
// puntero encima y con el foco del teclado, en los dos temas. La política
// estática (`make a11y-check`) mide tokens; esto mide lo que se pinta de
// verdad, con el fondo compuesto que hay debajo de cada control.
//
// Hallazgos (TSV en stdout: ancho, tema, ruta, estado, control, métrica, valor):
//   text          texto por debajo de 4.5:1 (3:1 si es grande: ≥ 24 px, o ≥ 18.66 px en negrita)
//   icon          botón solo-icono con el icono por debajo de 3:1
//   field-border  campo cuyo borde no llega a 3:1 frente a su entorno y cuyo fondo
//                 tampoco se distingue (1.4.11: el límite del componente debe verse)
//   focus         al recibir el foco del teclado no cambia ni el contorno ni la sombra
//
// Uso: node states.mjs [filtro]   (SERENITY_USER para la cuenta; ancho fijo 1366)

import { GUEST_ONLY, PAGES, launch, signIn, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const api = process.env.SERENITY_API ?? 'http://localhost:8080';
const user = process.env.SERENITY_USER ?? 'nube_tinta';
const password = process.env.SERENITY_PASSWORD ?? 'Serenidad2026';
const filter = process.argv[2];
const THEMES = ['light', 'dark'];
const WIDTH = 1366;
/** Controles distintos medidos por pantalla: un estilo se mide una vez (misma firma), no cien. */
const MAX_PER_PAGE = 40;

const CONTROLS = 'button, a.btn, .btn, [role="tab"], [role="menuitem"], '
  // Casillas, radios y deslizadores los pinta el navegador (accent-color): no se miden.
  + 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]), '
  + 'textarea, select, .chip, .tag-chip';

/** Corre dentro de la página: mide un control en su estado actual. */
function measureInPage(index) {
  const el = window.__serenityControls[index];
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
  const cs = getComputedStyle(el);
  const behind = surfaceBehind(el.parentElement);
  const own = parse(cs.backgroundColor);
  let bg = own[3] === 0 ? behind : blend(own, behind);
  // Un degradado no tiene backgroundColor: se toma la parada que peor contraste da con el texto.
  const stops = cs.backgroundImage === 'none' ? [] : (cs.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(parse);
  const fg = parse(cs.color);
  if (stops.length > 0) {
    const fgSolid = fg[3] < 1 ? blend(fg, bg) : fg;
    bg = stops.map((c) => (c[3] < 1 ? blend(c, bg) : c)).sort((a, b) => ratio(fgSolid, a) - ratio(fgSolid, b))[0];
  }
  const text = (el.value && el.tagName !== 'BUTTON' ? '' : el.textContent || '').trim();
  const size = parseFloat(cs.fontSize);
  const bold = parseInt(cs.fontWeight, 10) >= 700;
  const large = size >= 24 || (size >= 18.66 && bold);
  const svg = el.querySelector('svg');
  const icon = svg ? parse(getComputedStyle(svg).color) : null;
  const border = parse(cs.borderTopColor);
  const hasBorder = cs.borderTopStyle !== 'none' && parseFloat(cs.borderTopWidth) > 0 && border[3] > 0;
  return {
    text: text ? ratio(fg[3] < 1 ? blend(fg, bg) : fg, bg) : null,
    large,
    icon: !text && icon ? ratio(icon[3] < 1 ? blend(icon, bg) : icon, bg) : null,
    border: hasBorder ? ratio(border[3] < 1 ? blend(border, behind) : border, behind) : null,
    surface: ratio(bg, behind),
    outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? `${cs.outlineColor} ${cs.outlineWidth}` : '',
    shadow: cs.boxShadow === 'none' ? '' : cs.boxShadow,
    field: /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName),
    disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',
  };
}

/** Corre dentro de la página: localiza los controles visibles, uno por firma. */
function collectInPage(selector, max) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0';
  };
  const signature = (el) => {
    const host = el.closest('[class*="component"], app-root > *, [ng-version] > *');
    const classes = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter((c) => !/^(ng-|cdk-|mat-|active|open|is-)/.test(c)).slice(0, 3).join('.') : '';
    const kind = el.tagName === 'INPUT' ? `input[${el.type}]` : el.tagName.toLowerCase();
    return `${host ? host.tagName.toLowerCase() + ' ' : ''}${kind}${classes ? '.' + classes : ''}`;
  };
  const seen = new Map();
  for (const el of document.querySelectorAll(selector)) {
    if (!visible(el) || el.closest('[aria-hidden="true"], .feedback-outlet, .skip-link')) continue;
    const key = signature(el);
    if (!seen.has(key)) seen.set(key, el);
    if (seen.size >= max) break;
  }
  window.__serenityControls = [...seen.values()];
  return [...seen.entries()].map(([key, el]) => ({ key, text: (el.textContent || '').trim().slice(0, 18) }));
}

const browser = await launch({ width: WIDTH, height: 900 });
let findings = 0;
let measured = 0;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH, height: 900, deviceScaleFactor: 1 });
  await spanish(page);
  const anonymous = await browser.newPage();
  await anonymous.setViewport({ width: WIDTH, height: 900, deviceScaleFactor: 1 });
  await spanish(anonymous);
  await signIn(page, base, api, user, password);
  for (const path of PAGES) {
    if (filter && !path.includes(filter)) continue;
    const tab = GUEST_ONLY.includes(path) ? anonymous : page;
    try {
      await tab.goto(base + path, { waitUntil: 'networkidle0', timeout: 30000 });
    } catch (error) {
      console.log(`${WIDTH}\t-\t${path}\tfail\t-\t-\t${error.message.slice(0, 80)}`);
      continue;
    }
    await tab.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    for (const theme of THEMES) {
      await tab.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      const controls = await tab.evaluate(collectInPage, CONTROLS, MAX_PER_PAGE);
      for (let i = 0; i < controls.length; i++) {
        const label = `${controls[i].key}${controls[i].text ? ' «' + controls[i].text + '»' : ''}`;
        const report = (state, metric, value) => {
          findings++;
          console.log(`${WIDTH}\t${theme}\t${path}\t${state}\t${label}\t${metric}\t${value}`);
        };
        const rest = await tab.evaluate(measureInPage, i);
        if (rest.disabled) continue;
        measured++;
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
} finally {
  await browser.close();
}
console.error(`ui-states: ${findings} hallazgo(s) en ${measured} controles medidos (${THEMES.length} temas, ${WIDTH} px).`);
process.exitCode = 0;
