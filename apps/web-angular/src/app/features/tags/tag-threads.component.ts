import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { problemStatus } from '../../core/problem-detail';
import { Page, Tag, ThreadListItem } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { PrefixBadgeComponent } from '../../shared/prefix-badge/prefix-badge.component';
import { TagChipComponent } from '../../shared/tag-chip/tag-chip.component';
import { ThreadIconsComponent } from '../../shared/thread-icons/thread-icons.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';

/**
 * The threads wearing one tag: a focused listing like XenForo's tag pages.
 */
@Component({
  selector: 'app-tag-threads',
  standalone: true,
  imports: [RouterLink, AppIconComponent, BreadcrumbsComponent, RelativeTimePipe,
    PrefixBadgeComponent, TagChipComponent, ThreadIconsComponent, PaginationComponent, MemberHoverDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tag-threads.component.html',
  styleUrl: './tag-threads.component.scss',
})
export class TagThreadsComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);

  readonly slug = signal('');
  readonly tag = signal<Tag | null>(null);
  readonly page = signal<Page<ThreadListItem> | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);
  /** The slug names no tag: a 404 from the API, not a network hiccup. */
  readonly notFound = signal(false);
  readonly currentPage = signal(0);

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const slug = params.get('slug') ?? '';
      this.slug.set(slug);
      this.load(0);
    });
  }

  goToPage(page: number): void {
    // Cambiar de página devuelve al principio del listado, como una recarga de foro.
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.load(page);
  }

  load(page: number): void {
    this.failed.set(false);
    this.notFound.set(false);
    this.currentPage.set(page);
    this.loading.set(true);
    // The card only needs fetching once per tag; paging reuses it.
    if (this.tag()?.slug !== this.slug()) {
      this.tag.set(null);
      this.api.tagBySlug(this.slug()).subscribe({
        next: (tag) => this.tag.set(tag),
        // The card is only the title: without it the page still works with
        // «#slug»; a 404, though, means there is nothing to list.
        error: (error) => {
          if (problemStatus(error) === 404) {
            this.fail(error);
          }
        },
      });
    }
    this.api.threadsByTag(this.slug(), page).subscribe({
      next: (result) => {
        // Past the last page the API answers an empty page: step back to the
        // real last one instead of claiming the tag is unused.
        if (result.items.length === 0 && page > 0 && result.totalPages > 0) {
          this.load(result.totalPages - 1);
          return;
        }
        this.page.set(result);
        this.loading.set(false);
      },
      error: (error) => this.fail(error),
    });
  }

  private fail(error: unknown): void {
    this.loading.set(false);
    if (problemStatus(error) === 404) {
      this.notFound.set(true);
    } else {
      this.failed.set(true);
    }
  }
}
