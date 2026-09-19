import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { Page, WatchedThread as WatchedThreadModel } from '../../core/models/api.models';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { ThreadIconsComponent } from '../../shared/thread-icons/thread-icons.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';

/**
 * Watched threads list with unread indicators.
 */
@Component({
  selector: 'app-watched',
  standalone: true,
  imports: [RouterLink, RelativeTimePipe, ThreadIconsComponent, MemberHoverDirective, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './watched.component.html',
  styleUrl: './watched.component.scss',
})
export class WatchedComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);

  readonly watched = signal<Page<WatchedThreadModel>>({
    items: [], page: 0, size: 15, totalElements: 0, totalPages: 0,
  });
  readonly loading = signal(true);
  readonly failed = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.failed.set(false);
    this.loading.set(true);
    this.api.watched().subscribe({
      next: (watched) => {
        this.watched.set(watched);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  /**
   * Optimistic unwatch straight from the list: the row disappears at once and
   * is restored (at its original position) if the request fails.
   */
  unwatch(entry: WatchedThreadModel): void {
    const list = this.watched();
    const index = list.items.indexOf(entry);
    if (index < 0) {
      return;
    }
    this.watched.set({
      ...list,
      items: list.items.filter((item) => item !== entry),
      totalElements: Math.max(0, list.totalElements - 1),
    });
    this.api.toggleWatch(entry.thread.id).subscribe({
      error: () => {
        const current = this.watched();
        const restored = [...current.items];
        restored.splice(Math.min(index, restored.length), 0, entry);
        this.watched.set({ ...current, items: restored, totalElements: current.totalElements + 1 });
        this.toast.error('No se pudo dejar de vigilar el hilo.');
      },
    });
  }
}