import { DestroyRef, Directive, DOCUMENT, ElementRef, inject, signal } from '@angular/core';

/**
 * When an IME is active, blurring its field on mousedown can scroll the caret
 * into view *between* mousedown and mouseup. The button then moves away from
 * the pointer and the intended click is lost (or reaches a different control).
 * Keep focus until the click, then let the browser finish composition before
 * the form or action reads the value. Other clicks and keyboard input stay native.
 *
 * Apply to a form with a submit button, or to a container whose explicit action
 * is marked `data-ime-submit`. The signal also lets a buffered ngModel keep
 * that action enabled while there is an uncommitted candidate.
 */
@Directive({ selector: '[appStableImeSubmit]', standalone: true, exportAs: 'stableImeSubmit' })
export class StableImeSubmitDirective {
  readonly composing = signal(false);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly doc = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);
  private field: HTMLInputElement | HTMLTextAreaElement | null = null;
  private deferred: {
    field: HTMLInputElement | HTMLTextAreaElement;
    button: HTMLButtonElement;
    form: HTMLFormElement | null;
    type: string;
  } | null = null;
  private replayVersion = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const node = this.host.nativeElement;
    node.addEventListener('compositionstart', this.onStart);
    node.addEventListener('compositionend', this.onEnd);
    node.addEventListener('mousedown', this.onMouseDown, true);
    node.addEventListener('click', this.onClick, true);
    this.doc.addEventListener('pointerdown', this.cancelReplay, true);
    this.doc.addEventListener('keydown', this.cancelReplay, true);
    // Assistive technologies can activate a different control with only a
    // click, without moving DOM focus or dispatching pointer/keyboard events.
    this.doc.addEventListener('click', this.cancelReplay, true);
    this.destroy.onDestroy(() => {
      node.removeEventListener('compositionstart', this.onStart);
      node.removeEventListener('compositionend', this.onEnd);
      node.removeEventListener('mousedown', this.onMouseDown, true);
      node.removeEventListener('click', this.onClick, true);
      this.doc.removeEventListener('pointerdown', this.cancelReplay, true);
      this.doc.removeEventListener('keydown', this.cancelReplay, true);
      this.doc.removeEventListener('click', this.cancelReplay, true);
      this.cancelReplay();
    });
  }

  private readonly onStart = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLTextAreaElement)) { return; }
    this.cancelReplay();
    this.field = target;
    this.composing.set(true);
  };

  private readonly onEnd = (event: Event): void => {
    if (event.target !== this.field) { return; }
    const pending = this.deferred;
    this.field = null;
    this.composing.set(false);
    this.cancelReplay();
    if (!pending || pending.field !== event.target) { return; }
    // Some platforms may deliver compositionend after focus changes. Wait for
    // the field's model listener, and never replay after a new user action.
    const version = this.replayVersion;
    queueMicrotask(() => {
      const { field, button, form, type } = pending;
      if (this.destroy.destroyed || version !== this.replayVersion || !field.isConnected
          || !this.host.nativeElement.contains(field) || this.action(button) !== button
          || !button.isConnected || button.form !== form || button.type !== type
          || button.disabled || button.closest('[hidden], [inert], [aria-disabled="true"]')
          || this.doc.activeElement !== button
          || (typeof button.checkVisibility === 'function' && !button.checkVisibility({ visibilityProperty: true }))) { return; }
      // click() preserves the submitter's native constraint validation and is
      // still intercepted by ordinary click cancellation and busy guards.
      button.click();
    });
  };

  private readonly onMouseDown = (event: MouseEvent): void => {
    if (event.button === 0 && this.field && this.field === this.doc.activeElement && this.action(event.target)) {
      event.preventDefault();
    }
  };

  private readonly onClick = (event: MouseEvent): void => {
    const button = this.action(event.target);
    const field = this.field;
    if (!button || !field) { return; }
    if (!field.isConnected || !this.host.nativeElement.contains(field)) {
      // The composing editor was removed before its buffered value could be
      // committed. Do not submit the old model on this click.
      this.field = null;
      this.composing.set(false);
      this.cancelReplay();
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (this.doc.activeElement === field) { button.focus({ preventScroll: true }); }
    if (this.field !== field) { return; } // compositionend and the model update were synchronous

    // Never submit a stale buffered value while the IME is still finishing.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (this.doc.activeElement !== button) { return; }
    this.cancelReplay();
    this.deferred = { field, button, form: button.form, type: button.type };
    // An absent compositionend must not cause an unexpected action much later.
    this.timer = setTimeout(this.cancelReplay, 1000);
  };

  private action(target: EventTarget | null): HTMLButtonElement | null {
    if (!(target instanceof Element)) { return null; }
    const button = target.closest<HTMLButtonElement>('button[type="submit"], button[data-ime-submit]');
    return button && this.host.nativeElement.contains(button) ? button : null;
  }

  private readonly cancelReplay = (): void => {
    this.replayVersion++;
    this.deferred = null;
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
  };
}
