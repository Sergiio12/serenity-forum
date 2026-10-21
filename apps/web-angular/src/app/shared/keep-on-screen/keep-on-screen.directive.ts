import { AfterViewInit, Directive, ElementRef, inject } from '@angular/core';

/**
 * Keeps a small popover (reaction picker, floating menu) inside the viewport
 * sideways. CSS centres it on its trigger; when the trigger sits near an
 * edge — a wrapped post footer on a phone with the browser font enlarged —
 * the first options end up off-screen with no scroll to reach them. The
 * directive measures the host once it is rendered and publishes the
 * correction as `--keep-on-screen-shift`, which the stylesheet adds to its
 * own transform; when the popover already fits nothing changes (U-50).
 */
@Directive({
  selector: '[appKeepOnScreen]',
  standalone: true,
})
export class KeepOnScreenDirective implements AfterViewInit {
  private static readonly MARGIN = 8;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  ngAfterViewInit(): void {
    const el: HTMLElement = this.host.nativeElement;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0) {
      return;
    }
    const viewport = document.documentElement.clientWidth;
    const margin = KeepOnScreenDirective.MARGIN;
    let shift = 0;
    if (rect.left < margin) {
      shift = margin - rect.left;
    } else if (rect.right > viewport - margin) {
      shift = viewport - margin - rect.right;
    }
    if (shift !== 0) {
      el.style.setProperty('--keep-on-screen-shift', `${Math.round(shift)}px`);
    }
  }
}
