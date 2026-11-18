import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, computed, effect, inject, output, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import {
  Page,
  SafetyOutcome,
  SafetyOverview,
  SafetySignal,
  SafetySignalStatus,
} from '../../core/models/api.models';
import { SafetyApi } from '../../core/safety-api.service';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService, tk } from '../../core/i18n/i18n.service';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { SafetyReviewCoordinator, SafetyReviewResult } from './safety-review-coordinator';
import { moderationSession } from './moderation-session';
import { queueRecoveryPage } from './queue-page';
import { QueuePageStatusComponent } from './queue-page-status.component';

/** What the reviewer can record, in the order the team reads them. */
export const SAFETY_OUTCOMES: ReadonlyArray<{ value: SafetyOutcome; label: string; hint: string }> = [
  { value: 'SUPPORT_OFFERED', label: tk('Apoyo ofrecido'), hint: tk('Alguien del equipo ha escrito a la persona.') },
  { value: 'ESCALATED', label: tk('Escalado'), hint: tk('Derivado a quien corresponda fuera de la cola.') },
  { value: 'NO_ACTION', label: tk('Sin acción'), hint: tk('Visto; el contexto no pedía nada más.') },
  { value: 'FALSE_POSITIVE', label: tk('Falsa alarma'), hint: tk('La frase no significaba lo que parecía.') },
];

const OUTCOME_LABEL: Record<SafetyOutcome, string> = {
  SUPPORT_OFFERED: tk('Apoyo ofrecido'),
  ESCALATED: tk('Escalado'),
  NO_ACTION: tk('Sin acción'),
  FALSE_POSITIVE: tk('Falsa alarma'),
};

const CONTENT_LABEL: Record<SafetySignal['contentType'], string> = {
  POST: tk('mensaje'),
  PROFILE_POST: tk('publicación en un muro'),
  PROFILE_COMMENT: tk('comentario en un muro'),
};

/**
 * The safety queue of the moderation console: messages whose words may mean
 * a member is at risk, strongest and oldest first. A person reads the live
 * excerpt in context, reaches out if it is warranted and records what was
 * done. Nothing here edits, hides or sanctions: it only organises care.
 */
@Component({
  selector: 'app-safety-queue',
  standalone: true,
  imports: [BusyDirective, FormsModule, RouterLink, AvatarComponent, AppIconComponent, MemberHoverDirective, PaginationComponent,
    QueuePageStatusComponent, RelativeTimePipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './safety-queue.component.html',
  styleUrl: './safety-queue.component.scss',
})
export class SafetyQueueComponent {
  private readonly i18n = inject(I18nService);
  private readonly api = inject(SafetyApi);
  private readonly auth = inject(AuthStore);
  private readonly reviews = inject(SafetyReviewCoordinator);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly requests = new LatestRequests(this.destroyRef);
  private readonly rowFocus = new RowFocus('#moderation-safety-title', this.document, true);
  private readonly queueFailureFocus = new RowFocus('.safety-panel .queue-failed button', this.document, true);
  private readonly reviewFocus = new RowFocus('.moderation-navigation [aria-current="page"]', this.document, true);
  private readonly title = viewChild<ElementRef<HTMLElement>>('safetyTitle');
  private readonly queueRetry = viewChild<ElementRef<HTMLButtonElement>>('queueRetry');
  private readonly queueRefresh = viewChild<ElementRef<HTMLButtonElement>>('queueRefresh');
  private readonly scope = signal(moderationSession(this.auth));
  private hadSafety = this.auth.can('moderation.safety');
  private generation = 0;
  /** Keep the console badge in sync when a reviewer closes a signal. */
  readonly overviewChanged = output<SafetyOverview>();

  readonly outcomes = SAFETY_OUTCOMES;
  readonly status = signal<SafetySignalStatus | null>('OPEN');
  /** Latest requested page, including while the previous page is still cached. */
  private readonly requestedPage = signal(0);
  readonly page = signal<Page<SafetySignal> | null>(null);
  readonly overview = signal<SafetyOverview | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  private readonly staleKeys = signal<ReadonlySet<string>>(new Set());
  /** Signal whose review form is open. */
  readonly reviewing = signal<string | null>(null);
  readonly outcome = signal<SafetyOutcome>('SUPPORT_OFFERED');
  readonly note = signal('');
  readonly saving = computed(() => this.reviews.busyForSession());
  /** Edited here, then transferred to the session-scoped coordinator on teardown. */
  private readonly reviewDrafts = new Map<string, { outcome: SafetyOutcome; note: string }>();

  readonly items = computed(() => this.page()?.items ?? []);
  readonly staleOutsidePage = computed(() => this.staleKeys().size > 0
    && !this.items().some((item) => this.staleKeys().has(item.key)));
  /** Card whose earlier signals are unfolded, and what was loaded for its member. */
  readonly historyOf = signal<string | null>(null);
  readonly history = signal<SafetySignal[]>([]);
  readonly historyLoading = signal(false);
  readonly historyFailed = signal(false);
  readonly previousHistory = computed(() => this.history().filter((item) => item.key !== this.historyOf()));

  constructor() {
    effect(() => {
      moderationSession(this.auth);
      this.auth.can('moderation.safety');
      untracked(() => this.reconcileAccess());
    });
    this.reviews.results.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((result) => this.reviewFinished(result));
    this.destroyRef.onDestroy(() => {
      this.reviews.syncAccess();
      if (this.canShow() && this.hadSafety) {
        this.rememberDraft();
        for (const [key, draft] of this.reviewDrafts) { this.reviews.rememberDraft(key, draft); }
      }
      this.reviewDrafts.clear();
      this.note.set('');
      this.rowFocus.cancel();
      this.queueFailureFocus.cancel();
      this.reviewFocus.cancel();
    });
    this.load(0);
  }

  /** Do not render old-session data while the access effect is still pending. */
  canShow(): boolean { return this.scope() === moderationSession(this.auth) && this.auth.can('moderation.safety'); }
  needsRefresh(key: string): boolean { return this.staleKeys().has(key); }
  reviewPending(key: string): boolean { return this.reviews.pending(key) || this.needsRefresh(key); }
  hasSavedDraft(key: string): boolean { return this.reviewDrafts.has(key) || this.reviews.draft(key) !== null; }

  private reconcileAccess(): void {
    const scope = moderationSession(this.auth);
    const allowed = this.auth.can('moderation.safety');
    const changed = scope !== this.scope();
    const lost = this.hadSafety && !allowed;
    const reload = allowed && (changed || !this.hadSafety);
    if (changed || lost) { this.reviews.syncAccess(); }
    this.scope.set(scope);
    this.hadSafety = allowed;
    if (changed || lost) {
      this.generation++;
      this.requests.cancel('queue');
      this.requests.cancel('overview');
      this.clearHistory();
      this.rowFocus.cancel();
      this.queueFailureFocus.cancel();
      this.reviewFocus.cancel();
      this.page.set(null);
      this.overview.set(null);
      this.status.set('OPEN');
      this.requestedPage.set(0);
      this.loading.set(false);
      this.failed.set(false);
      this.staleKeys.set(new Set());
      this.reviewDrafts.clear();
      this.reviewing.set(null);
      this.outcome.set('SUPPORT_OFFERED');
      this.note.set('');
    }
    if (reload) { this.load(0); }
  }

  private ensureAccess(): boolean {
    if (this.canShow() && this.hadSafety) { return true; }
    this.reconcileAccess();
    return false;
  }

  private current(scope: number, generation: number): boolean {
    if (scope === this.scope() && generation === this.generation && this.canShow()) { return true; }
    this.reconcileAccess();
    return false;
  }

  load(page: number): void {
    if (!this.ensureAccess()) { return; }
    const scope = this.scope();
    const generation = this.generation;
    this.clearHistory();
    this.reviewFocus.cancel();
    this.loadPage(page, scope, generation);
    // Page recovery is part of the same refresh, not another counter read.
    this.requests.run('overview', this.api.overview(), {
      next: (counters) => {
        if (!this.current(scope, generation)) { return; }
        this.overview.set(counters);
        this.overviewChanged.emit(counters);
      },
      error: () => { if (!this.current(scope, generation)) { return; } },
    });
  }

  private loadPage(page: number, scope: number, generation: number): void {
    this.requestedPage.set(page);
    this.loading.set(true);
    this.requests.run('queue', this.api.queue(this.status(), page), {
      next: (result) => {
        if (!this.current(scope, generation)) { return; }
        const lastPage = queueRecoveryPage(result, page);
        if (lastPage !== null) {
          this.loadPage(lastPage, scope, generation);
          return;
        }
        if (this.document.activeElement === this.queueRetry()?.nativeElement) {
          this.title()?.nativeElement.focus();
        }
        this.page.set(result);
        this.staleKeys.set(new Set());
        this.loading.set(false);
        this.failed.set(false);
        this.rowFocus.settle();
      },
      error: () => {
        if (!this.current(scope, generation)) { return; }
        if (this.document.activeElement === this.queueRefresh()?.nativeElement) {
          this.queueFailureFocus.rememberFallback();
        }
        this.loading.set(false);
        this.failed.set(true);
        this.queueFailureFocus.settle();
        this.rowFocus.settle();
      },
    });
  }

  /** Refresh and retry keep the page the person asked for, even after a failed load. */
  reload(): void { if (!this.loading()) { this.load(this.requestedPage()); } }

  goToPage(page: number): void {
    if (!this.ensureAccess() || !Number.isInteger(page) || page < 0) { return; }
    this.rowFocus.cancel();
    this.title()?.nativeElement.focus();
    this.reviewFocus.cancel();
    this.rememberDraft();
    this.clearHistory();
    this.reviewing.set(null);
    this.failed.set(false);
    this.load(page);
  }

  setStatus(status: SafetySignalStatus | null): void {
    if (!this.ensureAccess()) { return; }
    this.rowFocus.cancel();
    this.reviewFocus.cancel();
    this.rememberDraft();
    this.clearHistory();
    this.status.set(status);
    this.reviewing.set(null);
    this.failed.set(false);
    this.load(0);
  }

  private rememberDraft(): void {
    const key = this.reviewing();
    if (key) { this.reviewDrafts.set(key, { outcome: this.outcome(), note: this.note() }); }
  }

  private actionable(key: string): boolean {
    return !this.loading() && !this.failed() && this.items().some((item) => item.key === key && item.status === 'OPEN');
  }

  openReview(signal: SafetySignal): void {
    if (!this.ensureAccess() || this.saving() || this.reviewPending(signal.key) || !this.actionable(signal.key)) { return; }
    this.rememberDraft();
    const draft = this.reviewDrafts.get(signal.key) ?? this.reviews.draft(signal.key);
    const outcome = draft?.outcome ?? 'SUPPORT_OFFERED';
    const target = `safety-outcome-${signal.key}-${outcome}`;
    const moveFocus = this.document.activeElement === this.document.getElementById('safety-review-button-' + signal.key);
    this.reviewFocus.cancel();
    if (moveFocus) { this.reviewFocus.remember([target], target); }
    this.reviewing.set(signal.key);
    this.outcome.set(outcome);
    this.note.set(draft?.note ?? '');
    if (moveFocus) { this.reviewFocus.settle(); }
  }

  cancelReview(): void {
    if (!this.ensureAccess() || this.saving()) { return; }
    const key = this.reviewing();
    const row = key ? this.document.getElementById('safety-' + key) : null;
    const active = this.document.activeElement;
    const moveFocus = !!active && !!row?.querySelector('.review-form')?.contains(active);
    const target = 'safety-review-button-' + key;
    this.reviewFocus.cancel();
    if (moveFocus) { this.reviewFocus.remember([target], target); }
    if (key) { this.reviewDrafts.delete(key); this.reviews.discardDraft(key); }
    this.reviewing.set(null);
    if (moveFocus) { this.reviewFocus.settle(); }
  }

  submitReview(signal: SafetySignal): void {
    if (!this.ensureAccess() || this.saving() || this.reviewPending(signal.key)
        || this.reviewing() !== signal.key || !this.actionable(signal.key)) { return; }
    const draft = { outcome: this.outcome(), note: this.note() };
    this.reviewDrafts.set(signal.key, draft);
    this.reviews.start(signal.key, draft);
  }

  private reviewFinished(result: SafetyReviewResult): void {
    if (!this.ensureAccess()) { return; }
    const key = result.key;
    if (result.stale) {
      // A read already under way might have captured the row before the
      // server finished the old request; restart it after the response.
      if (this.loading()) { this.load(this.requestedPage()); return; }
      const active = this.document.activeElement;
      const otherCard = active?.closest('.safety-card') && !this.document.getElementById('safety-' + key)?.contains(active);
      if (this.reviewing() || otherCard) {
        // Do not replace another card while someone is reading or editing it.
        this.staleKeys.update((previous) => new Set(previous).add(key));
      } else {
        this.rowFocus.rememberIfWithin(this.items().map((item) => 'safety-' + item.key), 'safety-' + key);
        this.load(this.requestedPage());
      }
      return;
    }
    if (!result.reviewed) { return; }
    this.reviewDrafts.delete(key);
    if (this.reviewing() === key) { this.reviewing.set(null); }
    this.page.update((current) => current && {
      ...current,
      items: current.items.map((item) => (item.key === key ? result.reviewed! : item)),
    });
    this.rowFocus.rememberIfWithin(this.items().map((item) => 'safety-' + item.key), 'safety-' + key);
    this.load(this.requestedPage());
  }

  private clearHistory(): void {
    this.requests.cancel('history');
    this.historyOf.set(null);
    this.history.set([]);
    this.historyLoading.set(false);
    this.historyFailed.set(false);
  }

  /** Unfold the history only on the requested card; cancel stale reads. */
  toggleHistory(signal: SafetySignal): void {
    if (!this.ensureAccess() || this.loading() || !this.items().some((item) => item.key === signal.key)) { return; }
    if (this.historyOf() === signal.key) { this.clearHistory(); return; }
    this.historyOf.set(signal.key);
    this.history.set([]);
    this.historyFailed.set(false);
    this.readHistory(signal);
  }

  retryHistory(signal: SafetySignal): void {
    if (!this.ensureAccess() || this.historyLoading() || this.historyOf() !== signal.key) { return; }
    this.readHistory(signal);
  }

  private readHistory(signal: SafetySignal): void {
    const scope = this.scope();
    const generation = this.generation;
    this.historyLoading.set(true);
    this.requests.run('history', this.api.history(signal.member.username), {
      next: (list) => {
        if (!this.current(scope, generation)) { return; }
        const row = this.document.getElementById('safety-' + signal.key);
        if (this.document.activeElement === row?.querySelector('.history-error button')) {
          row?.querySelector<HTMLElement>('.context-toggle')?.focus();
        }
        this.history.set(list);
        this.historyLoading.set(false);
        this.historyFailed.set(false);
      },
      error: () => {
        if (!this.current(scope, generation)) { return; }
        this.historyLoading.set(false);
        this.historyFailed.set(true);
      },
    });
  }

  outcomeLabel(outcome: SafetyOutcome | null): string {
    return outcome ? OUTCOME_LABEL[outcome] : '';
  }

  contentLabel(signal: SafetySignal): string {
    return CONTENT_LABEL[signal.contentType];
  }

  /** Route of the content, when it is still there. */
  linkOf(signal: SafetySignal): { commands: unknown[]; fragment?: string } | null {
    if (signal.contentDeleted) {
      return null;
    }
    if (signal.contentType === 'POST' && (signal.threadKey || signal.threadId)) {
      return {
        commands: ['/t', signal.threadKey ?? signal.threadId],
        fragment: signal.postKey ? 'post-' + signal.postKey : undefined,
      };
    }
    if (signal.profileOwnerUsername) {
      return { commands: ['/miembros', signal.profileOwnerUsername] };
    }
    return null;
  }
}
