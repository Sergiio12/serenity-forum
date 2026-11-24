import { DestroyRef, signal } from '@angular/core';
import { Observable, Observer, Subscription, finalize, take } from 'rxjs';

/** Optional cleanup for callbacks holding a view or authorization scope. */
export type PendingObserver<T> = Partial<Observer<T>> & { dispose?: () => void };

/**
 * Tracks mutations by target. Conflicting actions on one target cannot be
 * confirmed or sent twice, while unrelated rows can proceed independently.
 * Its owner determines the lifetime: use a longer-lived owner when a POST must
 * remain locked after a view closes, since unsubscribing cannot undo the request.
 */
export class PendingActions {
  private readonly active = signal<Readonly<Record<string, string>>>({});
  private readonly confirming = new Set<string>();
  private readonly subscriptions = new Set<Subscription>();

  constructor(private readonly destroyRef: DestroyRef) {
    destroyRef.onDestroy(() => {
      for (const subscription of this.subscriptions) { subscription.unsubscribe(); }
      this.subscriptions.clear();
      this.confirming.clear();
    });
  }

  /** With no action, tells whether any mutation on this target is in flight. */
  busy(key: string, action?: string): boolean {
    const current = this.active()[key];
    return action === undefined ? current !== undefined : current === action;
  }

  /** True only for the other controls that conflict with the action in flight. */
  blocked(key: string, action: string): boolean {
    const current = this.active()[key];
    return current !== undefined && current !== action;
  }

  run<T>(key: string, action: string, source: () => Observable<T>, observer: PendingObserver<T>): boolean {
    return this.runMany([key], action, source, observer);
  }

  /** Reserve every target together, so a batch cannot overlap a single-item action. */
  runMany<T>(keys: readonly string[], action: string, source: () => Observable<T>, observer: PendingObserver<T>): boolean {
    const targets = [...new Set(keys)];
    if (!this.available(targets)) { observer.dispose?.(); return false; }
    this.active.update((current) => {
      const next = { ...current };
      targets.forEach((key) => { next[key] = action; });
      return next;
    });
    // A holder is registered before subscribing so even synchronous sources and
    // destruction during a callback cannot leave a dangling subscription.
    const subscription = new Subscription();
    this.subscriptions.add(subscription);
    try {
      subscription.add(source().pipe(take(1), finalize(() => {
        this.clear(targets);
        this.subscriptions.delete(subscription);
        observer.dispose?.();
      })).subscribe({
        next: (value) => { if (!this.destroyRef.destroyed) { observer.next?.(value); } },
        error: (error) => { if (!this.destroyRef.destroyed) { observer.error?.(error); } },
        complete: () => { if (!this.destroyRef.destroyed) { observer.complete?.(); } },
      }));
    } catch (error) {
      subscription.unsubscribe();
      this.subscriptions.delete(subscription);
      this.clear(targets);
      observer.dispose?.();
      throw error;
    }
    return true;
  }

  confirm<T>(key: string, action: string, ask: () => Promise<boolean>, valid: () => boolean,
    source: () => Observable<T>, observer: PendingObserver<T>): Promise<boolean> {
    return this.confirmMany([key], action, ask, valid, source, observer);
  }

  /** The same reservation also holds while a batch confirmation is open. */
  async confirmMany<T>(keys: readonly string[], action: string, ask: () => Promise<boolean>, valid: () => boolean,
    source: () => Observable<T>, observer: PendingObserver<T>): Promise<boolean> {
    const targets = [...new Set(keys)];
    if (!this.available(targets)) { observer.dispose?.(); return false; }
    targets.forEach((key) => this.confirming.add(key));
    let accepted: boolean;
    try { accepted = await ask(); }
    catch (error) { observer.dispose?.(); throw error; }
    finally { targets.forEach((key) => this.confirming.delete(key)); }
    if (!accepted || this.destroyRef.destroyed || !valid()) { observer.dispose?.(); return false; }
    return this.runMany(targets, action, source, observer);
  }

  private available(targets: readonly string[]): boolean {
    return !this.destroyRef.destroyed && targets.length > 0
      && targets.every((key) => !this.busy(key) && !this.confirming.has(key));
  }

  private clear(targets: readonly string[]): void {
    this.active.update((current) => {
      const next = { ...current };
      targets.forEach((key) => { delete next[key]; });
      return next;
    });
  }
}
