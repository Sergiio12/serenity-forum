import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, model, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { I18nService, tk } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { ModerationApi } from '../../core/moderation-api.service';
import { LogEntry, Page } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { StableImeSubmitDirective } from '../../shared/keyboard/stable-ime-submit.directive';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { ACTION_LABELS, actionLabel, actionTone } from '../../shared/moderation-actions';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { moderationSession } from './moderation-session';
import { queueRecoveryPage } from './queue-page';
import { QueuePageStatusComponent } from './queue-page-status.component';

/** Entries per page: enough to scan a shift, few enough to stay readable. */
const PAGE_SIZE = 15;

/** API target types are persisted data; known labels can still follow the UI language. */
const TARGET_LABELS: Readonly<Record<string, string>> = {
  USUARIO: tk('usuario'), USER: tk('usuario'), HILO: tk('hilo'), MENSAJE: tk('mensaje'),
  MURO: tk('muro'), ENCUESTA: tk('encuesta'), DENUNCIA: tk('denuncia'),
  APELACION: tk('apelación'), CATEGORIA: tk('categoría'), FORO: tk('foro'),
  SEÑAL: tk('señal'), 'LÉXICO DE APOYO': tk('léxico de apoyo'), AUTOMODERACIÓN: tk('automoderación'),
};

/**
 * La pestaña «Registro» de la consola: qué hizo el equipo, sobre quién y
 * cuándo, filtrable por tipo de acción y por moderador. El resumen puede
 * abrirla ya filtrada (`[(action)]`): el padre cambia la acción y la lista
 * se recarga desde la primera página. Los filtros se quedan a la vista
 * también cuando no hay coincidencias, para poder quitarlos.
 */
@Component({
  selector: 'app-moderation-log',
  standalone: true,
  imports: [RouterLink, AppIconComponent, LoadErrorComponent, MemberHoverDirective, PaginationComponent,
    QueuePageStatusComponent, RelativeTimePipe, TPipe, StableImeSubmitDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './moderation-log.component.html',
  styleUrl: './moderation-log.component.scss',
})
export class ModerationLogComponent {
  private readonly api = inject(ModerationApi);
  private readonly auth = inject(AuthStore);
  private readonly toast = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly requests = new LatestRequests(inject(DestroyRef));
  private readonly title = viewChild<ElementRef<HTMLElement>>('logTitle');
  private readonly scope = signal(moderationSession(this.auth));
  private readonly hadAudit = signal(this.auth.can('moderation.audit'));
  private generation = 0;
  private requested = false;

  /** Action filter; the parent sets it when a summary card opens the log. */
  readonly action = model('');
  readonly moderator = signal('');
  /** The submitted filters stay separate from text still being typed. */
  readonly applied = signal({ action: '', moderator: '' });
  readonly moderatorPending = computed(() => this.moderator().trim() !== this.applied().moderator);
  readonly page = signal(0);
  readonly entries = signal<Page<LogEntry> | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);

  /** Every audited action is filterable: the list is the label table itself. */
  readonly actions = computed(() => {
    const locale = this.i18n.locale();
    return [
      { value: '', label: tk('Todas las acciones') },
      ...Object.entries(ACTION_LABELS)
        .map(([value, label]) => ({ value, label }))
        .sort((a, b) => this.i18n.t(a.label).localeCompare(this.i18n.t(b.label), locale)),
    ];
  });
  readonly targetTypeLabel = (type: string): string => TARGET_LABELS[type.toUpperCase()] ?? type.toLowerCase();
  readonly actionLabel = actionLabel;
  readonly actionTone = actionTone;

  constructor() {
    effect(() => {
      moderationSession(this.auth);
      this.auth.can('moderation.audit');
      untracked(() => this.reconcileAccess());
    });
    // A select or parent shortcut applies the action, not unsubmitted name text.
    effect(() => {
      const action = this.action();
      untracked(() => this.applyAction(action));
    });
  }

  /** Do not render an earlier session even before the access effect runs. */
  canShow(): boolean {
    return this.scope() === moderationSession(this.auth) && this.hadAudit() && this.auth.can('moderation.audit');
  }

  private reconcileAccess(): void {
    const scope = moderationSession(this.auth);
    const allowed = this.auth.can('moderation.audit');
    const changed = scope !== this.scope();
    const lost = this.hadAudit() && !allowed;
    const reload = allowed && (changed || !this.hadAudit());
    this.scope.set(scope);
    this.hadAudit.set(allowed);
    if (changed || lost) {
      this.generation++;
      this.requests.cancel('log');
      this.entries.set(null);
      this.loading.set(false);
      this.failed.set(false);
      this.page.set(0);
      this.moderator.set('');
      this.applied.set({ action: '', moderator: '' });
      this.action.set('');
      this.requested = false;
    }
    if (reload) {
      this.applied.set({ action: this.action(), moderator: '' });
      this.load();
    }
  }

  private ensureAccess(): boolean {
    if (this.canShow()) { return true; }
    this.reconcileAccess();
    return false;
  }

  private current(scope: number, generation: number): boolean {
    if (scope === this.scope() && generation === this.generation && this.canShow()) { return true; }
    this.reconcileAccess();
    return false;
  }

  /** True when the empty list is the filters' doing, not an idle team. */
  filtering(): boolean {
    return this.action() !== '' || this.moderator().trim() !== '' || this.hasAppliedFilters();
  }

  hasAppliedFilters(): boolean {
    return this.applied().action !== '' || this.applied().moderator !== '';
  }

  load(keepFailure = false): void {
    if (!this.ensureAccess()) { return; }
    const scope = this.scope();
    const generation = this.generation;
    this.loading.set(true);
    if (!keepFailure) { this.failed.set(false); }
    this.requested = true;
    const filters = this.applied();
    this.requests.run('log',
      this.api.moderationLog(this.page(), PAGE_SIZE, filters.action || undefined, filters.moderator || undefined), {
        next: (page) => {
          if (!this.current(scope, generation)) { return; }
          // The log can shrink between pages, even to zero entries. Keep the
          // retry target on a real page rather than stranding it past the end.
          const lastPage = queueRecoveryPage(page, this.page());
          if (lastPage !== null) {
            this.page.set(lastPage);
            this.load(keepFailure);
            return;
          }
          const active = this.document.activeElement;
          const error = this.host.nativeElement.querySelector('app-load-error');
          const filters = this.host.nativeElement.querySelector('.log-filters');
          if (error?.contains(active) || (page.items.length === 0 && !this.filtering() && filters?.contains(active))) {
            this.title()?.nativeElement.focus();
          }
          this.entries.set(page);
          this.loading.set(false);
          this.failed.set(false);
        },
        error: (error) => {
          if (!this.current(scope, generation)) { return; }
          this.loading.set(false);
          this.failed.set(true);
          this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar el registro de auditoría.')));
        },
      });
  }

  /** Keep the retry in the DOM and focused until a response actually arrives. */
  retry(): void {
    if (!this.loading()) { this.load(true); }
  }

  private applyAction(action: string): void {
    if (!this.ensureAccess() || (this.requested && this.applied().action === action)) { return; }
    this.applied.set({ action, moderator: this.applied().moderator });
    this.page.set(0);
    this.load();
  }

  /** Applies the visible filters from the beginning. */
  apply(): void {
    if (!this.ensureAccess()) { return; }
    const filters = { action: this.action(), moderator: this.moderator().trim() };
    if (this.loading() && this.page() === 0 && filters.action === this.applied().action
        && filters.moderator === this.applied().moderator) { return; }
    this.applied.set(filters);
    this.page.set(0);
    this.load();
  }

  clear(): void {
    if (!this.ensureAccess()) { return; }
    const clearButton = this.host.nativeElement.querySelector('.clear-filter');
    if (this.document.activeElement === clearButton) {
      this.host.nativeElement.querySelector<HTMLElement>('#log-action-filter')?.focus();
    }
    this.moderator.set('');
    this.action.set('');
    this.applied.set({ action: '', moderator: '' });
    this.page.set(0);
    this.load();
  }

  goToPage(page: number): void {
    if (!this.ensureAccess() || !Number.isInteger(page) || page < 0) { return; }
    this.title()?.nativeElement.focus();
    this.page.set(page);
    this.load();
  }
}
