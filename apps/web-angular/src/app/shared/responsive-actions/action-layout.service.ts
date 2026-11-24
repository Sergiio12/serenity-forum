import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/**
 * At this width the forum's action groups have room to wrap without hiding
 * their commands in overflow menus. Smaller screens keep the compact menus.
 */
export const EXPANDED_ACTIONS_QUERY = '(min-width: 60em)';

@Injectable({ providedIn: 'root' })
export class ActionLayoutService {
  private readonly expandedState = signal(false);
  private readonly beforeChange = new Set<(expanded: boolean) => void>();
  readonly expanded = this.expandedState.asReadonly();

  /** Notify action groups before their current DOM is removed. */
  onBeforeChange(listener: (expanded: boolean) => void): () => void {
    this.beforeChange.add(listener);
    return () => this.beforeChange.delete(listener);
  }

  constructor() {
    const window = inject(DOCUMENT).defaultView;
    const destroyRef = inject(DestroyRef);
    if (!window || typeof window.matchMedia !== 'function') { return; }
    const query = window.matchMedia(EXPANDED_ACTIONS_QUERY);
    this.expandedState.set(query.matches);
    const update = (event: MediaQueryListEvent): void => {
      if (event.matches === this.expandedState()) { return; }
      this.beforeChange.forEach((listener) => listener(event.matches));
      this.expandedState.set(event.matches);
    };
    query.addEventListener('change', update);
    destroyRef.onDestroy(() => query.removeEventListener('change', update));
  }
}
