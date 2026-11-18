import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { InlineModBarComponent } from './inline-mod-bar.component';
import { InlineSelection } from './inline-selection';

describe('InlineSelection', () => {
  it('ticks, unticks, keeps order and reports the size', () => {
    const selection = new InlineSelection<number>();
    expect(selection.size()).toBe(0);
    selection.set(3, true);
    selection.set(1, true);
    selection.toggle(2);
    expect(selection.ids()).toEqual([3, 1, 2]);
    expect(selection.has(1)).toBe(true);
    selection.toggle(1);
    expect(selection.has(1)).toBe(false);
    expect(selection.size()).toBe(2);
  });

  it('retain drops what left the page and clear empties everything', () => {
    const selection = new InlineSelection<number>();
    selection.set(1, true);
    selection.set(2, true);
    selection.set(3, true);
    selection.retain([2, 3, 9]);
    expect(selection.ids()).toEqual([2, 3]);
    selection.clear();
    expect(selection.size()).toBe(0);
  });
});

@Component({
  imports: [InlineModBarComponent],
  template: `
    <app-inline-mod-bar [count]="count()" noun="mensajes seleccionados" [busy]="busy()" (cleared)="cleared = cleared + 1">
      <button type="button" class="danger">Eliminar</button>
    </app-inline-mod-bar>
  `,
})
class HostComponent {
  readonly count = signal(0);
  readonly busy = signal(false);
  cleared = 0;
}

describe('InlineModBarComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const bar = (): HTMLElement | null => fixture.nativeElement.querySelector('.inline-mod-bar');

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('stays hidden at zero and shows the count with the projected actions', () => {
    expect(bar()).toBeNull();
    host.count.set(2);
    fixture.detectChanges();
    expect(bar()).not.toBeNull();
    expect(bar()?.textContent).toContain('2');
    expect(bar()?.textContent).toContain('mensajes seleccionados');
    expect(bar()?.querySelector('button.danger')?.textContent).toContain('Eliminar');
  });

  it('does not clear a selection when Escape was already handled by a closing layer', () => {
    host.count.set(1);
    fixture.detectChanges();
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    event.preventDefault();
    document.dispatchEvent(event);
    expect(host.cleared).toBe(0);
  });

  it('the clear button and Escape empty the selection, unless a batch is running', () => {
    host.count.set(1);
    fixture.detectChanges();
    (bar()?.querySelector('.inline-mod-clear') as HTMLButtonElement).click();
    expect(host.cleared).toBe(1);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.cleared).toBe(2);

    host.busy.set(true);
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.cleared).toBe(2);
  });
});
