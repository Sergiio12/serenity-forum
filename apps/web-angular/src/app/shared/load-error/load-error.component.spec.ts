import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { LoadErrorComponent } from './load-error.component';

@Component({
  standalone: true,
  imports: [LoadErrorComponent],
  template: `<app-load-error [title]="'No pudimos cargar el hilo'" [level]="level()" [busy]="busy()" (retry)="retries = retries + 1" />`,
})
class HostComponent {
  readonly level = signal<1 | 2>(2);
  readonly busy = signal(false);
  retries = 0;
}

describe('LoadErrorComponent', () => {
  it('muestra el título al nivel pedido, la pista por defecto y «Reintentar» repite la carga', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('h2')?.textContent).toContain('No pudimos cargar el hilo');
    expect(el.querySelector('h1')).toBeNull();
    expect(el.querySelector('p')?.textContent).toContain('Comprueba tu conexión');
    (el.querySelector('button') as HTMLButtonElement).click();
    expect(fixture.componentInstance.retries).toBe(1);

    fixture.componentInstance.level.set(1);
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toContain('No pudimos cargar el hilo');
    const retry = el.querySelector('button') as HTMLButtonElement;
    expect(retry.disabled).toBe(false); // busy, not disabled: the button keeps the focus (U-74)
    expect(retry.getAttribute('aria-busy')).toBe('true');
    retry.click();
    expect(fixture.componentInstance.retries).toBe(1);
  });
});
