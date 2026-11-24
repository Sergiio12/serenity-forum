import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, take } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { SafetyOutcome, SafetySignal } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { SafetyApi } from '../../core/safety-api.service';
import { moderationSession } from './moderation-session';

export interface SafetyReviewDraft { readonly outcome: SafetyOutcome; readonly note: string }
export interface SafetyReviewResult {
  readonly key: string;
  readonly reviewed: SafetySignal | null;
  /** The response belongs to an earlier scope; consumers may only re-fetch. */
  readonly stale?: boolean;
}

interface Attempt {
  session: number;
  generation: number;
  draft: SafetyReviewDraft | null;
}

/**
 * A review may already have reached the server when its view is closed.
 * Keep the target locked across navigation until the response arrives, and
 * never attribute a previous session's result or private draft to another.
 */
@Injectable({ providedIn: 'root' })
export class SafetyReviewCoordinator {
  private readonly api = inject(SafetyApi);
  private readonly auth = inject(AuthStore);
  private readonly toast = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly active = signal<ReadonlyMap<string, Attempt>>(new Map());
  private readonly drafts = signal<ReadonlyMap<string, SafetyReviewDraft>>(new Map());
  private readonly resultSource = new Subject<SafetyReviewResult>();
  readonly results = this.resultSource.asObservable();
  private scope = moderationSession(this.auth);
  private allowed = this.auth.can('moderation.safety');
  private generation = 0;

  constructor() {
    effect(() => {
      moderationSession(this.auth);
      this.auth.can('moderation.safety');
      untracked(() => this.reconcile());
    });
  }

  /** A key remains locked even if the original reviewer signs out. */
  pending(key: string): boolean { return this.active().has(key); }

  /** Only the current session's review blocks its other controls. */
  busyForSession(): boolean {
    const session = moderationSession(this.auth);
    if (!this.auth.can('moderation.safety')) { return false; }
    return [...this.active().values()].some((attempt) => attempt.session === session && attempt.generation === this.generation);
  }

  draft(key: string): SafetyReviewDraft | null {
    const draft = this.drafts().get(key) ?? null;
    return this.currentScope() ? draft : null;
  }

  /** Preserve an unsent draft across view changes, without using browser storage. */
  rememberDraft(key: string, draft: SafetyReviewDraft): void {
    this.reconcile();
    if (!this.currentScope() || this.pending(key)) { return; }
    if (!draft.note.trim() && draft.outcome === 'SUPPORT_OFFERED') { this.discardDraft(key); return; }
    this.drafts.update((previous) => new Map(previous).set(key, { ...draft }));
  }

  /** Called on teardown too, before another permission effect can run. */
  syncAccess(): void { this.reconcile(); }

  discardDraft(key: string): void {
    this.drafts.update((previous) => {
      if (!previous.has(key)) { return previous; }
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
  }

  start(key: string, draft: SafetyReviewDraft): boolean {
    this.reconcile();
    if (!this.currentScope() || this.pending(key) || this.busyForSession()) { return false; }
    const attempt: Attempt = { session: this.scope, generation: this.generation, draft: { ...draft } };
    this.active.update((previous) => new Map(previous).set(key, attempt));
    const finish = (reviewed: SafetySignal | null, error?: unknown): void => {
      this.reconcile();
      if (this.active().get(key) !== attempt) { return; }
      this.active.update((previous) => {
        const next = new Map(previous);
        next.delete(key);
        return next;
      });
      if (this.destroyRef.destroyed || !this.currentScope()) { return; }
      if (attempt.session !== this.scope || attempt.generation !== this.generation) {
        // No old outcome, note or feedback crosses the boundary; the current
        // view may safely re-fetch because the server could have applied it.
        this.resultSource.next({ key, reviewed: null, stale: true });
        return;
      }
      if (reviewed) {
        this.discardDraft(key);
        this.resultSource.next({ key, reviewed });
        this.toast.success(this.i18n.t('Señal revisada. Gracias por mirar.'));
      } else {
        if (attempt.draft) { this.drafts.update((previous) => new Map(previous).set(key, attempt.draft!)); }
        this.resultSource.next({ key, reviewed: null });
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo registrar la revisión.')));
      }
    };
    try {
      this.api.review(key, draft.outcome, draft.note.trim() || null)
        .pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe({
          next: (reviewed) => finish(reviewed),
          error: (error) => finish(null, error),
          complete: () => finish(null),
        });
    } catch (error) {
      finish(null, error);
    }
    return true;
  }

  private currentScope(): boolean {
    return this.allowed && this.auth.can('moderation.safety') && this.scope === moderationSession(this.auth);
  }

  private reconcile(): void {
    const session = moderationSession(this.auth);
    const allowed = this.auth.can('moderation.safety');
    if (session !== this.scope || (this.allowed && !allowed)) {
      this.generation++;
      this.drafts.set(new Map());
      // The HTTP operation may still complete on the server. Keep its key
      // locked, but discard our copy of its note and outcome immediately.
      const active = new Map(this.active());
      for (const attempt of active.values()) { attempt.draft = null; }
      this.active.set(active);
    }
    this.scope = session;
    this.allowed = allowed;
  }
}
