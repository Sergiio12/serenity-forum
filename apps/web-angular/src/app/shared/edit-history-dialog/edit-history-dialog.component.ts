import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { RelativeTimePipe } from '../relative-time/relative-time.pipe';
import { AppIconComponent } from '../icon/icon.component';
import { AvatarComponent } from '../avatar/avatar.component';
import { FocusOnShowDirective } from '../focus-on-show/focus-on-show.directive';

import { EditRevision, Post } from '../../core/models/api.models';
import { EditHistoryService } from '../../core/edit-history.service';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { renderRichText } from '../rich-text';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { BusyDirective } from '../busy/busy.directive';

/**
 * Modal listing the edit history of a message with a restore action per
 * revision, the XenForo edit log.
 */
@Component({
  selector: 'app-edit-history-dialog',
  standalone: true,
  imports: [BusyDirective, TPipe, AppIconComponent, AvatarComponent, RelativeTimePipe, FocusOnShowDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './edit-history-dialog.component.html',
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 90;
      display: grid;
      place-items: center;
      background: rgb(0 0 0 / 45%);
      padding: 24px;
    }

    .history-card {
      width: min(680px, 100%);
      max-height: 82vh;
      display: flex;
      flex-direction: column;
      background: var(--panel, #fff);
      border-radius: 10px;
      box-shadow: 0 18px 48px rgb(0 0 0 / 25%);
    }

    .history-head {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 14px 18px;
      border-bottom: 1px solid var(--line);
      font-weight: 600;
    }

    .history-body {
      overflow: auto;
      padding: 12px 18px 18px;
    }

    .revision {
      border: 1px solid var(--line);
      border-radius: 8px;
      margin-bottom: 12px;
      overflow: hidden;
    }

    .revision-head {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      background: var(--panel-raised);
      font-size: 0.75rem;
    }

    .revision-content {
      padding: 10px 12px;
      font-size: 0.8125rem;
    }

    .revision-empty {
      padding: 24px 0;
      text-align: center;
    }
  `,
})
export class EditHistoryDialogComponent implements OnInit {
  readonly postId = input.required<number>();
  readonly canRestore = input(false);
  readonly closed = output<void>();
  readonly restored = output<Post>();

  private readonly history = inject(EditHistoryService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(FeedbackService);

  readonly auth = inject(AuthStore);
  readonly revisions = signal<EditRevision[]>([]);
  readonly loading = signal(true);
  readonly restoringId = signal<number | null>(null);
  protected readonly renderRichText = renderRichText;

  readonly hasRevisions = computed(() => this.revisions().length > 0);

  ngOnInit(): void {
    this.history.revisions(this.postId()).subscribe({
      next: (revisions) => {
        this.revisions.set(revisions);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error(this.i18n.t('No se pudo cargar el historial de ediciones.'));
      },
    });
  }

  /** Restores a revision and reports the updated message. */
  restore(revision: EditRevision): void {
    if (this.restoringId() !== null) {
      return;
    }
    this.restoringId.set(revision.id);
    this.history.restore(this.postId(), revision.id).subscribe({
      next: (post) => {
        this.restoringId.set(null);
        this.restored.emit(post);
        this.closed.emit();
      },
      error: () => {
        this.restoringId.set(null);
        this.toast.error(this.i18n.t('No se pudo restaurar la revisión.'));
      },
    });
  }
}
