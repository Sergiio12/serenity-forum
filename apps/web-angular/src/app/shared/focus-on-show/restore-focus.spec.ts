import { restoreFocus } from './restore-focus';

describe('restoreFocus', () => {
  let trigger: HTMLButtonElement;
  let menu: HTMLDivElement;
  let elsewhere: HTMLButtonElement;

  beforeEach(() => {
    document.body.innerHTML = `
      <button class="trigger">abrir</button>
      <div class="menu"><button class="item">opción</button></div>
      <button class="elsewhere">otro</button>`;
    trigger = document.querySelector('.trigger') as HTMLButtonElement;
    menu = document.querySelector('.menu') as HTMLDivElement;
    elsewhere = document.querySelector('.elsewhere') as HTMLButtonElement;
  });

  afterEach(() => { document.body.innerHTML = ''; });

  it('vuelve al disparador cuando el foco estaba dentro de la capa', () => {
    (menu.querySelector('.item') as HTMLButtonElement).focus();
    restoreFocus('.trigger', menu);
    expect(document.activeElement).toBe(trigger);
  });

  it('vuelve al disparador cuando el elemento enfocado ya no existe (foco en body)', () => {
    const item = menu.querySelector('.item') as HTMLButtonElement;
    item.focus();
    item.remove();
    expect(document.activeElement).toBe(document.body);
    restoreFocus('.trigger', null);
    expect(document.activeElement).toBe(trigger);
  });

  it('no roba el foco a otro control de la página', () => {
    elsewhere.focus();
    restoreFocus('.trigger', menu);
    expect(document.activeElement).toBe(elsewhere);
  });

  it('con varios candidatos prefiere el visible', () => {
    document.body.insertAdjacentHTML('afterbegin', '<button class="hidden-trigger" hidden>oculto</button>');
    const hidden = document.querySelector('.hidden-trigger') as HTMLButtonElement;
    // jsdom no calcula geometría: se simula que el oculto no tiene cajas y el visible sí.
    hidden.getClientRects = () => [] as unknown as DOMRectList;
    trigger.getClientRects = () => [{} as DOMRect] as unknown as DOMRectList;
    restoreFocus('.hidden-trigger, .trigger', null);
    expect(document.activeElement).toBe(trigger);
  });
});
