import {
  ChangeDetectionStrategy, Component, HostListener, OnInit, inject, input, output, signal,
} from '@angular/core';

import { CategoryGroup, ThreadDetail } from '../../core/models/api.models';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { problemMessage } from '../../core/problem-detail';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';

/**
 * Staff strip and «herramientas del hilo» panel of a thread page: pin, lock,
 * rename, move, delete and restore. The parent only renders it for staff and
 * hears back in two ways: `threadChanged` with the thread as it should look
 * now (an optimistic flag flip or the renamed thread the API returned) and
 * `reloadRequested` when the page has to be fetched again (the thread moved,
 * disappeared or came back), carrying the id of the control to focus once the
 * page is back, or null.
 */
@Component({
  selector: 'app-thread-staff-tools',
  standalone: true,
  imports: [TPipe, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './thread-staff-tools.component.html',
  styleUrl: './thread-staff-tools.component.scss',
})
export class ThreadStaffToolsComponent implements OnInit {

  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);

  readonly thread = input.required<ThreadDetail>();
  readonly threadChanged = output<ThreadDetail>();
  readonly reloadRequested = output<string | null>();

  readonly panelOpen = signal(false);
  readonly renameBox = signal('');
  readonly moveTarget = signal('');
  /** Destinations of «mover», loaded once the strip exists (staff only). */
  readonly boards = signal<CategoryGroup[]>([]);

  ngOnInit(): void {
    this.api.categories().subscribe((tree) => this.boards.set(tree));
  }

  async moderate(sticky: boolean, locked: boolean): Promise<void> {
    const current = this.thread();
    // Describe the one flag that changes, not the pair: the two strip buttons
    // flip one each, and the dialog used to talk about sticking even when the
    // member was closing the thread.
    const change = sticky !== current.sticky
      ? {
        title: sticky ? this.i18n.t('Fijar hilo') : this.i18n.t('Dejar de fijar el hilo'),
        message: sticky
          ? this.i18n.t('El hilo se mostrará al principio de su foro.')
          : this.i18n.t('El hilo volverá a ordenarse por su última respuesta.'),
      }
      : {
        title: locked ? this.i18n.t('Cerrar hilo') : this.i18n.t('Reabrir hilo'),
        message: locked
          ? this.i18n.t('El hilo no admitirá más respuestas hasta que se reabra.')
          : this.i18n.t('El hilo volverá a admitir respuestas.'),
      };
    const confirmed = await this.confirm.confirm({ ...change, confirmLabel: this.i18n.t('Aplicar') });
    if (!confirmed) {
      return;
    }
    this.threadChanged.emit({ ...current, sticky, locked });
    this.api.moderate(current.id, sticky, locked).subscribe({
      error: (error) => {
        this.threadChanged.emit({ ...current });
        this.toast.error(problemMessage(error, this.i18n.t('Acción de moderación rechazada.')));
      },
    });
  }

  /** Escape closes the panel, like every other overlay of the page. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.panelOpen()) {
      this.panelOpen.set(false);
    }
  }

  togglePanel(): void {
    const current = this.thread();
    this.panelOpen.update((open) => !open);
    this.renameBox.set(current.title);
    this.moveTarget.set(current.categorySlug);
  }

  applyRename(): void {
    const current = this.thread();
    const title = this.renameBox().trim();
    if (title.length < 5) {
      this.toast.error(this.i18n.t('El título necesita al menos 5 caracteres.'));
      return;
    }
    this.api.renameThread(current.id, title).subscribe({
      next: (updated) => {
        this.panelOpen.set(false);
        this.threadChanged.emit(updated);
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo renombrar el hilo.'))),
    });
  }

  applyMove(): void {
    const current = this.thread();
    const target = this.moveTarget();
    if (!target || target === current.categorySlug) {
      return;
    }
    this.api.moveThread(current.id, target).subscribe({
      next: () => {
        this.panelOpen.set(false);
        this.reloadRequested.emit(null);
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo mover el hilo.'))),
    });
  }

  async removeThread(): Promise<void> {
    const current = this.thread();
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Eliminar hilo'),
      message: this.i18n.t('El hilo desaparecerá para los miembros, pero podrás restaurarlo desde aquí.'),
      confirmLabel: this.i18n.t('Eliminar'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.api.deleteThread(current.id, 'Eliminado desde el hilo').subscribe({
      next: () => {
        this.toast.success(this.i18n.t('Hilo eliminado. Solo lo ve el equipo; puedes restaurarlo desde aquí.'));
        // «Eliminar hilo» gives way to «Restaurar»: the page re-renders the strip, so the parent focuses it.
        this.reloadRequested.emit('thread-restore');
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo eliminar el hilo.'))),
    });
  }

  async restoreThread(): Promise<void> {
    const current = this.thread();
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Restaurar hilo'),
      message: this.i18n.t('El hilo volverá a ser visible para todos los miembros.'),
      confirmLabel: this.i18n.t('Restaurar'),
    });
    if (!confirmed) {
      return;
    }
    this.api.restoreThread(current.id).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('Hilo restaurado: vuelve a ser visible para todos.'));
        this.reloadRequested.emit('thread-remove');
      },
      error: () => this.toast.error(this.i18n.t('No se pudo restaurar el hilo.')),
    });
  }
}
