import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, defaultIfEmpty, map } from 'rxjs/operators';

import { ThreadListItem } from '../../core/models/api.models';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { guardPendingResult } from '../../shared/busy/guard-pending-result';
import { InlineModBarComponent } from '../../shared/inline-mod/inline-mod-bar.component';
import { InlineSelection } from '../../shared/inline-mod/inline-selection';
import { ThreadModerationOperations, threadModerationKey } from '../thread/thread-moderation-state';
import { CategoryModerationChanges, CategoryModerationToken, CategoryModerationView, categoryModerationKey } from './category-moderation-state';

export type CategoryBatchAction = 'pin' | 'unpin' | 'lock' | 'unlock' | 'delete';
export interface CategoryBatchFocus { action: CategoryBatchAction; firstId: number }

/**
 * Inline moderation of a board page: the floating bar that acts on the
 * threads the team ticked — pin or unpin, close or open, delete — one
 * audited call per thread, confirmed once. The parent owns the selection
 * and hears `changed` when the listing must be fetched again.
 */
@Component({
  selector: 'app-category-inline-mod',
  imports: [TPipe, AppIconComponent, BusyDirective, InlineModBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-inline-mod-bar [count]="selection().size()" [busy]="busy()" (cleared)="clearSelection()"
                        [noun]="selection().size() === 1 ? ('hilo seleccionado' | t) : ('hilos seleccionados' | t)">
      <button type="button" id="category-batch-pin" [appBusy]="busy()" (click)="apply('pin')">
        <app-icon name="pin" [size]="13" aria-hidden="true" /> {{ 'Fijar' | t }}
      </button>
      <button type="button" id="category-batch-unpin" [appBusy]="busy()" (click)="apply('unpin')">
        <app-icon name="pin" [size]="13" aria-hidden="true" /> {{ 'Quitar fijado' | t }}
      </button>
      <button type="button" id="category-batch-lock" [appBusy]="busy()" (click)="apply('lock')">
        <app-icon name="lock" [size]="13" aria-hidden="true" /> {{ 'Cerrar' | t }}
      </button>
      <button type="button" id="category-batch-unlock" [appBusy]="busy()" (click)="apply('unlock')">
        <app-icon name="unlock" [size]="13" aria-hidden="true" /> {{ 'Abrir' | t }}
      </button>
      <button type="button" id="category-batch-delete" class="danger" [appBusy]="busy()" (click)="apply('delete')">
        <app-icon name="trash" [size]="13" aria-hidden="true" /> {{ 'Eliminar' | t }}
      </button>
    </app-inline-mod-bar>
  `,
})
export class CategoryInlineModComponent {

  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);
  private readonly view = inject(CategoryModerationView);
  private readonly operations = inject(ThreadModerationOperations);
  private readonly changes = inject(CategoryModerationChanges);
  private readonly destroy = inject(DestroyRef);
  private readonly lifetime = new AbortController();
  private readonly question = signal<{ controller: AbortController; valid: () => boolean } | null>(null);

  /** Rebound only after the fresh listing has rendered. */
  readonly context = input.required<AbortSignal>();
  readonly threads = input.required<readonly ThreadListItem[]>();
  readonly selection = input.required<InlineSelection<number>>();
  /** Refresh the listing and, when necessary, restore focus after it renders. */
  readonly changed = output<CategoryBatchFocus | null>();
  readonly busy = computed(() => {
    const token = this.view.capture();
    return !!token && (this.operations.pending.busy(categoryModerationKey(token.slug))
      || this.picked().some((thread) => this.operations.busy(thread.id)));
  });

  constructor() {
    effect(() => {
      const question = this.question();
      if (question && !question.valid()) { untracked(() => question.controller.abort()); }
    });
    this.destroy.onDestroy(() => this.lifetime.abort());
  }

  /** The ticked threads still on the page, in page order. */
  picked(): ThreadListItem[] {
    const selection = this.selection();
    return this.threads().filter((thread) => selection.has(thread.id));
  }

  clearSelection(): void {
    const token = this.capture();
    if (!token || this.busy()) { return; }
    const first = this.picked()[0]?.id;
    const fromBar = !!document.activeElement?.closest('.inline-mod-bar');
    this.selection().clear();
    if (first !== undefined && fromBar) {
      setTimeout(() => {
        const active = document.activeElement;
        if (this.current(token) && (active === document.body || !active?.isConnected)) {
          document.getElementById(`category-pick-${first}`)?.focus();
        }
      });
    }
  }

  async apply(action: CategoryBatchAction): Promise<void> {
    const token = this.capture();
    const threads = this.picked();
    if (!token || !threads.length || this.busy() || this.question()) { return; }
    const selection = this.selection();
    const revision = selection.revision();
    const sameSelection = () => this.selection() === selection && selection.revision() === revision;
    const valid = () => this.current(token) && sameSelection() && threads.every((thread) =>
      this.view.items().some((current) => current.id === thread.id && current.publicKey === thread.publicKey
        && current.sticky === thread.sticky && current.locked === thread.locked));
    const controller = new AbortController();
    this.question.set({ controller, valid });
    const texts = this.texts(action, threads.length);
    const operations = this.operations;
    const changes = this.changes;
    const ids = threads.map((thread) => thread.id);
    const keys = [categoryModerationKey(token.slug), ...ids.map(threadModerationKey)];
    try {
      await operations.pending.confirmMany(keys, action,
        () => this.confirm.confirm({ title: texts.title, message: texts.message, confirmLabel: texts.confirm,
          danger: action === 'delete' }, { isCurrent: valid, signals: [token.signal, this.lifetime.signal, controller.signal] }),
        valid, () => forkJoin(threads.map((thread) => this.call(action, thread)
          .pipe(map(() => true), defaultIfEmpty(false), catchError(() => of(false))))),
        guardPendingResult([token.signal, this.lifetime.signal], () => this.current(token), () => {
          ids.forEach((id) => operations.invalidate(id));
          changes.invalidate(token.slug);
        }, { next: (results) => {
          const focus = document.activeElement?.closest('.inline-mod-bar') ? { action, firstId: ids[0] } : null;
          // Never erase a later selection, and leave failed items selected for retry.
          if (sameSelection()) { ids.forEach((id, index) => { if (results[index]) { selection.set(id, false); } }); }
          const done = results.filter(Boolean).length;
          const failed = results.length - done;
          if (failed) { this.toast.error(this.i18n.t('Completados: {done}. No completados: {failed}.', { done, failed })); }
          else if (done === 1) { this.toast.info(this.i18n.t('Operación completada.')); }
          else { this.toast.info(this.i18n.t('Hecho en {n} hilos.', { n: done })); }
          this.changed.emit(focus);
        } }));
    } finally {
      if (this.question()?.controller === controller) { this.question.set(null); }
    }
  }

  private capture(): CategoryModerationToken | null {
    const token = this.view.capture();
    return token && this.current(token) ? token : null;
  }

  private current(token: CategoryModerationToken): boolean {
    return token.signal === this.context() && !this.lifetime.signal.aborted && this.view.current(token)
      && this.threads() === this.view.items();
  }

  private call(action: CategoryBatchAction, thread: ThreadListItem): Observable<unknown> {
    switch (action) {
      case 'pin': return this.api.moderate(thread.id, true, thread.locked);
      case 'unpin': return this.api.moderate(thread.id, false, thread.locked);
      case 'lock': return this.api.moderate(thread.id, thread.sticky, true);
      case 'unlock': return this.api.moderate(thread.id, thread.sticky, false);
      case 'delete': return this.api.deleteThread(thread.id, 'Eliminado desde el listado');
    }
  }

  private texts(action: CategoryBatchAction, n: number): { title: string; message: string; confirm: string } {
    switch (action) {
      case 'pin': return {
        title: n === 1 ? this.i18n.t('Fijar hilo') : this.i18n.t('Fijar {n} hilos', { n }),
        message: n === 1 ? this.i18n.t('El hilo se mostrará al principio de su foro.')
          : this.i18n.t('Se mostrarán al principio de su foro.'),
        confirm: this.i18n.t('Fijar'),
      };
      case 'unpin': return {
        title: n === 1 ? this.i18n.t('Dejar de fijar el hilo') : this.i18n.t('Dejar de fijar {n} hilos', { n }),
        message: n === 1 ? this.i18n.t('El hilo volverá a ordenarse por su última respuesta.')
          : this.i18n.t('Volverán a ordenarse con el resto.'),
        confirm: this.i18n.t('Quitar fijado'),
      };
      case 'lock': return {
        title: n === 1 ? this.i18n.t('Cerrar hilo') : this.i18n.t('Cerrar {n} hilos', { n }),
        message: n === 1 ? this.i18n.t('El hilo no admitirá más respuestas hasta que se reabra.')
          : this.i18n.t('Nadie podrá responder en ellos hasta que el equipo los abra.'),
        confirm: this.i18n.t('Cerrar'),
      };
      case 'unlock': return {
        title: n === 1 ? this.i18n.t('Reabrir hilo') : this.i18n.t('Abrir {n} hilos', { n }),
        message: n === 1 ? this.i18n.t('El hilo volverá a admitir respuestas.') : this.i18n.t('Volverán a admitir respuestas.'),
        confirm: this.i18n.t('Abrir'),
      };
      case 'delete': return {
        title: n === 1 ? this.i18n.t('Eliminar hilo') : this.i18n.t('Eliminar {n} hilos', { n }),
        message: n === 1 ? this.i18n.t('Desaparecerá para los miembros; podrás restaurarlo desde su página.')
          : this.i18n.t('Desaparecerán para los miembros; cada uno podrá restaurarse desde su página.'),
        confirm: this.i18n.t('Eliminar'),
      };
    }
  }

}
