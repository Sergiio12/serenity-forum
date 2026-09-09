import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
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

  readonly watched = signal<Page<WatchedThreadModel>>({
    items: [], page: 0, size: 15, totalElements: 0, totalPages: 0,
  });
  readonly loading = signal(true);

  ngOnInit(): void {
    this.api.watched().subscribe({
      next: (watched) => {
        this.watched.set(watched);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}