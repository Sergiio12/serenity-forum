import { AfterViewInit, Directive, DOCUMENT, DestroyRef, ElementRef, inject } from '@angular/core';

/**
 * Keep a sticky batch toolbar below the actual header, including its wrapped
 * navigation at enlarged text sizes. Reserve its height when the browser
 * scrolls a report control into view; otherwise selecting a report near the
 * top can leave the focused checkbox hidden under the newly created toolbar.
 */
@Directive({ selector: '[appReportBatchPosition]', standalone: true })
export class ReportBatchPositionDirective implements AfterViewInit {
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly doc = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);
  private readonly view = this.doc.defaultView;
  private root: HTMLElement | null = null;
  private header: HTMLElement | null = null;
  private observer: ResizeObserver | null = null;
  private frame: number | null = null;

  constructor() {
    this.destroy.onDestroy(() => {
      this.observer?.disconnect();
      if (this.frame !== null) { this.view?.cancelAnimationFrame(this.frame); }
      this.view?.removeEventListener('resize', this.schedule);
      this.root?.style.removeProperty('--report-batch-scroll-margin');
    });
  }

  ngAfterViewInit(): void {
    this.root = this.host.nativeElement.closest<HTMLElement>('.console-main');
    this.header = this.doc.querySelector<HTMLElement>('.site-header');
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.schedule);
      this.observer.observe(this.host.nativeElement);
      if (this.header) { this.observer.observe(this.header); }
    }
    this.view?.addEventListener('resize', this.schedule);
    this.schedule();
  }

  private readonly schedule = (): void => {
    if (this.destroy.destroyed || !this.view) { return; }
    if (this.frame !== null) { this.view.cancelAnimationFrame(this.frame); }
    this.frame = this.view.requestAnimationFrame(() => {
      this.frame = null;
      this.measure();
    });
  };

  private measure(): void {
    const bar = this.host.nativeElement;
    if (this.destroy.destroyed || !bar.isConnected || !this.root || !this.view) { return; }
    const headerHeight = this.header?.getBoundingClientRect().height ?? 0;
    if (headerHeight) { bar.style.setProperty('--report-batch-top', `${Math.ceil(headerHeight + 8)}px`); }
    const sticky = this.view.getComputedStyle(bar).position === 'sticky';
    const rect = bar.getBoundingClientRect();
    const occupied = (sticky ? rect.height : 0) + headerHeight;
    this.root.style.setProperty('--report-batch-scroll-margin',
      `max(0px, calc(${Math.ceil(occupied)}px - var(--nav-height, 60px) + 1.25rem))`);

    // Only correct the control that remains focused, and never scroll the
    // page beneath a dialog or after focus has moved to another surface.
    const active = this.doc.activeElement;
    if (!sticky || !(active instanceof HTMLElement) || !this.root.contains(active)
        || !active.closest('.report-card') || this.doc.querySelector('[aria-modal="true"]')) { return; }
    const target = active.closest<HTMLElement>('.report-pick') ?? active;
    const focused = target.getBoundingClientRect();
    const overlaps = focused.left < rect.right && focused.right > rect.left
      && focused.top < rect.bottom && focused.bottom > rect.top;
    if (overlaps) { active.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' }); }
  }
}
