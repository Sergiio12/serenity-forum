import { signal } from '@angular/core';
import { Observable } from 'rxjs';

import { Page } from '../../core/models/api.models';

/**
 * A member's history (threads opened, messages written) as the profile walks
 * it: the profile payload brings a five-item preview, and the first «Cargar
 * más» replaces it with real pages from `/api/members/{u}/threads|posts`.
 * Pure state, so the page component stays small and the logic is testable
 * without a template.
 */
export class PagedHistory<T> {
  static readonly PAGE_SIZE = 20;

  readonly items = signal<T[]>([]);
  readonly loading = signal(false);
  /** Total reported by the server once a page arrived; null until then. */
  readonly total = signal<number | null>(null);
  private nextPage = 0;
  private generation = 0;

  reset(): void {
    this.generation++;
    this.items.set([]);
    this.total.set(null);
    this.loading.set(false);
    this.nextPage = 0;
  }

  /** The loaded pages, or the preview from the profile until the first page arrives. */
  shown(preview: T[]): T[] {
    return this.items().length > 0 ? this.items() : preview;
  }

  /** Whether the member has more than what is on screen (the profile already knows the total). */
  hasMore(preview: T[], knownTotal: number): boolean {
    return this.shown(preview).length < (this.total() ?? knownTotal);
  }

  /** Fetches the next page; a page in flight is never requested twice. */
  load(fetch: (page: number, size: number) => Observable<Page<T>>): void {
    if (this.loading()) {
      return;
    }
    this.loading.set(true);
    const page = this.nextPage;
    const generation = this.generation;
    fetch(page, PagedHistory.PAGE_SIZE).subscribe({
      next: (result) => {
        if (generation !== this.generation) { return; }
        this.items.update((previous) => (page === 0 ? result.items : [...previous, ...result.items]));
        this.total.set(result.totalElements);
        this.nextPage = page + 1;
        this.loading.set(false);
      },
      error: () => { if (generation === this.generation) { this.loading.set(false); } },
    });
  }
}
