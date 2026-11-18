import { AfterViewInit, Directive, DOCUMENT, DestroyRef, ElementRef, inject } from '@angular/core';

/**
 * A floating notice must not cover the control a person is using. Reserve its
 * measured height for browser focus scrolling, then reveal an already-focused
 * control if a new notice appeared on top of it. The same observer publishes
 * the real header and dock heights for focus scrolling and menus when their
 * rows wrap, and leaves the dock out of that reservation once it returns to
 * the normal flow.
 * Never move focus or scroll a modal, the notice itself, or a control the
 * person has already left.
 */
@Directive({ selector: '[appFeedbackPosition]', standalone: true })
export class FeedbackPositionDirective implements AfterViewInit {
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly doc = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);
  private readonly view = this.doc.defaultView;
  private observer: ResizeObserver | null = null;
  private mutations: MutationObserver | null = null;
  private header: HTMLElement | null = null;
  private dock: HTMLElement | null = null;
  private frame: number | null = null;
  private resizePending = false;

  constructor() {
    this.destroy.onDestroy(() => {
      this.observer?.disconnect();
      this.mutations?.disconnect();
      if (this.frame !== null) { this.view?.cancelAnimationFrame(this.frame); }
      this.view?.removeEventListener('resize', this.onResize);
      this.doc.removeEventListener('focusin', this.schedule);
      this.host.nativeElement.removeEventListener('mouseenter', this.schedule);
      this.host.nativeElement.removeEventListener('mouseleave', this.schedule);
      this.doc.documentElement.style.removeProperty('--feedback-scroll-top');
      this.doc.documentElement.style.removeProperty('--nav-height');
      this.doc.documentElement.style.removeProperty('--dock-h');
    });
  }

  ngAfterViewInit(): void {
    this.header = this.doc.querySelector<HTMLElement>('.site-header');
    this.dock = this.doc.querySelector<HTMLElement>('.mobile-dock');
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.schedule);
      this.observer.observe(this.host.nativeElement);
      if (this.header) { this.observer.observe(this.header); }
      if (this.dock) { this.observer.observe(this.dock); }
    }
    // Also covers browsers without ResizeObserver and cards added to an
    // already-full scroll area whose outer dimensions do not change.
    if (typeof MutationObserver !== 'undefined') {
      this.mutations = new MutationObserver(this.schedule);
      this.mutations.observe(this.host.nativeElement, { childList: true, subtree: true, characterData: true });
      if (this.header) {
        this.mutations.observe(this.header, { childList: true, subtree: true, characterData: true,
          attributes: true, attributeFilter: ['class', 'hidden'] });
      }
    }
    this.view?.addEventListener('resize', this.onResize);
    this.doc.addEventListener('focusin', this.schedule);
    this.host.nativeElement.addEventListener('mouseenter', this.schedule);
    this.host.nativeElement.addEventListener('mouseleave', this.schedule);
    this.schedule();
  }

  private readonly onResize = (): void => {
    this.resizePending = true;
    this.schedule();
  };

  private readonly schedule = (): void => {
    if (this.destroy.destroyed || !this.view) { return; }
    if (this.frame !== null) { this.view.cancelAnimationFrame(this.frame); }
    this.frame = this.view.requestAnimationFrame(() => {
      this.frame = null;
      this.measure();
    });
  };

  private measure(): void {
    const outlet = this.host.nativeElement;
    if (this.destroy.destroyed || !outlet.isConnected) { return; }
    const resized = this.resizePending;
    this.resizePending = false;
    const headerRect = this.header?.getBoundingClientRect();
    const headerHeight = headerRect?.height ?? 0;
    const position = this.header && this.view?.getComputedStyle(this.header).position;
    if (headerHeight > 0) {
      // Only sticky/fixed headers obscure scrolled content. Search in a very
      // short window returns to normal flow, so it must not reserve its height.
      const obstruction = position === 'sticky' || position === 'fixed' ? Math.ceil(headerHeight) : 0;
      this.doc.documentElement.style.setProperty('--nav-height', `${obstruction}px`);
    } else { this.doc.documentElement.style.removeProperty('--nav-height'); }
    const dockRect = this.dock?.getBoundingClientRect();
    const dockStyle = this.dock && this.view?.getComputedStyle(this.dock);
    // A dock in normal flow no longer covers the content, so it reserves nothing.
    const fixedDock = dockStyle && dockStyle.position === 'fixed' && dockStyle.display !== 'none'
      && dockStyle.visibility !== 'hidden';
    const dockHeight = fixedDock && dockRect ? Math.ceil(dockRect.height) : 0;
    if (this.dock) { this.doc.documentElement.style.setProperty('--dock-h', `${dockHeight}px`); }
    else { this.doc.documentElement.style.removeProperty('--dock-h'); }
    const headerBottom = headerRect?.bottom ?? 0;
    if (headerBottom > 0) { outlet.style.setProperty('--feedback-header', `${Math.ceil(headerBottom)}px`); }
    else { outlet.style.removeProperty('--feedback-header'); }
    // Measure the natural position again when focus, content or the viewport changes.
    outlet.style.removeProperty('--feedback-top');
    outlet.style.removeProperty('--feedback-max-height');
    const rect = outlet.getBoundingClientRect();
    const hasCards = !!outlet.querySelector('.card') && !!rect.width && !!rect.height;
    if (!hasCards) { this.doc.documentElement.style.removeProperty('--feedback-scroll-top'); }
    // A very short window needs every pixel between the tray and the dock.
    const clearance = (this.view?.innerHeight ?? 0) <= 320 ? 1 : 8;
    if (hasCards) { this.reserve(rect.bottom + clearance); }
    const active = this.doc.activeElement;
    if (!(active instanceof HTMLElement) || active === this.doc.body || outlet.contains(active)
        || this.doc.querySelector('[aria-modal="true"]')) { return; }
    const bounds = active.getBoundingClientRect();
    const bottom = this.availableBottom();
    const covered = hasCards && this.overlaps(bounds, rect);
    // A resize or an expanding tray can push a partly visible focus target
    // below the window even if it no longer overlaps the tray. Do not chase
    // a control the person has manually scrolled completely out of view.
    const partlyVisible = bounds.bottom > Math.max(0, headerBottom) && bounds.top < bottom;
    const clipped = (resized || (hasCards && partlyVisible))
      && this.clippedByBars(active, bounds, headerBottom, bottom);
    if (!covered && !clipped) { return; }
    active.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    if (!hasCards) { return; }
    const focused = active.getBoundingClientRect();
    // The reserved tray can leave too little room to scroll the control
    // fully into view, even after the two rectangles stop overlapping.
    if (!this.overlaps(focused, rect) && focused.bottom <= bottom) { return; }

    // At the top of the document there may be nowhere left to scroll. Keep a
    // readable tray above the control if possible; otherwise put it below it.
    let above = Math.floor(focused.top - rect.top - clearance);
    if (focused.bottom > bottom) {
      // Large text may make the control taller than the space left by the
      // natural tray. Shorten the tray *before* asking the browser to reveal
      // the control again, rather than leaving its lower edge off screen.
      const room = Math.floor(bottom - rect.top - focused.height - 2 * clearance);
      if (room >= 44) { above = Math.min(above, room); }
    }
    if (above >= 44) {
      outlet.style.setProperty('--feedback-max-height', `${above}px`);
      this.reserve(outlet.getBoundingClientRect().bottom + clearance);
      if (focused.bottom > bottom && above <= bottom - rect.top - focused.height - 2 * clearance) {
        active.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
      }
      return;
    }
    const top = Math.ceil(focused.bottom + clearance);
    const available = Math.floor(bottom - top - clearance);
    if (available >= 44) {
      outlet.style.setProperty('--feedback-top', `${top}px`);
      outlet.style.setProperty('--feedback-max-height', `${available}px`);
      // The tray is now below the focused control, not a top obstruction.
      this.doc.documentElement.style.removeProperty('--feedback-scroll-top');
    }
  }

  private reserve(bottom: number): void {
    this.doc.documentElement.style.setProperty('--feedback-scroll-top', `${Math.ceil(bottom)}px`);
  }

  private availableBottom(): number {
    const dock = this.doc.querySelector<HTMLElement>('.mobile-dock');
    const style = dock && this.view?.getComputedStyle(dock);
    // A dock in normal document flow does not cover the content above it.
    const fixedDock = style && style.position === 'fixed' && style.display !== 'none' && style.visibility !== 'hidden';
    return fixedDock ? Math.min(this.view!.innerHeight, dock!.getBoundingClientRect().top) : this.view?.innerHeight ?? 0;
  }

  private clippedByBars(active: HTMLElement, bounds: DOMRect, headerBottom: number, bottom: number): boolean {
    const dock = this.doc.querySelector<HTMLElement>('.mobile-dock');
    if (!bounds.width || !bounds.height || this.header?.contains(active) || dock?.contains(active)) { return false; }
    return bounds.top < Math.max(0, headerBottom) || bounds.bottom > bottom;
  }

  private overlaps(control: DOMRect, outlet: DOMRect): boolean {
    return control.left < outlet.right && control.right > outlet.left
      && control.top < outlet.bottom && control.bottom > outlet.top;
  }
}
