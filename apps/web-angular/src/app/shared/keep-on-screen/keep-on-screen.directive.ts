import { AfterViewInit, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/**
 * Keeps a centred popover inside the viewport. Its CSS adds the correction to
 * its own transform. Re-measure after a resize or content change (rotation,
 * enlarged text, translated labels), and stop observing when it closes.
 */
@Directive({
  selector: '[appKeepOnScreen]',
  standalone: true,
})
export class KeepOnScreenDirective implements AfterViewInit {
  private static readonly MARGIN = 8;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroy = inject(DestroyRef);

  ngAfterViewInit(): void {
    const el: HTMLElement = this.host.nativeElement;
    const win = el.ownerDocument.defaultView;
    const fit = () => { if (!this.destroy.destroyed) { this.fit(); } };
    fit();
    win?.addEventListener('resize', fit);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(el);
    this.destroy.onDestroy(() => { win?.removeEventListener('resize', fit); observer?.disconnect(); });
  }

  private fit(): void {
    const el: HTMLElement = this.host.nativeElement;
    // Measure the unshifted position; otherwise each resize compounds the last correction.
    el.style.removeProperty('--keep-on-screen-shift');
    const rect = el.getBoundingClientRect();
    if (rect.width === 0) { return; }
    const viewport = el.ownerDocument.documentElement.clientWidth;
    const margin = KeepOnScreenDirective.MARGIN;
    let shift = 0;
    if (rect.left < margin) { shift = margin - rect.left; }
    else if (rect.right > viewport - margin) { shift = viewport - margin - rect.right; }
    if (shift !== 0) { el.style.setProperty('--keep-on-screen-shift', `${Math.round(shift)}px`); }
  }
}
