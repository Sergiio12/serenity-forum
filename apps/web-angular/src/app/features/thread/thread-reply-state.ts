import { DestroyRef, Injectable, effect, inject, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, tap } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { DraftStore } from '../../core/draft-store';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { Post, ThreadDetail } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { sessionIdentity } from '../../core/session-identity';
import { guardPendingResult } from '../../shared/busy/guard-pending-result';
import { PendingActions } from '../../shared/busy/pending-actions';

interface ReplyAttempt { threadId: number; session: string; version: number; content: string }
interface ReplyView {
  thread: () => ThreadDetail | null;
  loading: () => boolean;
  viewerCurrent: () => boolean;
  text: () => string;
  clear: () => void;
  published: (post: Post) => void;
  previousPublished: (cleared: boolean) => void;
}
const keyOf = (id: number): string => JSON.stringify(['thread-reply', id]);

/** A sent reply stays locked when the author leaves; drafts change only for the same session and version. */
@Injectable({ providedIn: 'root' })
export class ThreadReplyOperations {
  private readonly auth = inject(AuthStore);
  private readonly drafts = inject(DraftStore);
  readonly pending = new PendingActions(inject(DestroyRef));
  private readonly completions = new Subject<ReplyAttempt>();
  readonly changed = this.completions.asObservable();
  private readonly versions = new Map<number, number>();
  private session = sessionIdentity(this.auth);

  constructor() {
    effect(() => {
      const session = sessionIdentity(this.auth);
      untracked(() => this.sync(session));
    });
  }

  edited(threadId: number): void {
    this.sync(sessionIdentity(this.auth));
    this.versions.set(threadId, (this.versions.get(threadId) ?? 0) + 1);
  }

  attempt(threadId: number, content: string): ReplyAttempt {
    this.sync(sessionIdentity(this.auth));
    return { threadId, content, session: this.session, version: this.versions.get(threadId) ?? 0 };
  }

  unchanged(attempt: ReplyAttempt): boolean {
    return attempt.session === sessionIdentity(this.auth) && attempt.session === this.session
      && (this.versions.get(attempt.threadId) ?? 0) === attempt.version;
  }

  /** Only remove the exact draft that succeeded, not a subsequent edit or another account's text. */
  clearSentDraft(attempt: ReplyAttempt): void {
    const key = 'reply.' + attempt.threadId;
    if (this.unchanged(attempt) && this.drafts.load(key).trim() === attempt.content) { this.drafts.save(key, ''); }
  }

  invalidate(attempt: ReplyAttempt): void { this.completions.next(attempt); }

  private sync(session: string): void {
    if (this.session !== session) { this.session = session; this.versions.clear(); }
  }
}

/** View callbacks expire on navigation; the root operation keeps the actual POST alive. */
@Injectable()
export class ThreadReplyState {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly destroy = inject(DestroyRef);
  private readonly operations = inject(ThreadReplyOperations);
  private controller = new AbortController();
  private view: ReplyView | null = null;
  private readonly queued = new Map<number, ReplyAttempt>();

  constructor() {
    this.operations.changed.pipe(takeUntilDestroyed(this.destroy)).subscribe((attempt) => this.invalidate(attempt));
    this.destroy.onDestroy(() => { this.controller.abort(); this.view = null; });
  }

  connect(view: ReplyView): void { this.view = view; }
  resetContext(): void { this.controller.abort(); this.controller = new AbortController(); }
  edited(threadId: number): void { this.operations.edited(threadId); }
  busy(threadId: number): boolean { return this.operations.pending.busy(keyOf(threadId)); }

  loaded(): void {
    const pending = [...this.queued.values()];
    this.queued.clear();
    pending.forEach((attempt) => this.invalidate(attempt));
  }

  send(threadId: number, content: string, sensitive: boolean): void {
    const view = this.view;
    if (!view || view.loading() || !view.viewerCurrent() || view.thread()?.id !== threadId
        || !this.auth.isAuthenticated() || this.busy(threadId)) { return; }
    const attempt = this.operations.attempt(threadId, content);
    const signal = this.controller.signal;
    const valid = () => !this.destroy.destroyed && !signal.aborted && this.auth.isAuthenticated()
      && sessionIdentity(this.auth) === attempt.session && this.view?.thread()?.id === threadId && !this.view.loading();
    const operations = this.operations;
    const api = this.api;
    let succeeded = false;
    operations.pending.run(keyOf(threadId), 'reply', () => api.reply(threadId, content, sensitive).pipe(tap(() => {
      succeeded = true;
      operations.clearSentDraft(attempt);
    })), guardPendingResult([signal], valid, () => { if (succeeded) { operations.invalidate(attempt); } }, {
      next: (post) => {
        if (operations.unchanged(attempt) && this.view?.text().trim() === content) { this.view.clear(); }
        this.view?.published(post);
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo publicar la respuesta.'))),
    }));
  }

  private invalidate(attempt: ReplyAttempt): void {
    const view = this.view;
    if (!view || attempt.session !== sessionIdentity(this.auth)) { return; }
    if (view.loading()) { this.queued.set(attempt.threadId, attempt); return; }
    if (view.thread()?.id !== attempt.threadId) { return; }
    const cleared = this.operations.unchanged(attempt) && view.text().trim() === attempt.content;
    if (cleared) { view.clear(); }
    view.previousPublished(cleared);
  }
}
