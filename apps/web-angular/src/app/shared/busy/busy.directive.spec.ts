import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { BusyDirective } from './busy.directive';

@Component({
  standalone: true,
  imports: [BusyDirective],
  template: `<form (ngSubmit)="submits = submits + 1" (submit)="$event.preventDefault(); submits = submits + 1">
    <button id="go" class="btn" type="submit" [appBusy]="busy()" [appUnavailable]="unavailable()"
            (click)="clicks = clicks + 1">Enviar</button>
  </form>`,
})
class HostComponent {
  readonly busy = signal(false);
  readonly unavailable = signal(false);
  clicks = 0;
  submits = 0;
}

describe('BusyDirective — ocupado sin soltar el foco', () => {
  it('bloquea los clics y lo anuncia mientras está ocupado, y el botón conserva el foco', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('#go') as HTMLButtonElement;
    document.body.appendChild(fixture.nativeElement);
    button.focus();

    button.click();
    expect(fixture.componentInstance.clicks).toBe(1);
    expect(fixture.componentInstance.submits).toBe(1);

    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    expect(button.classList.contains('busy')).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.disabled).toBe(false);
    button.click();
    expect(fixture.componentInstance.clicks).toBe(1);
    expect(fixture.componentInstance.submits).toBe(1); // the implicit submission is swallowed too
    expect(document.activeElement).toBe(button);

    fixture.componentInstance.busy.set(false);
    fixture.detectChanges();
    expect(button.hasAttribute('aria-busy')).toBe(false);
    button.click();
    expect(fixture.componentInstance.clicks).toBe(2);
    fixture.nativeElement.remove();
  });

  it('una acción que deja de estar disponible conserva el foco sin fingir que hay una petición', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('#go') as HTMLButtonElement;
    document.body.appendChild(fixture.nativeElement);
    button.focus();

    fixture.componentInstance.unavailable.set(true);
    fixture.detectChanges();
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('aria-busy')).toBe(false);
    expect(button.classList.contains('unavailable')).toBe(true);
    expect(button.disabled).toBe(false);
    button.click();
    expect(fixture.componentInstance.clicks).toBe(0);
    expect(fixture.componentInstance.submits).toBe(0);
    expect(document.activeElement).toBe(button);

    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    expect(button.getAttribute('aria-busy')).toBe('true');
    fixture.componentInstance.busy.set(false);
    fixture.detectChanges();
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fixture.componentInstance.unavailable.set(false);
    fixture.detectChanges();
    expect(button.hasAttribute('aria-disabled')).toBe(false);
    button.click();
    expect(fixture.componentInstance.clicks).toBe(1);
    fixture.nativeElement.remove();
  });
});
