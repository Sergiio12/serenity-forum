import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { MenuKeysDirective } from './menu-keys.directive';

@Component({
  standalone: true,
  imports: [MenuKeysDirective],
  template: `
    <span role="menu" appMenuKeys>
      <button role="menuitem" type="button">Editar</button>
      <button role="menuitem" type="button" disabled>Fijar</button>
      <button role="menuitem" type="button">Denunciar</button>
      <button type="button">No es una opción</button>
    </span>
  `,
})
class HostComponent {}

describe('MenuKeysDirective — teclado de un menú', () => {
  let menu: HTMLElement;
  let items: HTMLButtonElement[];

  const press = (key: string): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    menu.dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    menu = fixture.nativeElement.querySelector('[role="menu"]');
    items = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    document.body.appendChild(fixture.nativeElement);
  });

  it('las flechas recorren solo las opciones habilitadas, en bucle', () => {
    items[0].focus();
    expect(press('ArrowDown').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(items[2]);
    press('ArrowDown');
    expect(document.activeElement).toBe(items[0]);
    press('ArrowUp');
    expect(document.activeElement).toBe(items[2]);
  });

  it('Inicio y Fin saltan a los extremos; otras teclas no se tocan', () => {
    items[2].focus();
    press('Home');
    expect(document.activeElement).toBe(items[0]);
    press('End');
    expect(document.activeElement).toBe(items[2]);
    expect(press('Enter').defaultPrevented).toBe(false);
  });
});
