import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { problemMessage } from '../../core/problem-detail';
import { guardPendingResult } from '../../shared/busy/guard-pending-result';
import { PendingActions } from '../../shared/busy/pending-actions';
import { DeferredReportFeedback } from '../../shared/report-dialog/deferred-report-feedback';
import { ReportSubmission } from '../../shared/report-dialog/report-dialog.component';
import { moderationSession } from '../moderation/moderation-session';

interface ReportScope { id: number; session: number; actor: string; signal: AbortSignal }
const reportKey = (id: number): string => JSON.stringify(['thread-report', id]);
const ignoreStale = () => undefined;

/** A sent report stays locked until the server answers, even across navigation. */
@Injectable({ providedIn: 'root' })
export class ThreadReportOperations {
  readonly pending = new PendingActions(inject(DestroyRef));
}

/** Dialog state is view/session scoped; the underlying mutation is not. */
@Injectable()
export class ThreadReportState {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly operations = inject(ThreadReportOperations);
  private readonly destroy = inject(DestroyRef);
  private readonly deferred = new DeferredReportFeedback(this.toast);
  private readonly dialog = signal<ReportScope | null>(null);
  private controller = new AbortController();
  private session = moderationSession(this.auth);
  private account = this.actor();
  private generation = 0;

  /** Hide a former session's dialog even before Angular runs its cleanup effect. */
  readonly target = computed(() => {
    const scope = this.dialog();
    return scope && this.current(scope) ? scope.id : null;
  });
  readonly sending = computed(() => {
    const id = this.target();
    return id !== null && this.busy(id);
  });
  readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const session = moderationSession(this.auth);
      const actor = this.actor();
      untracked(() => this.syncSession(session, actor));
    });
    this.destroy.onDestroy(() => { this.controller.abort(); this.deferred.discard(); });
  }

  busy(id: number): boolean { return this.operations.pending.busy(reportKey(id)); }

  open(id: number): void {
    this.syncSession(moderationSession(this.auth), this.actor());
    if (!this.account || this.busy(id) || this.destroy.destroyed) { return; }
    this.generation++; this.clearError();
    this.dialog.set({ id, session: this.session, actor: this.account, signal: this.controller.signal });
  }

  clearError(): void { this.error.set(null); }

  close(): void {
    this.generation++; this.dialog.set(null); this.clearError();
    if (this.session === moderationSession(this.auth) && this.account === this.actor()) { this.deferred.flush(); }
    else { this.deferred.discard(); }
  }

  /** Changing thread/page discards the dialog, not a request already sent. */
  resetContext(): void {
    this.controller.abort();
    this.controller = new AbortController();
    this.deferred.discard();
    this.close();
  }

  send(report: ReportSubmission, valid: () => boolean): void {
    const scope = this.dialog();
    if (!scope || !this.current(scope) || !valid() || this.busy(scope.id)) { return; }
    const generation = this.generation;
    this.clearError();
    this.operations.pending.run(reportKey(scope.id), 'report',
      () => this.api.createReport(scope.id, report.reason, report.category),
      guardPendingResult([scope.signal], () => this.current(scope) && valid(), ignoreStale, {
        next: () => {
          const sameDialog = this.generation === generation;
          if (sameDialog) { this.close(); }
          if (sameDialog || this.target() === null) {
            this.toast.info(this.i18n.t('Denuncia enviada. El equipo la revisará pronto.'));
          } else {
            this.deferred.defer('info', this.i18n.t('Una denuncia anterior se envió. El equipo la revisará pronto.'));
          }
        },
        error: (error) => {
          const message = problemMessage(error, this.i18n.t('No se pudo enviar la denuncia.'));
          if (this.generation === generation && this.target() === scope.id) {
            this.error.set(message);
          } else if (this.target() === null) {
            this.toast.error(message);
          } else {
            this.deferred.defer('error', this.i18n.t('Una denuncia anterior no se pudo enviar: {message}', { message }));
          }
        },
      }));
  }

  private actor(): string | null {
    const user = this.auth.user();
    return this.auth.isAuthenticated() && user ? JSON.stringify([user.id, user.username]) : null;
  }

  private current(scope: ReportScope): boolean {
    return !this.destroy.destroyed && !scope.signal.aborted
      && scope.session === moderationSession(this.auth) && scope.actor === this.actor();
  }

  private syncSession(session: number, actor: string | null): void {
    if (session === this.session && actor === this.account) { return; }
    this.resetContext();
    this.session = session; this.account = actor;
  }
}
