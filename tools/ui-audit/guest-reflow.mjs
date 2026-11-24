// Cabecera pública y cumpleaños con un nombre largo; solo intercepta un GET.
// No necesita credenciales ni escribe en el servidor.
import assert from 'node:assert/strict';
import { launch, spanish } from './browser.mjs';

const base = process.env.SERENITY_BASE ?? 'http://localhost:4200';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const birthday = [{
  card: { username: 'nombre_muy_muy_largo_de_prueba', role: 'MEMBER', trophyPoints: 0, postCount: 0, avatarUrl: null },
  turningAge: 27, birthdayToday: true, daysUntilBirthday: 0,
}];

const viewports = [
  [320, 16, 800, false], [320, 20, 800, false], [320, 24, 800, false],
  [390, 20, 800, false], [768, 24, 800, false],
  [320, 16, 800, true], [320, 28, 240, true], [320, 32, 240, true],
  [360, 32, 800, true], [390, 32, 844, true],
];

for (const [width, font, height, touch] of viewports) {
  const browser = await launch({ width, height, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch }, { defaultFontSize: font });
  try {
    const page = await browser.newPage();
    await spanish(page);
    const errors = [];
    const writes = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (request.method() === 'GET' && url.pathname === '/api/members/birthdays') {
        void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(birthday) }).catch(() => {});
      } else if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method()) && url.pathname.startsWith('/api/')) {
        writes.push(`${request.method()} ${url.pathname}`);
        void request.abort().catch(() => {});
      } else {
        void request.continue().catch(() => {});
      }
    });
    await page.goto(base + '/', { waitUntil: 'networkidle2' });
    await page.waitForSelector('.birthday-flag');

    for (const language of ['es', 'en']) {
      if (language === 'en') {
        await page.$eval('.lang-switch button:last-child', (button) => button.click());
        await page.waitForFunction(() => document.documentElement.lang === 'en');
      }
      const measured = await page.evaluate(() => {
        const header = document.querySelector('.site-header');
        const brand = header.querySelector('.brand');
        const headerRect = header.getBoundingClientRect();
        const buttons = [...header.querySelectorAll('.search-toggle, .nav-toggle, .auth-buttons .btn')].map((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el), hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          return { label: el.getAttribute('aria-label') || el.textContent.trim(), width: rect.width, height: rect.height,
            left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
            visible: style.display !== 'none' && style.visibility !== 'hidden',
            visibleText: !el.closest('.auth-buttons') || !!el.innerText.trim(), hit: !!hit && (hit === el || el.contains(hit)),
            bordered: style.borderStyle !== 'none' && parseFloat(style.borderWidth) > 0, icon: !!el.querySelector('svg') };
        });
        const card = document.querySelector('.birthdays-card');
        const flag = card.querySelector('.birthday-flag');
        const cardRect = card.getBoundingClientRect();
        return {
          bodyWidth: document.documentElement.scrollWidth,
          layoutWidth: document.documentElement.clientWidth,
          innerWidth,
          headerBottom: headerRect.bottom,
          headerHeight: headerRect.height,
          reservedHeader: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-height')),
          brandName: brand.getAttribute('aria-label'),
          buttons,
          cardRight: cardRect.right,
          flagRight: flag.getBoundingClientRect().right,
          nameRight: card.querySelector('li a').getBoundingClientRect().right,
          flagFont: parseFloat(getComputedStyle(flag).fontSize),
          cardClipped: card.scrollWidth > card.clientWidth + 1,
        };
      });
      const context = `${width}×${height}px, fuente ${font}px, ${language}${touch ? ', táctil' : ''}`;
      const hiddenSkip = await page.$eval('.skip-link', (link) => link.getBoundingClientRect().bottom);
      assert(hiddenSkip <= 0, `${context}: el enlace de salto sin foco asoma ${hiddenSkip}px`);
      await page.$eval('.skip-link', (link) => link.focus());
      await wait(250);
      const focusedSkip = await page.$eval('.skip-link', (link) => {
        const rect = link.getBoundingClientRect();
        return { focused: document.activeElement === link, top: rect.top, right: rect.right, bottom: rect.bottom };
      });
      assert(focusedSkip.focused && focusedSkip.top >= 0 && focusedSkip.right <= width + 1
        && focusedSkip.bottom > 0 && focusedSkip.bottom <= height + 1,
      `${context}: enlace de salto enfocado fuera de pantalla: ${JSON.stringify(focusedSkip)}`);
      await page.$eval('.site-header .brand', (link) => link.focus());
      await wait(250);
      assert.equal(measured.brandName, 'Serenity', context);
      assert(measured.bodyWidth <= width + 1 && measured.layoutWidth <= width + 1 && measured.innerWidth <= width + 1,
        `${context}: desborde o cambio de escala ${JSON.stringify(measured)}`);
      assert(measured.reservedHeader >= measured.headerHeight && measured.reservedHeader < measured.headerHeight + 2,
        `${context}: reserva de cabecera incorrecta ${JSON.stringify(measured)}`);
      assert.equal(measured.buttons.length, 4, context);
      const minimum = touch ? 44 : 24;
      for (const button of measured.buttons) {
        assert(button.visible && button.visibleText && button.hit && button.width >= minimum && button.height >= minimum
          && button.left >= -1 && button.right <= width + 1 && button.top >= 0 && button.bottom <= measured.headerBottom + 1
          && button.bordered && button.icon, `${context}: acción inaccesible ${JSON.stringify(button)}`);
      }
      assert(!measured.cardClipped && measured.nameRight <= measured.cardRight + 1
        && measured.flagRight <= measured.cardRight + 1 && measured.flagFont >= 11, `${context}: cumpleaños recortado`);

      if (touch && height === 240) {
        // Abrir con el dedo y recorrer con teclado: el botón de búsqueda no
        // debe quedar fuera de una cabecera más alta que la ventana.
        const rect = await page.$eval('.search-toggle', (button) => button.getBoundingClientRect().toJSON());
        await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
        await page.waitForSelector('.search-bar input');
        await page.waitForFunction(() => document.activeElement === document.querySelector('.search-bar input'));
        await page.keyboard.press('Tab');
        await page.waitForFunction(() => document.activeElement === document.querySelector('.search-bar button'));
        await wait(150);
        const action = await page.$eval('.search-bar button', (button) => {
          const box = button.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return { top: box.top, bottom: box.bottom, height: innerHeight, hit: !!hit && (hit === button || button.contains(hit)) };
        });
        assert(action.top >= 0 && action.bottom <= height + 1 && action.hit,
          `${context}: búsqueda inaccesible con teclado ${JSON.stringify(action)}`);
        await page.keyboard.press('Escape'); await page.waitForSelector('.search-bar', { hidden: true });
        await page.waitForFunction(() => document.activeElement === document.querySelector('.search-toggle'));
        const returned = await page.$eval('.search-toggle', (button) => button.getBoundingClientRect().toJSON());
        assert(returned.top >= 0 && returned.bottom <= height + 1, `${context}: el foco no volvió a una acción visible`);
      }
      console.log(`${context}: cabecera, salto, acciones y cumpleaños sin desborde OK`);
    }
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
