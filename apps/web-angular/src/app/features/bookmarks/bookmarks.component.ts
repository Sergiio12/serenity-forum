import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { Bookmark, Page } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';

const PAGE_SIZE = 15;

/**
 * Saved threads of the logged-in member: the private bookmark list.
 */
@Component({
  selector: 'app-bookmarks',
  standalone: true,
  imports: [TPipe, RouterLink, AvatarComponent, RelativeTimePipe, MemberHoverDirective, AppIconComponent, PaginationComponent, BreadcrumbsComponent, IllustrationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bookmarks.component.html',
  styleUrl: './bookmarks.component.scss',
})
export class BookmarksComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(FeedbackService);

  readonly page = signal<Page<Bookmark>>({ items: [], page: 0, size: PAGE_SIZE, totalElements: 0, totalPages: 0 });
  readonly bookmarks = computed(() => this.page().items);
  readonly currentPage = signal(0);
  readonly loading = signal(true);
  readonly failed = signal(false);

  ngOnInit(): void {
    this.reload();
  }

  remove(bookmark: Bookmark): void {
    this.api.toggleBookmark(bookmark.thread.id).subscribe({
      next: () => {
        const current = this.page();
        const items = current.items.filter((entry) => entry.thread.id !== bookmark.thread.id);
        // Emptying a page that is not the first leaves the member looking at
        // nothing: step back to the previous page instead.
        if (items.length === 0 && current.page > 0) {
          this.reload(current.page - 1);
          return;
        }
        this.page.set({ ...current, items, totalElements: Math.max(0, current.totalElements - 1) });
      },
      error: () => this.toast.error(this.i18n.t('No se pudo quitar el marcador.')),
    });
  }

  goToPage(page: number): void {
    // Cambiar de página devuelve al principio del listado, como una recarga de foro.
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.reload(page);
  }

  reload(page = this.currentPage()): void {
    this.failed.set(false);
    this.loading.set(true);
    this.currentPage.set(page);
    this.api.bookmarks(page, PAGE_SIZE).subscribe({
      next: (result) => {
        if (result.items.length === 0 && page > 0 && result.totalPages > 0) {
          this.reload(result.totalPages - 1);
          return;
        }
        this.page.set(result);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
