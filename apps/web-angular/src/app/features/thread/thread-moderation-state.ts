import { DestroyRef, Injectable, effect, inject, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmScope } from '../../core/confirm.service';
import { ThreadDetail } from '../../core/models/api.models';
import { sessionIdentity } from '../../core/session-identity';
import { PendingActions } from '../../shared/busy/pending-actions';

export interface ThreadModerationToken { id: number; page: number; session: string; signal: AbortSignal }
interface ThreadModerationPage {
  thread: () => ThreadDetail | null;
  page: () => number;
  loading: () => boolean;
  refresh: () => void;
  clearSelection: () => void;
}
export const threadModerationKey = (id: number): string => JSON.stringify(['thread-moderation', id]);

/** A write cannot be undone by leaving the page: its lock lives until the server answers. */
@Injectable({ providedIn: 'root' })
export class ThreadModerationOperations {
  readonly pending = new PendingActions(inject(DestroyRef));
  private readonly dirty = new Set<number>();
  private readonly changes = new Subject<number>();
  readonly changed = this.changes.asObservable();

  busy(id: number): boolean { return this.pending.busy(threadModerationKey(id)); }
  invalidate(id: number): void { this.dirty.add(id); this.changes.next(id); }
  consume(id: number): boolean { return this.dirty.delete(id); }
}

/**
 * A page, session and permission own questions and callbacks, not submitted
 * writes. A stale result marks the thread dirty, even if no page is mounted;
 * a fresh page then rereads rather than adopting another viewer's response.
 */
@Injectable()
export class ThreadModerationView {
  private readonly auth = inject(AuthStore);
  private readonly destroy = inject(DestroyRef);
  private readonly operations = inject(ThreadModerationOperations);
  private controller = new AbortController();
  private identity = sessionIdentity(this.auth);
  private granted = this.auth.canModerateContent();
  private page: ThreadModerationPage | null = null;
  private loadedThread: number | null = null;

  constructor() {
    this.operations.changed.pipe(takeUntilDestroyed(this.destroy)).subscribe((id) => this.refreshIfVisible(id));
    effect(() => {
      const identity = sessionIdentity(this.auth);
      const granted = this.auth.canModerateContent();
      untracked(() => {
        if (identity === this.identity && granted === this.granted) { return; }
        this.identity = identity; this.granted = granted;
        this.resetContext(); this.page?.clearSelection();
      });
    });
    this.destroy.onDestroy(() => { this.controller.abort(); this.page = null; });
  }

  connect(page: ThreadModerationPage): void { this.page = page; }
  thread(): ThreadDetail | null { return this.page?.thread() ?? null; }
  contextSignal(): AbortSignal { return this.controller.signal; }

  /** Invalidate questions and callbacks before the next page request starts. */
  resetContext(): void { this.controller.abort(); this.controller = new AbortController(); }

  /** Consume invalidations which arrived while the page was loading or absent. */
  loaded(): void {
    const thread = this.page?.thread();
    if (!thread) { return; }
    if (this.loadedThread !== null && this.loadedThread !== thread.id) { this.page?.clearSelection(); }
    this.loadedThread = thread.id;
    this.refreshIfVisible(thread.id);
  }

  capture(): ThreadModerationToken | null {
    const page = this.page;
    const thread = page?.thread();
    const identity = sessionIdentity(this.auth);
    if (!page || !thread || page.loading() || page.page() !== thread.posts.page || !this.auth.isAuthenticated()
        || !this.granted || !this.auth.canModerateContent() || identity !== this.identity || this.destroy.destroyed) {
      return null;
    }
    return { id: thread.id, page: page.page(), session: identity, signal: this.controller.signal };
  }

  current(token: ThreadModerationToken): boolean {
    const page = this.page;
    return !this.destroy.destroyed && !token.signal.aborted && !!page && !page.loading()
      && page.thread()?.id === token.id && page.page() === token.page && page.thread()?.posts.page === token.page
      && this.auth.isAuthenticated() && this.granted && this.auth.canModerateContent()
      && this.identity === token.session && sessionIdentity(this.auth) === token.session;
  }

  confirmation(token: ThreadModerationToken, valid: () => boolean, signals: readonly AbortSignal[] = []): ConfirmScope {
    return { isCurrent: valid, signals: [token.signal, ...signals] };
  }

  private refreshIfVisible(id: number): void {
    const page = this.page;
    if (!page || page.loading() || page.thread()?.id !== id || !this.operations.consume(id)) { return; }
    page.refresh();
  }
}
