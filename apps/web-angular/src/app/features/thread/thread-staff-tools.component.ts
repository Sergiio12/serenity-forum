import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, OnChanges, OnInit, computed, effect, inject, input, output,
  signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Observer, Subscription } from 'rxjs';

import { CategoryGroup, ThreadDetail } from '../../core/models/api.models';
import { ConfirmOptions, ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { problemMessage } from '../../core/problem-detail';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { guardPendingResult } from '../../shared/busy/guard-pending-result';
import { hasEscapeLayer } from '../../shared/focus-on-show/escape-layer';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { ThreadModerationOperations, ThreadModerationToken, ThreadModerationView, threadModerationKey } from './thread-moderation-state';

/** Staff controls share one durable thread lock, but their questions and results belong to the current view. */
@Component({
  selector: 'app-thread-staff-tools',
  standalone: true,
  imports: [TPipe, AppIconComponent, BusyDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './thread-staff-tools.component.html',
  styleUrl: './thread-staff-tools.component.scss',
})
export class ThreadStaffToolsComponent implements OnInit, OnChanges {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);
  private readonly view = inject(ThreadModerationView);
  private mountedContext = this.view.contextSignal();
  private readonly operations = inject(ThreadModerationOperations);
  private readonly destroy = inject(DestroyRef);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly lifetime = new AbortController();
  private readonly activeQuestion = signal<{ controller: AbortController; valid: () => boolean } | null>(null);
  private boardRequest: Subscription | null = null;
  private panelVersion = 0;

  readonly thread = input.required<ThreadDetail>();
  /** Patches only changed fields: replies, page and unrelated edits must survive. */
  readonly threadChanged = output<Partial<ThreadDetail>>();
  readonly reloadRequested = output<string | null>();
  readonly busy = computed(() => this.operations.busy(this.thread().id));
  readonly panelOpen = signal(false);
  readonly renameBox = signal('');
  readonly moveTarget = signal('');
  readonly boards = signal<CategoryGroup[]>([]);
  readonly boardsLoading = signal(false);
  readonly boardsError = signal(false);

  constructor() {
    effect(() => {
      const question = this.activeQuestion();
      if (question && !question.valid()) { untracked(() => question.controller.abort()); }
    });
    this.destroy.onDestroy(() => this.lifetime.abort());
  }

  ngOnInit(): void { this.loadBoards(); }

  /** A fast load can finish before Angular removes this child: discard its old panel before reusing it. */
  ngOnChanges(): void {
    const context = this.view.contextSignal();
    if (this.mountedContext === context) { return; }
    this.mountedContext = context; this.panelVersion++;
    this.panelOpen.set(false); this.renameBox.set(''); this.moveTarget.set('');
    if (this.boardsLoading()) {
      this.boardRequest?.unsubscribe(); this.boardsLoading.set(false); this.loadBoards();
    }
  }

  /** A failed catalogue is an actionable, local error, not an empty destination list. */
  loadBoards(): void {
    if (this.boardsLoading()) { return; }
    const retry = document.activeElement instanceof HTMLElement
      && document.activeElement.matches('[data-action="retry-boards"]') ? document.activeElement : null;
    const context = this.mountedContext;
    this.boardsLoading.set(true);
    this.boardRequest = this.api.categories().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (tree) => {
        if (context.aborted) { return; }
        this.boards.set(tree); this.boardsError.set(false); this.boardsLoading.set(false);
        if (retry) {
          setTimeout(() => {
            const active = document.activeElement;
            if (!context.aborted && !this.destroy.destroyed && this.panelOpen() && this.host.nativeElement.isConnected
                && (active === retry || active === document.body || !active?.isConnected)) {
              this.host.nativeElement.querySelector<HTMLSelectElement>('#thread-move-target')?.focus();
            }
          });
        }
      },
      error: () => { if (!context.aborted) { this.boardsLoading.set(false); this.boardsError.set(true); } },
    });
  }

  async moderate(sticky: boolean, locked: boolean): Promise<void> {
    const token = this.capture();
    const current = this.view.thread();
    if (!token || !current || this.busy() || (sticky === current.sticky) === (locked === current.locked)) { return; }
    const change = sticky !== current.sticky
      ? {
        title: sticky ? this.i18n.t('Fijar hilo') : this.i18n.t('Dejar de fijar el hilo'),
        message: sticky ? this.i18n.t('El hilo se mostrará al principio de su foro.')
          : this.i18n.t('El hilo volverá a ordenarse por su última respuesta.'),
      }
      : {
        title: locked ? this.i18n.t('Cerrar hilo') : this.i18n.t('Reabrir hilo'),
        message: locked ? this.i18n.t('El hilo no admitirá más respuestas hasta que se reabra.')
          : this.i18n.t('El hilo volverá a admitir respuestas.'),
      };
    // The endpoint writes both flags; do not overwrite a change that arrived while asking.
    const valid = () => this.current(token) && this.view.thread()?.sticky === current.sticky
      && this.view.thread()?.locked === current.locked;
    await this.confirmed(token, 'flags', { ...change, confirmLabel: this.i18n.t('Aplicar') }, valid,
      () => {
        this.threadChanged.emit({ sticky, locked });
        return this.api.moderate(token.id, sticky, locked);
      }, {
        error: (error) => {
          this.threadChanged.emit({ sticky: current.sticky, locked: current.locked });
          this.toast.error(problemMessage(error, this.i18n.t('Acción de moderación rechazada.')));
        },
      });
  }

  /** A dialog or popover owns Escape before the panel behind it. */
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event?: Event): void {
    if (this.confirm.current?.() || hasEscapeLayer(event)) { return; }
    if (this.panelOpen()) { event?.preventDefault(); this.closePanel(); }
  }

  togglePanel(): void {
    if (this.panelOpen()) { this.closePanel(); return; }
    const current = this.thread();
    this.panelVersion++;
    this.renameBox.set(current.title); this.moveTarget.set(current.categorySlug); this.panelOpen.set(true);
  }

  applyRename(): void {
    const token = this.capture();
    if (!token || this.busy()) { return; }
    const title = this.renameBox().trim();
    if (title.length < 5) { this.toast.error(this.i18n.t('El título necesita al menos 5 caracteres.')); return; }
    const version = this.panelVersion;
    this.operations.pending.run(threadModerationKey(token.id), 'rename', () => this.api.renameThread(token.id, title),
      this.guard(token, {
        next: (updated) => {
          this.threadChanged.emit({ title: updated.title });
          if (this.panelOpen() && version === this.panelVersion && this.renameBox().trim() === title) { this.closePanel(); }
        },
        error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo renombrar el hilo.'))),
      }));
  }

  applyMove(): void {
    const token = this.capture();
    if (!token || this.busy()) { return; }
    const target = this.moveTarget();
    if (!target || target === this.view.thread()?.categorySlug) { return; }
    this.operations.pending.run(threadModerationKey(token.id), 'move', () => this.api.moveThread(token.id, target),
      this.guard(token, {
        next: () => { this.closePanel(); this.reloadRequested.emit(null); },
        error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo mover el hilo.'))),
      }));
  }

  async removeThread(): Promise<void> {
    const token = this.capture();
    if (!token || this.busy() || this.view.thread()?.deleted) { return; }
    const valid = () => this.current(token) && this.view.thread()?.deleted === false;
    await this.confirmed(token, 'delete', {
      title: this.i18n.t('Eliminar hilo'),
      message: this.i18n.t('El hilo desaparecerá para los miembros, pero podrás restaurarlo desde aquí.'),
      confirmLabel: this.i18n.t('Eliminar'), danger: true,
    }, valid, () => this.api.deleteThread(token.id, 'Eliminado desde el hilo'), {
      next: () => {
        this.toast.success(this.i18n.t('Hilo eliminado. Solo lo ve el equipo; puedes restaurarlo desde aquí.'));
        this.reloadRequested.emit('thread-restore');
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo eliminar el hilo.'))),
    });
  }

  async restoreThread(): Promise<void> {
    const token = this.capture();
    if (!token || this.busy() || !this.view.thread()?.deleted) { return; }
    const valid = () => this.current(token) && this.view.thread()?.deleted === true;
    await this.confirmed(token, 'restore', {
      title: this.i18n.t('Restaurar hilo'),
      message: this.i18n.t('El hilo volverá a ser visible para todos los miembros.'),
      confirmLabel: this.i18n.t('Restaurar'),
    }, valid, () => this.api.restoreThread(token.id), {
      next: () => {
        this.toast.success(this.i18n.t('Hilo restaurado: vuelve a ser visible para todos.'));
        this.reloadRequested.emit('thread-remove');
      },
      error: () => this.toast.error(this.i18n.t('No se pudo restaurar el hilo.')),
    });
  }

  private capture(): ThreadModerationToken | null {
    const token = this.view.capture();
    return token && this.current(token) ? token : null;
  }

  private current(token: ThreadModerationToken): boolean {
    return token.signal === this.mountedContext && !this.lifetime.signal.aborted && this.view.current(token)
      && this.thread().id === token.id && this.thread().posts.page === token.page;
  }

  private async confirmed<T>(token: ThreadModerationToken, action: string, options: ConfirmOptions, valid: () => boolean,
    source: () => Observable<T>, observer: Partial<Observer<T>>): Promise<void> {
    if (this.activeQuestion()) { return; }
    const controller = new AbortController();
    this.activeQuestion.set({ controller, valid });
    try {
      await this.operations.pending.confirm(threadModerationKey(token.id), action,
        () => this.confirm.confirm(options, this.view.confirmation(token, valid, [this.lifetime.signal, controller.signal])),
        valid, source, this.guard(token, observer));
    } finally {
      if (this.activeQuestion()?.controller === controller) { this.activeQuestion.set(null); }
    }
  }

  private guard<T>(token: ThreadModerationToken, observer: Partial<Observer<T>>) {
    const operations = this.operations;
    return guardPendingResult([token.signal, this.lifetime.signal], () => this.current(token),
      () => operations.invalidate(token.id), observer);
  }

  private closePanel(): void {
    const panel = this.host.nativeElement.querySelector('.staff-panel');
    const context = this.mountedContext;
    const focusWasInside = panel?.contains(document.activeElement) ?? false;
    this.panelVersion++; this.panelOpen.set(false);
    if (focusWasInside) {
      setTimeout(() => {
        const active = document.activeElement;
        if (!context.aborted && !this.destroy.destroyed && !this.panelOpen() && this.host.nativeElement.isConnected
            && (active === document.body || !active?.isConnected || panel?.contains(active))) {
          this.host.nativeElement.querySelector<HTMLButtonElement>('#thread-manage')?.focus();
        }
      });
    }
  }
}
