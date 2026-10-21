import { Directive, ElementRef, HostListener, inject } from '@angular/core';

/**
 * Keyboard of a `role="menu"`: the arrow keys walk its enabled
 * `role="menuitem"` entries in a loop and Home/End jump to the ends, as the
 * WAI-ARIA menu pattern asks. Attach it to the element that holds the items;
 * opening, closing and returning focus stay with the component.
 */
@Directive({
  selector: '[appMenuKeys]',
  standalone: true,
})
export class MenuKeysDirective {
  private static readonly KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End'];

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!MenuKeysDirective.KEYS.includes(event.key)) {
      return;
    }
    const items = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'));
    if (items.length === 0) {
      return;
    }
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'Home' ? 0
        : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % items.length
        : (current - 1 + items.length) % items.length;
    items[next].focus();
  }
}
