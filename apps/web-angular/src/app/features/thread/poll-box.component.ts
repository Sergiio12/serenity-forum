import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ConfirmService } from '../../core/confirm.service';
import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { Poll } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { problemMessage } from '../../core/problem-detail';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { BusyDirective } from '../../shared/busy/busy.directive';

/**
 * Thread poll card: question, votable options with result bars, vote changes
 * and closure for the author or staff.
 */
@Component({
  selector: 'app-poll-box',
  standalone: true,
  imports: [BusyDirective, TPipe, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './poll-box.component.html',
  styleUrl: './poll-box.component.scss',
})
export class PollBoxComponent {
  private readonly api = inject(ForumApi);
  private readonly auth = inject(AuthStore);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);

  readonly poll = input.required<Poll>();
  readonly threadId = input.required<number>();
  readonly canManage = input(false);

  private readonly override = signal<Poll | null>(null);
  readonly current = computed(() => this.override() ?? this.poll());
  readonly busy = signal(false);

  percent(votes: number): number {
    const total = this.current().totalVotes;
    return total === 0 ? 0 : Math.round((votes * 100) / total);
  }

  vote(optionId: number): void {
    if (!this.auth.isAuthenticated()) {
      this.auth.redirectGuestToLogin();
      return;
    }
    if (this.busy()) {
      return;
    }
    const previous = this.current();
    // Optimistic UI: the bar moves at once and rolls back if the backend rejects.
    this.override.set({
      ...previous,
      options: previous.options.map((option) => option.id === optionId
        ? { ...option, votes: option.votes + 1 }
        : option.id === previous.myVotedOptionId
          ? { ...option, votes: Math.max(0, option.votes - 1) }
          : option),
      totalVotes: previous.myVotedOptionId === null ? previous.totalVotes + 1 : previous.totalVotes,
      myVotedOptionId: optionId,
    });
    this.busy.set(true);
    this.api.votePoll(this.threadId(), optionId).subscribe({
      next: (poll) => {
        this.override.set(poll);
        this.busy.set(false);
      },
      error: (error) => {
        this.override.set(previous);
        this.busy.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo registrar el voto.')));
      },
    });
  }

  async close(): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Cerrar encuesta'),
      message: this.i18n.t('Nadie podrá votar más y se mostrarán los resultados finales.'),
      confirmLabel: this.i18n.t('Cerrar encuesta'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.api.closePoll(this.threadId()).subscribe({
      next: (poll) => {
        this.override.set(poll);
        this.toast.success(this.i18n.t('Encuesta cerrada: se muestran los resultados finales.'));
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo cerrar la encuesta.'))),
    });
  }
}
