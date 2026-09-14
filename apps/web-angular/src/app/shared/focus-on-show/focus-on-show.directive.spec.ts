import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FocusOnShowDirective } from './focus-on-show.directive';

@Component({
  standalone: true,
  imports: [FocusOnShowDirective],
  template: `
    @if (open) {
      <div appFocusOnShow>
        <textarea></textarea>
        <button type="button">Acción</button>
      </div>
    }
  `,
})
class HostWithFieldComponent {
  open = false;
}

@Component({
  standalone: true,
  imports: [FocusOnShowDirective],
  template: `
    @if (open) {
      <div appFocusOnShow>
        <p>Solo texto.</p>
      </div>
    }
  `,
})
class HostWithoutFieldComponent {
  open = false;
}

@Component({
  standalone: true,
  imports: [FocusOnShowDirective],
  template: `
    @if (open) {
      <div appFocusOnShow focusSelf>
        <textarea></textarea>
      </div>
    }
  `,
})
class HostFocusSelfComponent {
  open = false;
}

describe('FocusOnShowDirective', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('focuses the first editable field when the overlay appears', () => {
    const fixture = TestBed.createComponent(HostWithFieldComponent);
    fixture.componentInstance.open = true;
    fixture.detectChanges();
    jest.runAllTimers();
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
  });

  it('falls back to the host itself when the overlay has no field', () => {
    const fixture = TestBed.createComponent(HostWithoutFieldComponent);
    fixture.componentInstance.open = true;
    fixture.detectChanges();
    jest.runAllTimers();
    const host = fixture.nativeElement.querySelector('[appFocusOnShow]') as HTMLElement;
    expect(document.activeElement).toBe(host);
    expect(host.getAttribute('tabindex')).toBe('-1');
  });

  it('focusSelf keeps the focus on the host even with fields inside', () => {
    const fixture = TestBed.createComponent(HostFocusSelfComponent);
    fixture.componentInstance.open = true;
    fixture.detectChanges();
    jest.runAllTimers();
    const host = fixture.nativeElement.querySelector('[appFocusOnShow]') as HTMLElement;
    expect(document.activeElement).toBe(host);
  });
});
