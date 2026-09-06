import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink, ActivatedRoute } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { Category, Page, ThreadListItem } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { ThreadIconsComponent } from '../../shared/thread-icons/thread-icons.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';

/**
 * Board page: the thread list with sticky threads first, XenForo style.
 */
@Component({
  selector: 'app-category',
  standalone: true,
  imports: [RouterLink, AvatarComponent, PaginationComponent, RelativeTimePipe, ThreadIconsComponent, RankBadgeComponent, AppIconComponent, MemberHoverDirective ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './category.component.html',
  styleUrl: './category.component.scss',
})
export class CategoryComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthStore);

  readonly board = signal<Category | null>(null);
  readonly threads = signal<Page<ThreadListItem>>({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 });
  readonly currentPage = signal(0);
  readonly loading = signal(true);
  readonly sort = signal<'last' | 'replies' | 'views' | 'new'>('last');

  readonly sortOptions: ReadonlyArray<{ value: 'last' | 'replies' | 'views' | 'new'; label: string }> = [
    { value: 'last', label: 'Actividad reciente' },
    { value: 'new', label: 'Más nuevos' },
    { value: 'replies', label: 'Más respuestas' },
    { value: 'views', label: 'Más vistos' },
  ];

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const slug = params.get('slug');
      if (slug) {
        this.loadBoard(slug, 0);
      }
    });
  }

  setSort(sort: 'last' | 'replies' | 'views' | 'new'): void {
    this.sort.set(sort);
    const slug = this.board()?.slug;
    if (slug) {
      this.loadBoard(slug, 0);
    }
  }

  goToPage(page: number): void {
    const slug = this.board()?.slug;
    if (slug) {
      this.loadBoard(slug, page);
    }
  }

  private loadBoard(slug: string, page: number): void {
    this.loading.set(true);
    this.currentPage.set(page);
    this.api.category(slug).subscribe({
      next: (group) => {
        const single = group.forums[0] ?? null;
        this.board.set(single ? { ...single, slug: group.slug, name: group.name } : null);
      },
    });
    this.api.threadsOf(slug, page, 15, this.sort()).subscribe({
      next: (threads) => {
        this.threads.set(threads);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
