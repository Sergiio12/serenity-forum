import { Component, signal } from '@angular/core';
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
      <div appFocusOnShow>
        <button type="button" id="toolbar">Negrita</button>
        <input type="file" id="hidden-file" tabindex="-1" />
        <textarea id="text"></textarea>
      </div>
    }
  `,
})
class HostButtonBeforeFieldComponent {
  open = false;
}

@Component({
  standalone: true,
  imports: [FocusOnShowDirective],
  template: `
    @if (open) {
      <div appFocusOnShow>
        <button type="button" id="only-button">Cerrar</button>
      </div>
    }
  `,
})
class HostButtonsOnlyComponent {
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

@Component({
  standalone: true,
  imports: [FocusOnShowDirective],
  template: `
    <button type="button" id="opener" (click)="open.set(true)">Abrir</button>
    @if (open()) {
      <div appFocusOnShow role="dialog" aria-modal="true">
        <input id="first" />
        <a id="link" href="/ayuda">Ayuda</a>
        <button type="button" id="last">Cerrar</button>
      </div>
    }
  `,
})
class HostModalComponent {
  readonly open = signal(false);
}

@Component({
  standalone: true,
  imports: [FocusOnShowDirective],
  template: `
    <div data-responsive-actions>
      @if (expanded()) {
        <div class="actions-direct"><button type="button" data-action="report" (click)="open.set(true)">Denunciar</button></div>
      } @else {
        <button type="button" class="actions-trigger">Más</button>
      }
    </div>
    @if (open()) {
      <div appFocusOnShow role="dialog" aria-modal="true"><textarea></textarea></div>
    }
  `,
})
class HostResponsiveModalComponent {
  readonly open = signal(false);
  readonly expanded = signal(true);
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

  it('prefers the first field even when a toolbar button or a hidden file input comes first', () => {
    const fixture = TestBed.createComponent(HostButtonBeforeFieldComponent);
    fixture.componentInstance.open = true;
    fixture.detectChanges();
    jest.runAllTimers();
    expect(document.activeElement?.id).toBe('text');
  });

  it('focuses the first button when the overlay has buttons but no field', () => {
    const fixture = TestBed.createComponent(HostButtonsOnlyComponent);
    fixture.componentInstance.open = true;
    fixture.detectChanges();
    jest.runAllTimers();
    expect(document.activeElement?.id).toBe('only-button');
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

  describe('modal hosts (aria-modal)', () => {
    const tab = (target: Element, shiftKey = false): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    };

    function openModal(): { fixture: ReturnType<typeof TestBed.createComponent<HostModalComponent>>; opener: HTMLElement } {
      const fixture = TestBed.createComponent(HostModalComponent);
      fixture.detectChanges();
      const opener = fixture.nativeElement.querySelector('#opener') as HTMLElement;
      opener.focus();
      opener.click();
      fixture.detectChanges();
      jest.runAllTimers();
      return { fixture, opener };
    }

    it('cycles Tab inside the card instead of leaking to the page behind', () => {
      const { fixture } = openModal();
      const first = fixture.nativeElement.querySelector('#first') as HTMLElement;
      const last = fixture.nativeElement.querySelector('#last') as HTMLElement;
      expect(document.activeElement).toBe(first);

      last.focus();
      const forward = tab(last);
      expect(forward.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(first);

      const backward = tab(first, true);
      expect(backward.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(last);

      // In the middle of the card Tab behaves as usual.
      const link = fixture.nativeElement.querySelector('#link') as HTMLElement;
      link.focus();
      expect(tab(link).defaultPrevented).toBe(false);
    });

    it('locks the page scroll while open and returns the focus to the opener on close', () => {
      const { fixture, opener } = openModal();
      expect(document.body.classList.contains('has-modal')).toBe(true);

      fixture.componentInstance.open.set(false);
      fixture.detectChanges();

      expect(document.body.classList.contains('has-modal')).toBe(false);
      expect(document.activeElement).toBe(opener);
    });

    it('returns to the compact action trigger if the opener was replaced while the modal was open', () => {
      const fixture = TestBed.createComponent(HostResponsiveModalComponent);
      fixture.detectChanges();
      const opener = fixture.nativeElement.querySelector('[data-action="report"]') as HTMLElement;
      opener.focus();
      opener.click();
      fixture.detectChanges();
      jest.runAllTimers();
      expect(document.activeElement?.tagName).toBe('TEXTAREA');

      fixture.componentInstance.expanded.set(false);
      fixture.detectChanges();
      fixture.componentInstance.open.set(false);
      fixture.detectChanges();
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.actions-trigger'));
    });

    it('leaves the focus alone when the opener is gone or the focus moved elsewhere', () => {
      const { fixture } = openModal();
      const elsewhere = document.createElement('button');
      document.body.appendChild(elsewhere);
      elsewhere.focus();

      fixture.componentInstance.open.set(false);
      fixture.detectChanges();

      expect(document.activeElement).toBe(elsewhere);
      elsewhere.remove();
    });

    it('does not trap nor lock a plain overlay without aria-modal', () => {
      const fixture = TestBed.createComponent(HostWithFieldComponent);
      fixture.componentInstance.open = true;
      fixture.detectChanges();
      jest.runAllTimers();
      expect(document.body.classList.contains('has-modal')).toBe(false);
      const button = fixture.nativeElement.querySelector('button') as HTMLElement;
      button.focus();
      expect(tab(button).defaultPrevented).toBe(false);
    });
  });
});
