import { AfterViewInit, Directive, ElementRef, effect, inject, input } from '@angular/core';

/**
 * Brings a form-level error message to the person who just submitted: the
 * message gets `tabindex="-1"`, receives the focus and is scrolled into view
 * (the page's `scroll-padding` keeps it clear of the sticky header and the
 * mobile dock). Without it, a long form (new thread, new conversation) shows
 * the error at its top while the button that was pressed sits a screen or
 * two below: nothing visibly happens for a sighted member, and `role="alert"`
 * only reaches screen readers (WCAG 3.3.1; U-53).
 *
 * Bind a submit counter to the directive (`[appErrorFocus]="attempt()"`) so a
 * second failed submit with the same message brings it back again; bare
 * `appErrorFocus` acts once, when the message appears.
 */
@Directive({
  selector: '[appErrorFocus]',
  standalone: true,
  host: { tabindex: '-1' },
})
export class ErrorFocusDirective implements AfterViewInit {
  /** Any value whose change means «submitted again» (a counter); `''` for the bare attribute. */
  readonly nudge = input<unknown>(undefined, { alias: 'appErrorFocus' });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private ready = false;

  constructor() {
    effect(() => {
      this.nudge();
      if (this.ready) {
        this.bring();
      }
    });
  }

  ngAfterViewInit(): void {
    this.ready = true;
    this.bring();
  }

  private bring(): void {
    const el = this.host.nativeElement;
    el.focus({ preventScroll: true });
    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }
}
