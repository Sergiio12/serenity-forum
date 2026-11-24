import { Component, inject, signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';

import { ActionLayoutService, EXPANDED_ACTIONS_QUERY } from './action-layout.service';
import { ResponsiveActionsDirective } from './responsive-actions.directive';

@Component({
  standalone: true,
  imports: [ResponsiveActionsDirective],
  template: `
    <div appResponsiveActions>
      @if (layout.expanded()) {
        <div class="actions-direct">
          <button type="button" data-action="edit">Editar</button>
          <button type="button" data-action="share">Copiar</button>
        </div>
      } @else {
        <button type="button" class="actions-trigger" (click)="open.set(true)">Más</button>
        @if (open()) {
          <div class="menu">
            <button type="button" data-action="edit">Editar</button>
            <button type="button" data-action="share">Copiar</button>
          </div>
        }
      }
    </div>
    <button type="button" class="elsewhere">Otro lugar</button>
  `,
})
class HostComponent {
  readonly layout = inject(ActionLayoutService);
  readonly open = signal(false);
}

describe('responsive action groups', () => {
  let fixture: ComponentFixture<HostComponent>;
  let listener: (event: MediaQueryListEvent) => void;
  let removeListener: jest.Mock;
  let oldMatchMedia: PropertyDescriptor | undefined;

  beforeEach(() => {
    oldMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    removeListener = jest.fn();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: jest.fn((query: string) => {
        expect(query).toBe(EXPANDED_ACTIONS_QUERY);
        return {
          matches: true,
          addEventListener: (_: string, callback: (event: MediaQueryListEvent) => void) => { listener = callback; },
          removeEventListener: removeListener,
        };
      }),
    });
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    fixture.nativeElement.remove();
    if (oldMatchMedia) { Object.defineProperty(window, 'matchMedia', oldMatchMedia); }
    else { Reflect.deleteProperty(window, 'matchMedia'); }
  });

  it('moves focus between the same commands and the compact trigger when the width changes', fakeAsync(() => {
    const root: HTMLElement = fixture.nativeElement;
    root.querySelector<HTMLElement>('[data-action="share"]')!.focus();
    listener({ matches: false } as MediaQueryListEvent);
    fixture.detectChanges();
    tick();
    expect(document.activeElement).toBe(root.querySelector('.actions-trigger'));

    root.querySelector<HTMLButtonElement>('.actions-trigger')!.click();
    fixture.detectChanges();
    root.querySelector<HTMLElement>('.menu [data-action="share"]')!.focus();
    listener({ matches: true } as MediaQueryListEvent);
    fixture.detectChanges();
    tick();
    expect(document.activeElement).toBe(root.querySelector('.actions-direct [data-action="share"]'));
  }));

  it('never steals focus when the user has moved elsewhere during the layout change', fakeAsync(() => {
    const root: HTMLElement = fixture.nativeElement;
    root.querySelector<HTMLElement>('[data-action="edit"]')!.focus();
    listener({ matches: false } as MediaQueryListEvent);
    fixture.detectChanges();
    root.querySelector<HTMLElement>('.elsewhere')!.focus();
    tick();
    expect(document.activeElement).toBe(root.querySelector('.elsewhere'));
  }));

  it('unsubscribes groups and the media query on destruction', () => {
    const layout = TestBed.inject(ActionLayoutService);
    const called = jest.fn();
    const stop = layout.onBeforeChange(called);
    stop();
    listener({ matches: false } as MediaQueryListEvent);
    expect(called).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    expect(removeListener).toHaveBeenCalledWith('change', listener);
  });
});
