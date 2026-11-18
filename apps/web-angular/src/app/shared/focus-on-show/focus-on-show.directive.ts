import {
  AfterViewInit,
  DestroyRef,
  Directive,
  ElementRef,
  HostListener,
  booleanAttribute,
  inject,
  input,
} from '@angular/core';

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
 *
 * When the host is a modal (`aria-modal="true"`) the directive also behaves
 * like a native `<dialog>` (WAI-ARIA APG «dialog (modal)», WCAG 2.4.3):
 * Tab and Shift+Tab cycle inside the card instead of leaking to the page
 * behind it, the page stops scrolling under the backdrop while the card is
 * open, and when the card is removed the focus goes back to the element
 * that opened it — if it is still on the page.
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
  /** Element focused before the overlay appeared: where the focus returns. */
  private readonly opener: Element | null = typeof document === 'undefined' ? null : document.activeElement;
  private readonly openerGroup = this.opener?.closest('[data-responsive-actions]') ?? null;
  private readonly openerAction = this.opener?.getAttribute('data-action') ?? null;
  private initialFocusTimer: ReturnType<typeof setTimeout> | null = null;
  private focusTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.initialFocusTimer !== null) { clearTimeout(this.initialFocusTimer); }
      if (this.focusTimer !== null) { clearTimeout(this.focusTimer); }
      this.release();
    });
  }

  ngAfterViewInit(): void {
    if (this.isModal()) {
      lockScroll();
    }
    // The dialog enters with a short animation; the timeout lets it mount.
    this.initialFocusTimer = setTimeout(() => {
      this.initialFocusTimer = null;
      const element: HTMLElement = this.host.nativeElement;
      if (!element.isConnected) { return; }
      const active = document.activeElement;
      // Do not undo a deliberate choice made inside the layer before this timer ran.
      if (active && element.contains(active)) { return; }
      if (!this.isModal()) {
        // A newly opened modal or a deliberate focus change wins over a queued popover.
        const blocked = Array.from(document.querySelectorAll('[aria-modal="true"]'))
          .some((modal) => !modal.contains(element));
        const moved = active !== null && active !== document.body && active !== this.opener;
        if (blocked || moved) { return; }
      }
      if (this.focusSelf()) {
        element.focus();
        return;
      }
      const field = element.querySelector<HTMLElement>(FIRST_FIELD)
        ?? element.querySelector<HTMLElement>(FIRST_BUTTON);
      (field ?? element).focus();
    });
  }

  /** Reveal the whole focused control inside a short scrollable dialog, not the page behind it. */
  @HostListener('focusin', ['$event'])
  onFocusIn(event: FocusEvent): void {
    const target = event.target;
    const host = this.host.nativeElement;
    if (!this.isModal() || !(target instanceof HTMLElement) || target === host) { return; }
    if (this.focusTimer !== null) { clearTimeout(this.focusTimer); }
    // Wait for the browser's own caret scrolling, then correct only the card.
    this.focusTimer = setTimeout(() => {
      this.focusTimer = null;
      if (document.activeElement !== target || !host.contains(target) || host.scrollHeight <= host.clientHeight) { return; }
      const bounds = host.getBoundingClientRect();
      const top = bounds.top + host.clientTop;
      const bottom = top + host.clientHeight;
      const control = target.getBoundingClientRect();
      const shift = control.height > host.clientHeight || control.top < top ? control.top - top
        : control.bottom > bottom ? control.bottom - bottom : 0;
      if (shift !== 0) { host.scrollTop += shift; }
    });
  }

  /** Keeps Tab inside a modal card: after the last control comes the first. */
  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || !this.isModal()) {
      return;
    }
    const items = this.focusable();
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === this.host.nativeElement)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private release(): void {
    if (!this.isModal()) {
      return;
    }
    unlockScroll();
    const opener = this.opener;
    const active = document.activeElement;
    const focusInside = active === null || active === document.body || this.host.nativeElement.contains(active);
    if (!focusInside) { return; }
    if (opener instanceof HTMLElement && opener.isConnected) {
      opener.focus();
      return;
    }
    // A responsive group can replace the original trigger while a modal is open.
    // Return to the corresponding inline action, or to the compact menu button.
    if (!this.openerGroup?.isConnected) { return; }
    const matching = this.openerAction
      ? Array.from(this.openerGroup.querySelectorAll<HTMLElement>('[data-action]'))
        .find((element) => element.dataset['action'] === this.openerAction)
      : null;
    const target = matching ?? this.openerGroup.querySelector<HTMLElement>('.actions-trigger, .actions-direct button, .actions-direct a');
    target?.focus();
  }

  private isModal(): boolean {
    return this.host.nativeElement.getAttribute('aria-modal') === 'true';
  }

  private focusable(): HTMLElement[] {
    const element: HTMLElement = this.host.nativeElement;
    const nodes: HTMLElement[] = Array.from(element.querySelectorAll<HTMLElement>(FOCUSABLE));
    return nodes.filter((node) => node.closest('[hidden]') === null && getComputedStyle(node).display !== 'none');
  }
}

/**
 * What receives the focus when the overlay appears: the first field, or the first button when there is none.
 * Fields win even when a button precedes them in the DOM (an editor toolbar, a close button in the header).
 */
const FIRST_FIELD = 'textarea:not([disabled]), input:not([type="hidden"]):not([disabled]):not([tabindex="-1"]), '
  + 'select:not([disabled])';
const FIRST_BUTTON = 'button:not([disabled])';

/** Everything Tab can reach inside the card, in document order. */
const FOCUSABLE = [
  'textarea:not([disabled])',
  'input:not([type="hidden"]):not([disabled])',
  'select:not([disabled])',
  'button:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** Modals open on top of each other (a confirmation over a form): the page scrolls again only when the last one closes. */
let openModals = 0;

function lockScroll(): void {
  openModals += 1;
  document.body.classList.add('has-modal');
}

function unlockScroll(): void {
  openModals = Math.max(0, openModals - 1);
  if (openModals === 0) {
    document.body.classList.remove('has-modal');
  }
}
