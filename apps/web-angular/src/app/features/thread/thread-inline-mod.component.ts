import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { Post, ThreadDetail } from '../../core/models/api.models';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { InlineModBarComponent } from '../../shared/inline-mod/inline-mod-bar.component';
import { InlineSelection } from '../../shared/inline-mod/inline-selection';

/** Outcome of a batch: how many calls succeeded and how many did not. */
export interface BatchOutcome {
  done: number;
  failed: number;
}

/**
 * Inline moderation of a thread page: the floating bar that acts on the
 * messages the team ticked. Two batch actions, each confirmed once:
 * delete (one audited deletion per message) and mark as spam (one report
 * per message, as the per-message menu does). The parent owns the
 * selection and hears `changed` when the page must be fetched again, or
 * `threadGone` when the last message left with the thread.
 */
@Component({
  selector: 'app-thread-inline-mod',
  imports: [TPipe, AppIconComponent, InlineModBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-inline-mod-bar [count]="selection().size()" [busy]="busy()" (cleared)="selection().clear()"
                        [noun]="selection().size() === 1 ? ('mensaje seleccionado' | t) : ('mensajes seleccionados' | t)">
      <button type="button" (click)="spamSelected()">
        <app-icon name="megaphone" [size]="13" aria-hidden="true" /> {{ 'Marcar spam' | t }}
      </button>
      <button type="button" class="danger" (click)="deleteSelected()">
        <app-icon name="trash" [size]="13" aria-hidden="true" /> {{ 'Eliminar' | t }}
      </button>
    </app-inline-mod-bar>
  `,
})
export class ThreadInlineModComponent {

  private readonly api = inject(ForumApi);
  private readonly moderationApi = inject(ModerationApi);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);

  readonly thread = input.required<ThreadDetail>();
  readonly selection = input.required<InlineSelection<number>>();
  /** The page must be fetched again (something was deleted or flagged). */
  readonly changed = output<void>();
  /** Every message of the thread is gone; the parent leaves the page. */
  readonly threadGone = output<void>();

  readonly busy = signal(false);

  /** The ticked messages that are still on the page, in page order. */
  picked(): Post[] {
    const selection = this.selection();
    return this.thread().posts.items.filter((post) => selection.has(post.id));
  }

  async deleteSelected(): Promise<void> {
    const posts = this.picked();
    if (posts.length === 0 || this.busy()) {
      return;
    }
    const wholeThread = posts.length >= this.thread().posts.totalElements;
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Eliminar {n} mensajes', { n: posts.length }),
      message: wholeThread
          ? this.i18n.t('Son todos los mensajes del hilo: el hilo completo se eliminará con ellos.')
          : this.i18n.t('Los mensajes dejarán de verse en el hilo. Cada eliminación se registra.'),
      confirmLabel: this.i18n.t('Eliminar'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.run(posts.map((post) => this.api.deletePost(post.publicKey || post.id)), (outcome) => {
      if (outcome.failed === 0) {
        this.toast.info(this.i18n.t('{n} mensajes eliminados.', { n: outcome.done }));
      } else {
        this.toast.error(this.i18n.t('{done} mensajes eliminados; {failed} no se pudieron eliminar.', { ...outcome }));
      }
      if (wholeThread && outcome.failed === 0) {
        this.threadGone.emit();
      } else {
        this.changed.emit();
      }
    });
  }

  async spamSelected(): Promise<void> {
    const posts = this.picked();
    if (posts.length === 0 || this.busy()) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Marcar {n} mensajes como spam', { n: posts.length }),
      message: this.i18n.t('Se abrirá una denuncia automática por cada mensaje y quedarán señalados para el equipo.'),
      confirmLabel: this.i18n.t('Marcar spam'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.run(posts.map((post) => this.moderationApi.flagPostAsSpam(post.id)), (outcome) => {
      if (outcome.failed === 0) {
        this.toast.info(this.i18n.t('{n} mensajes marcados como spam y enviados a la cola de revisión.', { n: outcome.done }));
      } else {
        this.toast.error(this.i18n.t('{done} mensajes marcados; {failed} no se pudieron marcar.', { ...outcome }));
      }
      this.changed.emit();
    });
  }

  /** Fires every call, tallies failures without aborting the rest, then clears the selection. */
  private run(calls: Array<Observable<unknown>>, after: (outcome: BatchOutcome) => void): void {
    this.busy.set(true);
    forkJoin(calls.map((call) => call.pipe(map(() => true), catchError(() => of(false))))).subscribe((results) => {
      this.busy.set(false);
      this.selection().clear();
      after({ done: results.filter(Boolean).length, failed: results.filter((ok) => !ok).length });
    });
  }
}
