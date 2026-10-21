import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/**
 * Gives the keyboard focus somewhere sensible when an inline panel leaves the
 * page. A disclosure that replaces its own trigger («Configurar ahora» → the
 * 2FA setup, «Editar» → the edit row, «Añadir sinónimo» → the alias form)
 * destroys the button that had the focus, so when the panel closes the focus
 * falls to `<body>` and a keyboard or screen-reader user has to start from the
 * top of the page (WCAG 2.4.3).
 *
 * The value is a list of CSS selectors in order of preference; the first one
 * that matches an element gets the focus. Nothing happens when the focus was
 * already somewhere else on the page (the person clicked another control).
 */
@Directive({
  selector: '[appReturnFocus]',
  standalone: true,
})
export class ReturnFocusDirective {
  readonly appReturnFocus = input.required<string>();
  private readonly host = inject(ElementRef<HTMLElement>);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.restore());
  }

  private restore(): void {
    const active = document.activeElement;
    const lost = active === null || active === document.body || this.host.nativeElement.contains(active);
    if (!lost) {
      return;
    }
    const selectors = this.appReturnFocus().split(',').map((s) => s.trim()).filter(Boolean);
    // The replacement control is rendered by the same change detection pass that removes this panel.
    setTimeout(() => {
      for (const selector of selectors) {
        const target = document.querySelector<HTMLElement>(selector);
        if (target) {
          target.focus();
          return;
        }
      }
    });
  }
}
