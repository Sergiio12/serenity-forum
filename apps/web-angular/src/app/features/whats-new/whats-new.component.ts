import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { FeedItem, Page } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { plainExcerpt } from '../../shared/rich-text';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * "What's new" feed: the latest messages across every board.
 *
 * Each row previews one message. The preview honours the same two covers as
 * the thread page: a message marked as sensitive stays behind its warning
 * until the reader asks for it, and a message of a member the reader ignores
 * stays collapsed. Without that, the feed was the one place where a content
 * warning did not apply.
 */
@Component({
  selector: 'app-whats-new',
  standalone: true,
  imports: [TPipe, AppIconComponent, RouterLink, AvatarComponent, PaginationComponent, RelativeTimePipe, MemberHoverDirective, BreadcrumbsComponent],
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
  /** Messages whose cover (sensitive or ignored) the reader lifted in this visit. */
  readonly revealed = signal<ReadonlySet<number>>(new Set());

  protected readonly plainExcerpt = plainExcerpt;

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

  /** Whether the preview of a message is hidden behind its sensitive warning. */
  isCovered(item: FeedItem): boolean {
    return item.post.sensitiveContent === true && !this.revealed().has(item.post.id);
  }

  /** Whether the preview is collapsed because the reader ignores its author. */
  isIgnored(item: FeedItem): boolean {
    return item.post.ignoredByViewer && !this.revealed().has(item.post.id);
  }

  /** Lifts the cover of one message for this visit. */
  reveal(item: FeedItem): void {
    this.revealed.update((current) => new Set(current).add(item.post.id));
  }

  /** `#post-<key>` anchor that opens the thread on this very message. */
  postFragment(item: FeedItem): string {
    return 'post-' + (item.post.publicKey || item.post.id);
  }
}
