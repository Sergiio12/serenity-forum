import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { FeedItem, Page } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';

/**
 * "What's new" feed: the latest messages across every board.
 */
@Component({
  selector: 'app-whats-new',
  standalone: true,
  imports: [AppIconComponent, RouterLink, AvatarComponent, PaginationComponent, RelativeTimePipe, MemberHoverDirective ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './whats-new.component.html',
  styleUrl: './whats-new.component.scss',
})
export class WhatsNewComponent implements OnInit {
  private readonly api = inject(ForumApi);

  readonly feed = signal<Page<FeedItem>>({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 });
  readonly currentPage = signal(0);
  readonly loading = signal(true);
  readonly failed = signal(false);

  ngOnInit(): void {
    this.load(0);
  }

  goToPage(page: number): void {
    // Cambiar de página devuelve al principio del listado, como una recarga de foro.
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.load(page);
  }

  load(page: number): void {
    this.failed.set(false);
    this.loading.set(true);
    this.currentPage.set(page);
    this.api.whatsNew(page).subscribe({
      next: (feed) => {
        this.feed.set(feed);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
