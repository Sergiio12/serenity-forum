import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, finalize, take } from 'rxjs';

import { BulkReportAction } from '../../core/models/api.models';
import { PendingActions, PendingObserver } from '../../shared/busy/pending-actions';
import { QueueKey } from './moderation-queue-session';

/**
 * POSTs can already have reached the server when a view disappears. Keep
 * their locks until they settle, across navigation and account changes.
 */
@Injectable({ providedIn: 'root' })
export class ModerationOperations {
  private readonly destroy = inject(DestroyRef);
  readonly pending = new PendingActions(this.destroy);
  readonly bulkBusy = signal<BulkReportAction | null>(null);
  readonly decisions = signal<Readonly<Record<number, BulkReportAction>>>({});
  readonly anyDecision = computed(() => Object.keys(this.decisions()).length > 0);
  readonly destroying = signal<number | null>(null);
  private readonly changes = new Subject<QueueKey>();
  readonly changed = this.changes.asObservable();

  /** A new view must reread after a request belonging to a destroyed/old scope finishes. */
  invalidate(key: QueueKey): void { this.changes.next(key); }

  decide<T>(id: number, action: BulkReportAction, source: () => Observable<T>, observer: PendingObserver<T>): boolean {
    if (this.decisions()[id] || this.bulkBusy() !== null || this.destroying() === id) { observer.dispose?.(); return false; }
    this.decisions.update((current) => ({ ...current, [id]: action }));
    this.run(source, observer, () => this.decisions.update((current) => {
      const next = { ...current }; delete next[id]; return next;
    }));
    return true;
  }

  bulk<T>(ids: readonly number[], action: BulkReportAction, source: () => Observable<T>, observer: PendingObserver<T>): boolean {
    if (this.bulkBusy() !== null || this.anyDecision() || (this.destroying() !== null && ids.includes(this.destroying()!))) {
      observer.dispose?.(); return false;
    }
    this.bulkBusy.set(action);
    this.run(source, observer, () => this.bulkBusy.set(null));
    return true;
  }

  deletePost<T>(id: number, source: () => Observable<T>, observer: PendingObserver<T>): boolean {
    if (this.destroying() !== null || this.decisions()[id] || this.bulkBusy() !== null) { observer.dispose?.(); return false; }
    this.destroying.set(id);
    this.run(source, observer, () => this.destroying.set(null));
    return true;
  }

  private run<T>(source: () => Observable<T>, observer: PendingObserver<T>, release: () => void): void {
    let released = false;
    const finish = () => { if (!released) { released = true; release(); } };
    try {
      source().pipe(take(1), takeUntilDestroyed(this.destroy), finalize(() => { finish(); observer.dispose?.(); })).subscribe({
        next: (value) => { finish(); observer.next?.(value); },
        error: (error) => { finish(); observer.error?.(error); },
        complete: () => { finish(); observer.complete?.(); },
      });
    } catch (error) {
      finish(); observer.error?.(error); observer.dispose?.();
    }
  }
}
