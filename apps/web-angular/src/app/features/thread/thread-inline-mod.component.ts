import { ChangeDetectionStrategy, Component, DestroyRef, OnChanges, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, defaultIfEmpty, map } from 'rxjs/operators';

import { Post, ThreadDetail } from '../../core/models/api.models';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { guardPendingResult } from '../../shared/busy/guard-pending-result';
import { InlineModBarComponent } from '../../shared/inline-mod/inline-mod-bar.component';
import { InlineSelection } from '../../shared/inline-mod/inline-selection';
import { ThreadModerationOperations, ThreadModerationToken, ThreadModerationView, threadModerationKey } from './thread-moderation-state';

/** Outcome of a batch: how many calls succeeded and how many did not. */
export interface BatchOutcome { done: number; failed: number }
type BatchAction = 'delete' | 'spam';

/** Batch writes survive navigation; the question, selection and result belong to one page and moderator. */
@Component({
  selector: 'app-thread-inline-mod',
  imports: [TPipe, AppIconComponent, BusyDirective, InlineModBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-inline-mod-bar [count]="selection().size()" [busy]="busy()" (cleared)="clearSelection()"
                        [noun]="selection().size() === 1 ? ('mensaje seleccionado' | t) : ('mensajes seleccionados' | t)">
      <button type="button" id="thread-batch-spam" [appBusy]="busy()" (click)="spamSelected()">
        <app-icon name="megaphone" [size]="13" aria-hidden="true" /> {{ 'Marcar spam' | t }}
      </button>
      <button type="button" id="thread-batch-delete" class="danger" [appBusy]="busy()" (click)="deleteSelected()">
        <app-icon name="trash" [size]="13" aria-hidden="true" /> {{ 'Eliminar' | t }}
      </button>
    </app-inline-mod-bar>
  `,
})
export class ThreadInlineModComponent implements OnChanges {
  private readonly api = inject(ForumApi);
  private readonly moderationApi = inject(ModerationApi);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);
  private readonly view = inject(ThreadModerationView);
  private mountedContext = this.view.contextSignal();
  private readonly operations = inject(ThreadModerationOperations);
  private readonly destroy = inject(DestroyRef);
  private readonly lifetime = new AbortController();
  private readonly question = signal<{ controller: AbortController; valid: () => boolean } | null>(null);

  readonly thread = input.required<ThreadDetail>();
  readonly selection = input.required<InlineSelection<number>>();
  readonly changed = output<string | null>();
  readonly threadGone = output<void>();
  readonly busy = computed(() => this.operations.busy(this.thread().id));

  constructor() {
    effect(() => {
      const question = this.question();
      if (question && !question.valid()) { untracked(() => question.controller.abort()); }
    });
    this.destroy.onDestroy(() => this.lifetime.abort());
  }

  /** Rebind only when the new thread input is rendered, never while an old view is still on screen. */
  ngOnChanges(): void { this.mountedContext = this.view.contextSignal(); }

  /** The ticked messages that are still on the page, in page order. */
  picked(): Post[] {
    const selection = this.selection();
    return this.thread().posts.items.filter((post) => selection.has(post.id));
  }

  deleteSelected(): Promise<void> { return this.ask('delete'); }
  spamSelected(): Promise<void> { return this.ask('spam'); }

  clearSelection(): void {
    const token = this.capture();
    if (!token) { return; }
    const first = this.picked()[0]?.id;
    const fromBar = !!document.activeElement?.closest('.inline-mod-bar');
    this.selection().clear();
    if (first !== undefined && fromBar) {
      setTimeout(() => {
        const focused = document.activeElement;
        if (this.current(token) && (focused === document.body || !focused?.isConnected)) {
          document.getElementById(`mod-pick-${first}`)?.focus();
        }
      });
    }
  }

  private async ask(action: BatchAction): Promise<void> {
    const token = this.capture();
    const current = this.view.thread();
    const selection = this.selection();
    const posts = current?.posts.items.filter((post) => selection.has(post.id)) ?? [];
    if (!token || !current || !posts.length || this.busy() || this.question()) { return; }
    const revision = selection.revision();
    const total = current.posts.totalElements;
    const wholeThread = posts.length === total;
    const sameSelection = () => this.selection() === selection && selection.revision() === revision;
    const valid = () => this.current(token) && sameSelection() && this.view.thread()?.posts.totalElements === total
      && posts.every((post) => this.view.thread()?.posts.items.some((item) => item.id === post.id && item.publicKey === post.publicKey));
    const controller = new AbortController();
    this.question.set({ controller, valid });
    const options = action === 'delete'
      ? {
        title: posts.length === 1 ? this.i18n.t('Eliminar mensaje') : this.i18n.t('Eliminar {n} mensajes', { n: posts.length }),
        message: wholeThread
          ? (posts.length === 1 ? this.i18n.t('Es el único mensaje del hilo: el hilo completo se eliminará con él.')
            : this.i18n.t('Son todos los mensajes del hilo: el hilo completo se eliminará con ellos.'))
          : (posts.length === 1 ? this.i18n.t('El mensaje dejará de verse en el hilo. Esta acción se registra.')
            : this.i18n.t('Los mensajes dejarán de verse en el hilo. Cada eliminación se registra.')),
        confirmLabel: this.i18n.t('Eliminar'), danger: true,
      }
      : {
        title: posts.length === 1 ? this.i18n.t('Marcar como spam') : this.i18n.t('Marcar {n} mensajes como spam', { n: posts.length }),
        message: posts.length === 1 ? this.i18n.t('Se abrirá una denuncia automática y el mensaje quedará señalado para el equipo.')
          : this.i18n.t('Se abrirá una denuncia automática por cada mensaje y quedarán señalados para el equipo.'),
        confirmLabel: this.i18n.t('Marcar spam'), danger: true,
      };
    const operations = this.operations;
    try {
      await operations.pending.confirm(threadModerationKey(token.id), action,
        () => this.confirm.confirm(options, this.view.confirmation(token, valid, [this.lifetime.signal, controller.signal])), valid,
        () => forkJoin(posts.map((post) => this.call(action, post)
          .pipe(map(() => true), defaultIfEmpty(false), catchError(() => of(false))))),
        guardPendingResult([token.signal, this.lifetime.signal], () => this.current(token),
          () => operations.invalidate(token.id), {
            next: (results) => {
              const focusId = document.activeElement?.closest('.inline-mod-bar') ? `thread-batch-${action}` : null;
              // If the person changed the selection in flight, it is their new work, not ours to clear.
              if (sameSelection()) { posts.forEach((post, index) => { if (results[index]) { selection.set(post.id, false); } }); }
              const outcome = { done: results.filter(Boolean).length, failed: results.filter((ok) => !ok).length };
              if (action === 'delete' && wholeThread && outcome.failed === 0
                  && this.view.thread()?.posts.totalElements === total) {
                this.threadGone.emit();
              } else {
                this.announce(action, outcome); this.changed.emit(focusId);
              }
            },
          }));
    } finally {
      if (this.question()?.controller === controller) { this.question.set(null); }
    }
  }

  private call(action: BatchAction, post: Post): Observable<unknown> {
    return action === 'delete' ? this.api.deletePost(post.publicKey || post.id) : this.moderationApi.flagPostAsSpam(post.id);
  }

  private capture(): ThreadModerationToken | null {
    const token = this.view.capture();
    return token && this.current(token) ? token : null;
  }

  private current(token: ThreadModerationToken): boolean {
    return token.signal === this.mountedContext && !this.lifetime.signal.aborted && this.view.current(token)
      && this.thread().id === token.id && this.thread().posts.page === token.page;
  }

  private announce(action: BatchAction, outcome: BatchOutcome): void {
    if (action === 'delete') {
      if (outcome.failed) { this.toast.error(this.i18n.t('Eliminados: {done}. Sin eliminar: {failed}.', { ...outcome })); }
      else if (outcome.done === 1) { this.toast.info(this.i18n.t('Mensaje eliminado.')); }
      else { this.toast.info(this.i18n.t('{n} mensajes eliminados.', { n: outcome.done })); }
    } else if (outcome.failed) {
      this.toast.error(this.i18n.t('Marcados: {done}. Sin marcar: {failed}.', { ...outcome }));
    } else if (outcome.done === 1) {
      this.toast.info(this.i18n.t('Mensaje marcado como spam y enviado a la cola de revisión.'));
    } else {
      this.toast.info(this.i18n.t('{n} mensajes marcados como spam y enviados a la cola de revisión.', { n: outcome.done }));
    }
  }
}
