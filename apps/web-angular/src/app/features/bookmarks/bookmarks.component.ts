import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { Bookmark } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';

/**
 * Saved threads of the logged-in member: the private bookmark list.
 */
@Component({
  selector: 'app-bookmarks',
  standalone: true,
  imports: [RouterLink, AvatarComponent, RelativeTimePipe, MemberHoverDirective, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bookmarks.component.html',
  styleUrl: './bookmarks.component.scss',
})
export class BookmarksComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);

  readonly bookmarks = signal<Bookmark[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);

  ngOnInit(): void {
    this.reload();
  }

  remove(bookmark: Bookmark): void {
    this.api.toggleBookmark(bookmark.thread.id).subscribe({
      next: () => {
        this.bookmarks.update((list) => list.filter((entry) => entry.thread.id !== bookmark.thread.id));
      },
      error: () => this.toast.error('No se pudo quitar el marcador.'),
    });
  }

  reload(): void {
    this.failed.set(false);
    this.loading.set(true);
    this.api.bookmarks().subscribe({
      next: (page) => {
        this.bookmarks.set(page.items);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
