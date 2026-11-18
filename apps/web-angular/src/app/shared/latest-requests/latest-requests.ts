import { DestroyRef } from '@angular/core';
import { Observable, Observer, Subscription } from 'rxjs';

/**
 * Latest read wins within each key. Independent keys can load at the same
 * time; replacing one cancels its old subscription without affecting the
 * others. Destroying the owning component cancels every outstanding read.
 *
 * Only use this for reads: unsubscribing cannot undo a mutation that has
 * already reached the server.
 */
export class LatestRequests {
  private readonly pending = new Map<string, { subscription: Subscription | null }>();
  private destroyed = false;

  constructor(destroyRef: DestroyRef) {
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      const entries = [...this.pending.values()];
      this.pending.clear();
      for (const entry of entries) { entry.subscription?.unsubscribe(); }
    });
  }

  run<T>(key: string, source: Observable<T>, observer: Partial<Observer<T>>): void {
    if (this.destroyed) { return; }
    const previous = this.pending.get(key);
    const entry: { subscription: Subscription | null } = { subscription: null };
    // Invalidate before unsubscribing: a teardown must not be able to update
    // the new view. The identity check also handles synchronous sources.
    this.pending.set(key, entry);
    previous?.subscription?.unsubscribe();
    const current = () => this.pending.get(key) === entry;
    const subscription = source.subscribe({
      next: (value) => { if (current()) { observer.next?.(value); } },
      error: (error) => {
        if (current()) { this.pending.delete(key); observer.error?.(error); }
      },
      complete: () => {
        if (current()) { this.pending.delete(key); observer.complete?.(); }
      },
    });
    // A synchronous next handler may have started another request with this
    // key before subscribe() returned. Never overwrite that newer handle.
    if (current()) { entry.subscription = subscription; } else { subscription.unsubscribe(); }
  }

  cancel(key: string): void {
    const entry = this.pending.get(key);
    this.pending.delete(key);
    entry?.subscription?.unsubscribe();
  }
}
