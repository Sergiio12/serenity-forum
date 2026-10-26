import { LowerCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, model, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { FeedbackService } from '../../core/feedback.service';
import { I18nService, tk } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { ModerationApi } from '../../core/moderation-api.service';
import { LogEntry, Page } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { ACTION_LABELS, actionLabel, actionTone } from '../../shared/moderation-actions';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';

/** Entries per page: enough to scan a shift, few enough to stay readable. */
const PAGE_SIZE = 15;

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
  imports: [LowerCasePipe, RouterLink, AppIconComponent, LoadErrorComponent, MemberHoverDirective, PaginationComponent,
    RelativeTimePipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './moderation-log.component.html',
  styleUrl: './moderation-log.component.scss',
})
export class ModerationLogComponent {
  private readonly api = inject(ModerationApi);
  private readonly toast = inject(FeedbackService);
  private readonly i18n = inject(I18nService);

  /** Action filter; the parent sets it when a summary card opens the log. */
  readonly action = model('');
  readonly moderator = signal('');
  readonly page = signal(0);
  readonly entries = signal<Page<LogEntry> | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);

  /** Every audited action is filterable: the list is the label table itself. */
  readonly actions = [
    { value: '', label: tk('Todas las acciones') },
    ...Object.entries(ACTION_LABELS)
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => this.i18n.t(a.label).localeCompare(this.i18n.t(b.label))),
  ];
  readonly actionLabel = actionLabel;
  readonly actionTone = actionTone;

  constructor() {
    // First load, and again from page 0 whenever the action changes (select or parent).
    effect(() => {
      this.action();
      untracked(() => this.apply());
    });
  }

  /** True when the empty list is the filters' doing, not an idle team. */
  filtering(): boolean {
    return this.action() !== '' || this.moderator().trim() !== '';
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.moderationLog(this.page(), PAGE_SIZE, this.action() || undefined, this.moderator().trim() || undefined)
      .subscribe({
        next: (page) => {
          this.entries.set(page);
          this.loading.set(false);
        },
        error: (error) => {
          this.loading.set(false);
          this.failed.set(true);
          this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar el registro de auditoría.')));
        },
      });
  }

  /** Applies the filters from the beginning. */
  apply(): void {
    this.page.set(0);
    this.load();
  }

  clear(): void {
    this.moderator.set('');
    if (this.action()) {
      this.action.set(''); // the effect reloads
    } else {
      this.apply();
    }
  }

  goToPage(page: number): void {
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.page.set(page);
    this.load();
  }
}
