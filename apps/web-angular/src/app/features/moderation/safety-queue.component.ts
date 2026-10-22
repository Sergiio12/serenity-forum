import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { FeedbackService } from '../../core/feedback.service';
import {
  Page,
  SafetyOutcome,
  SafetyOverview,
  SafetySignal,
  SafetySignalStatus,
} from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { SafetyApi } from '../../core/safety-api.service';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService, tk } from '../../core/i18n/i18n.service';
import { BusyDirective } from '../../shared/busy/busy.directive';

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
    RelativeTimePipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './safety-queue.component.html',
  styleUrl: './safety-queue.component.scss',
})
export class SafetyQueueComponent {
  private readonly i18n = inject(I18nService);
  private readonly api = inject(SafetyApi);
  private readonly toast = inject(FeedbackService);

  readonly outcomes = SAFETY_OUTCOMES;
  readonly status = signal<SafetySignalStatus | null>('OPEN');
  readonly page = signal<Page<SafetySignal> | null>(null);
  readonly overview = signal<SafetyOverview | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  /** Signal whose review form is open. */
  readonly reviewing = signal<string | null>(null);
  readonly outcome = signal<SafetyOutcome>('SUPPORT_OFFERED');
  readonly note = signal('');
  readonly saving = signal(false);

  readonly items = computed(() => this.page()?.items ?? []);
  /** Member whose earlier signals are unfolded, and what was loaded for them. */
  readonly historyOf = signal<string | null>(null);
  readonly history = signal<SafetySignal[]>([]);
  readonly historyLoading = signal(false);

  constructor() {
    this.load(0);
  }

  load(page: number): void {
    this.loading.set(true);
    this.api.queue(this.status(), page).subscribe({
      next: (result) => {
        this.page.set(result);
        this.failed.set(false);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
    this.api.overview().subscribe({ next: (counters) => this.overview.set(counters), error: () => undefined });
  }

  setStatus(status: SafetySignalStatus | null): void {
    this.status.set(status);
    this.reviewing.set(null);
    this.load(0);
  }

  openReview(signal: SafetySignal): void {
    this.reviewing.set(signal.key);
    this.outcome.set('SUPPORT_OFFERED');
    this.note.set('');
  }

  cancelReview(): void {
    this.reviewing.set(null);
  }

  submitReview(signal: SafetySignal): void {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    this.api.review(signal.key, this.outcome(), this.note().trim() || null).subscribe({
      next: (reviewed) => {
        this.saving.set(false);
        this.reviewing.set(null);
        this.page.update((current) => current && {
          ...current,
          items: current.items.map((item) => (item.key === reviewed.key ? reviewed : item)),
        });
        this.toast.success(this.i18n.t('Señal revisada. Gracias por mirar.'));
        this.load(this.page()?.page ?? 0);
      },
      error: (error) => {
        this.saving.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo registrar la revisión.')));
      },
    });
  }

  /** Unfolds (or folds) the earlier signals about the member of a card. */
  toggleHistory(username: string): void {
    if (this.historyOf() === username) {
      this.historyOf.set(null);
      return;
    }
    this.historyOf.set(username);
    this.history.set([]);
    this.historyLoading.set(true);
    this.api.history(username).subscribe({
      next: (list) => {
        this.history.set(list);
        this.historyLoading.set(false);
      },
      error: (error) => {
        this.historyLoading.set(false);
        this.historyOf.set(null);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar el historial.')));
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
