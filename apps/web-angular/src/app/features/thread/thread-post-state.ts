import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { Post, ReactionKind, ThreadDetail } from '../../core/models/api.models';
import { sessionIdentity } from '../../core/session-identity';
import { guardPendingResult } from '../../shared/busy/guard-pending-result';
import { PendingActions } from '../../shared/busy/pending-actions';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { withReaction } from './thread-page';

type Action = 'reaction' | 'thanks';
interface Change { threadId: number; postId: number; action: Action }
interface Scope extends Change { page: number; session: string; signal: AbortSignal }
interface ThreadPostView {
  thread: () => ThreadDetail | null;
  page: () => number;
  loading: () => boolean;
  replace: (post: Post) => void;
  sessionChanged: () => void;
  refreshFailed: () => void;
}
const keyOf = (change: Pick<Change, 'postId' | 'action'>): string => JSON.stringify(['thread-post', change.action, change.postId]);

/** Writes outlive a view: leaving a thread cannot undo a POST already received by the server. */
@Injectable({ providedIn: 'root' })
export class ThreadPostOperations {
  readonly pending = new PendingActions(inject(DestroyRef));
  private readonly invalidations = new Subject<Change>();
  readonly changed = this.invalidations.asObservable();
  invalidate(change: Change): void { this.invalidations.next(change); }
}

/** Per-view optimistic reactions and thanks, isolated by page and signed-in session. */
@Injectable()
export class ThreadPostState {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly destroy = inject(DestroyRef);
  private readonly operations = inject(ThreadPostOperations);
  private readonly requests = new LatestRequests(this.destroy);
  private readonly refreshing = signal<ReadonlySet<string>>(new Set());
  private readonly queued = new Map<string, Change>();
  private controller = new AbortController();
  private identity = sessionIdentity(this.auth);
  private readonly loadedIdentity = signal(this.identity);
  private view: ThreadPostView | null = null;

  /** Never present the previous viewer's pressed state as the new viewer's. */
  readonly viewerCurrent = computed(() => this.loadedIdentity() === sessionIdentity(this.auth));

  constructor() {
    this.operations.changed.pipe(takeUntilDestroyed(this.destroy)).subscribe((change) => this.invalidate(change));
    effect(() => {
      const identity = sessionIdentity(this.auth);
      untracked(() => {
        if (identity === this.identity) { return; }
        this.identity = identity;
        this.resetContext();
        this.view?.sessionChanged();
      });
    });
    this.destroy.onDestroy(() => { this.controller.abort(); this.view = null; });
  }

  connect(view: ThreadPostView): void { this.view = view; }

  /** A new page invalidates callbacks, not the writes or their locks. */
  resetContext(): void {
    this.controller.abort();
    this.controller = new AbortController();
    for (const key of this.refreshing()) { this.requests.cancel(key); }
    this.refreshing.set(new Set());
  }

  /** Process changes that settled while the foreground page was loading. */
  loaded(): void {
    this.loadedIdentity.set(sessionIdentity(this.auth));
    const pending = [...this.queued.values()];
    this.queued.clear();
    pending.forEach((change) => this.invalidate(change));
  }

  busy(postId: number, action: Action): boolean {
    const key = keyOf({ postId, action });
    return this.operations.pending.busy(key) || this.refreshing().has(key);
  }

  react(post: Post, type: ReactionKind): boolean {
    const scope = this.capture(post.id, 'reaction');
    if (!scope || this.busy(post.id, 'reaction')) { return false; }
    const current = this.find(post.id)!;
    const previous = { reactionScore: current.reactionScore, myReaction: current.myReaction,
      reactions: current.reactions.map((entry) => ({ ...entry })) };
    const operations = this.operations;
    const change: Change = { threadId: scope.threadId, postId: post.id, action: 'reaction' };
    return operations.pending.run(keyOf(change), 'reaction', () => {
      this.view?.replace(withReaction(current, type));
      return this.api.react(current.publicKey || current.id, type);
    }, guardPendingResult([scope.signal], () => this.current(scope), () => operations.invalidate(change), {
      next: (result) => this.update(post.id, result),
      error: () => {
        this.update(post.id, previous);
        this.toast.error(this.i18n.t('No se pudo registrar la reacción.'));
      },
    }));
  }

  thank(post: Post): boolean {
    const scope = this.capture(post.id, 'thanks');
    if (!scope || this.busy(post.id, 'thanks')) { return false; }
    const current = this.find(post.id)!;
    const previous = { thanksCount: current.thanksCount, thankedByMe: current.thankedByMe };
    const thanked = current.thankedByMe === true;
    const operations = this.operations;
    const change: Change = { threadId: scope.threadId, postId: post.id, action: 'thanks' };
    return operations.pending.run(keyOf(change), 'thanks', () => {
      this.update(post.id, { thankedByMe: !thanked,
        thanksCount: Math.max(0, (current.thanksCount ?? 0) + (thanked ? -1 : 1)) });
      return this.api.thank(current.publicKey || current.id);
    }, guardPendingResult([scope.signal], () => this.current(scope), () => operations.invalidate(change), {
      next: (result) => this.update(post.id, result),
      error: () => {
        this.update(post.id, previous);
        this.toast.error(this.i18n.t('No se pudo registrar el agradecimiento.'));
      },
    }));
  }

  private find(id: number): Post | undefined { return this.view?.thread()?.posts.items.find((item) => item.id === id); }

  private update(id: number, fields: Partial<Post>): void {
    const current = this.find(id);
    if (current) { this.view?.replace({ ...current, ...fields }); }
  }

  private capture(postId: number, action: Action): Scope | null {
    const view = this.view;
    const thread = view?.thread();
    if (!view || !thread || view.loading() || !this.auth.isAuthenticated() || !this.viewerCurrent() || !this.find(postId)) {
      return null;
    }
    return { threadId: thread.id, postId, action, page: view.page(), session: sessionIdentity(this.auth),
      signal: this.controller.signal };
  }

  private current(scope: Scope): boolean {
    return !this.destroy.destroyed && !scope.signal.aborted && this.viewerCurrent()
      && scope.session === sessionIdentity(this.auth) && this.view?.thread()?.id === scope.threadId
      && this.view.page() === scope.page && !this.view.loading() && !!this.find(scope.postId);
  }

  /** Read only the changed fields; an unrelated reaction, thanks or edit must survive. */
  private invalidate(change: Change): void {
    const view = this.view;
    if (!view || this.destroy.destroyed) { return; }
    if (view.loading() || !this.viewerCurrent()) { this.queued.set(keyOf(change), change); return; }
    if (view.thread()?.id !== change.threadId || !this.find(change.postId)) { return; }
    const scope: Scope = { ...change, page: view.page(), session: sessionIdentity(this.auth), signal: this.controller.signal };
    const key = keyOf(change);
    this.refreshing.update((current) => new Set(current).add(key));
    this.requests.run(key, this.api.thread(change.threadId, scope.page), {
      next: (fresh) => {
        if (!this.current(scope)) { return; }
        const post = fresh.posts.items.find((item) => item.id === change.postId);
        if (!post) { view.refreshFailed(); return; }
        this.update(change.postId, change.action === 'reaction'
          ? { reactionScore: post.reactionScore, myReaction: post.myReaction, reactions: post.reactions }
          : { thanksCount: post.thanksCount, thankedByMe: post.thankedByMe });
      },
      error: () => {
        this.finishRefresh(key);
        if (this.current(scope)) { view.refreshFailed(); }
      },
      complete: () => this.finishRefresh(key),
    });
  }

  private finishRefresh(key: string): void {
    this.refreshing.update((current) => { const next = new Set(current); next.delete(key); return next; });
  }
}
