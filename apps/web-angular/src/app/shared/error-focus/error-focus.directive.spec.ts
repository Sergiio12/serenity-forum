import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ErrorFocusDirective } from './error-focus.directive';

@Component({
  imports: [ErrorFocusDirective],
  template: `
    <button type="button" id="submit" (click)="attempt.set(attempt() + 1); error.set('Falta el título')">Publicar</button>
    @if (error(); as message) {
      <p class="field-error" role="alert" [appErrorFocus]="attempt()">{{ message }}</p>
    }
  `,
})
class HostComponent {
  readonly error = signal<string | null>(null);
  readonly attempt = signal(0);
}

describe('ErrorFocusDirective', () => {
  it('focuses and scrolls the message into view when it appears, and again on the next failed submit', () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.textContent?.trim() ?? ''); };
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('#submit') as HTMLButtonElement;
    button.focus();

    button.click();
    fixture.detectChanges();
    const error = fixture.nativeElement.querySelector('.field-error') as HTMLElement;
    expect(error.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(error);
    expect(scrolled).toEqual(['Falta el título']);

    button.focus();
    button.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(error);
    expect(scrolled.length).toBe(2);
  });
});
