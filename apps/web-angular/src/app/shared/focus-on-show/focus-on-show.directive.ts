import { AfterViewInit, Directive, ElementRef, booleanAttribute, inject, input } from '@angular/core';

/**
 * Carries keyboard focus into an overlay the moment it is rendered. Without
 * this, a member who opens a dialog (report, warning, decorate…) keeps their
 * focus on the trigger button and must tab through the whole page to reach
 * the dialog. The directive focuses the first editable field of the host —
 * or the host itself when there is none — so screen readers and keyboards
 * start inside the dialog where the task is.
 *
 * With `focusSelf` the host always receives the focus instead: meant for
 * interstitials that must be read from the top (the sanction gate), where
 * jumping straight to a field would skip the explanation.
 */
@Directive({
  selector: '[appFocusOnShow]',
  standalone: true,
  host: { tabindex: '-1' },
})
export class FocusOnShowDirective implements AfterViewInit {
  /** Focus the host itself instead of its first editable field. */
  readonly focusSelf = input(false, { transform: booleanAttribute });

  private readonly host = inject(ElementRef<HTMLElement>);

  ngAfterViewInit(): void {
    // The dialog enters with a short animation; the timeout lets it mount.
    setTimeout(() => {
      const element: HTMLElement = this.host.nativeElement;
      if (this.focusSelf()) {
        element.focus();
        return;
      }
      const field = element.querySelector<HTMLElement>(
        'textarea, input:not([type="hidden"]):not([disabled]), select:not([disabled]), button:not([disabled])',
      );
      (field ?? element).focus();
    });
  }
}
