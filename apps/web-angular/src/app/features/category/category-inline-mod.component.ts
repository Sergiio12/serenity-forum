import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { ThreadListItem } from '../../core/models/api.models';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { InlineModBarComponent } from '../../shared/inline-mod/inline-mod-bar.component';
import { InlineSelection } from '../../shared/inline-mod/inline-selection';

/** One batch action of the bar. */
type ThreadBatch = 'pin' | 'unpin' | 'lock' | 'unlock' | 'delete';

/**
 * Inline moderation of a board page: the floating bar that acts on the
 * threads the team ticked — pin or unpin, close or open, delete — one
 * audited call per thread, confirmed once. The parent owns the selection
 * and hears `changed` when the listing must be fetched again.
 */
@Component({
  selector: 'app-category-inline-mod',
  imports: [TPipe, AppIconComponent, InlineModBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-inline-mod-bar [count]="selection().size()" [busy]="busy()" (cleared)="selection().clear()"
                        [noun]="selection().size() === 1 ? ('hilo seleccionado' | t) : ('hilos seleccionados' | t)">
      <button type="button" (click)="apply('pin')">
        <app-icon name="pin" [size]="13" aria-hidden="true" /> {{ 'Fijar' | t }}
      </button>
      <button type="button" (click)="apply('unpin')">
        <app-icon name="pin" [size]="13" aria-hidden="true" /> {{ 'Quitar fijado' | t }}
      </button>
      <button type="button" (click)="apply('lock')">
        <app-icon name="lock" [size]="13" aria-hidden="true" /> {{ 'Cerrar' | t }}
      </button>
      <button type="button" (click)="apply('unlock')">
        <app-icon name="unlock" [size]="13" aria-hidden="true" /> {{ 'Abrir' | t }}
      </button>
      <button type="button" class="danger" (click)="apply('delete')">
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

  readonly threads = input.required<readonly ThreadListItem[]>();
  readonly selection = input.required<InlineSelection<number>>();
  /** The listing must be fetched again. */
  readonly changed = output<void>();

  readonly busy = signal(false);

  /** The ticked threads still on the page, in page order. */
  picked(): ThreadListItem[] {
    const selection = this.selection();
    return this.threads().filter((thread) => selection.has(thread.id));
  }

  async apply(action: ThreadBatch): Promise<void> {
    const threads = this.picked();
    if (threads.length === 0 || this.busy()) {
      return;
    }
    const n = threads.length;
    const texts = this.texts(action, n);
    const confirmed = await this.confirm.confirm({
      title: texts.title, message: texts.message, confirmLabel: texts.confirm, danger: action === 'delete',
    });
    if (!confirmed) {
      return;
    }
    this.run(threads.map((thread) => this.call(action, thread)), (done, failed) => {
      if (failed === 0) {
        this.toast.info(this.i18n.t('Hecho en {n} hilos.', { n: done }));
      } else {
        this.toast.error(this.i18n.t('Hecho en {done} hilos; {failed} no se pudieron actualizar.', { done, failed }));
      }
      this.changed.emit();
    });
  }

  private call(action: ThreadBatch, thread: ThreadListItem): Observable<unknown> {
    switch (action) {
      case 'pin': return this.api.moderate(thread.id, true, thread.locked);
      case 'unpin': return this.api.moderate(thread.id, false, thread.locked);
      case 'lock': return this.api.moderate(thread.id, thread.sticky, true);
      case 'unlock': return this.api.moderate(thread.id, thread.sticky, false);
      case 'delete': return this.api.deleteThread(thread.id, 'Eliminado desde el listado');
    }
  }

  private texts(action: ThreadBatch, n: number): { title: string; message: string; confirm: string } {
    switch (action) {
      case 'pin': return {
        title: this.i18n.t('Fijar {n} hilos', { n }),
        message: this.i18n.t('Se mostrarán al principio de su foro.'),
        confirm: this.i18n.t('Fijar'),
      };
      case 'unpin': return {
        title: this.i18n.t('Dejar de fijar {n} hilos', { n }),
        message: this.i18n.t('Volverán a ordenarse con el resto.'),
        confirm: this.i18n.t('Quitar fijado'),
      };
      case 'lock': return {
        title: this.i18n.t('Cerrar {n} hilos', { n }),
        message: this.i18n.t('Nadie podrá responder en ellos hasta que el equipo los abra.'),
        confirm: this.i18n.t('Cerrar'),
      };
      case 'unlock': return {
        title: this.i18n.t('Abrir {n} hilos', { n }),
        message: this.i18n.t('Volverán a admitir respuestas.'),
        confirm: this.i18n.t('Abrir'),
      };
      case 'delete': return {
        title: this.i18n.t('Eliminar {n} hilos', { n }),
        message: this.i18n.t('Desaparecerán para los miembros; cada uno podrá restaurarse desde su página.'),
        confirm: this.i18n.t('Eliminar'),
      };
    }
  }

  /** Fires every call, tallies failures without aborting the rest, then clears the selection. */
  private run(calls: Array<Observable<unknown>>, after: (done: number, failed: number) => void): void {
    this.busy.set(true);
    forkJoin(calls.map((call) => call.pipe(map(() => true), catchError(() => of(false))))).subscribe((results) => {
      this.busy.set(false);
      this.selection().clear();
      after(results.filter(Boolean).length, results.filter((ok) => !ok).length);
    });
  }
}
