import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ConfirmService } from '../../core/confirm.service';
import { ForumApi } from '../../core/forum-api.service';
import { ToastService } from '../../core/toast.service';
import { Poll } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';

/**
 * Thread poll card: question, votable options with result bars, vote changes
 * and closure for the author or staff.
 */
@Component({
  selector: 'app-poll-box',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './poll-box.component.html',
  styleUrl: './poll-box.component.scss',
})
export class PollBoxComponent {
  private readonly api = inject(ForumApi);
  private readonly toast = inject(ToastService);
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
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.api.votePoll(this.threadId(), optionId).subscribe({
      next: (poll) => {
        this.override.set(poll);
        this.busy.set(false);
      },
      error: (error) => {
        this.busy.set(false);
        const detail = (error as { error?: { detail?: string } }).error?.detail;
        this.toast.error(detail ?? 'No se pudo registrar el voto.');
      },
    });
  }

  async close(): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Cerrar encuesta',
      message: 'Nadie podrá votar más y se mostrarán los resultados finales.',
      confirmLabel: 'Cerrar encuesta',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.api.closePoll(this.threadId()).subscribe({
      next: (poll) => {
        this.override.set(poll);
        this.toast.info('Encuesta cerrada.');
      },
      error: () => this.toast.error('No se pudo cerrar la encuesta.'),
    });
  }
}
