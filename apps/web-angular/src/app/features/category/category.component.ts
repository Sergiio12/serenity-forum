import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';

import { SeoService } from '../../core/seo.service';
import { RouterLink, ActivatedRoute } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { Category, Page, ThreadListItem, ThreadPrefix } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { ThreadIconsComponent } from '../../shared/thread-icons/thread-icons.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { PrefixBadgeComponent } from '../../shared/prefix-badge/prefix-badge.component';
import { TagChipComponent } from '../../shared/tag-chip/tag-chip.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';

/**
 * Board page: the thread list with sticky threads first, XenForo style.
 */
@Component({
  selector: 'app-category',
  standalone: true,
  imports: [RouterLink, AvatarComponent, PaginationComponent, RelativeTimePipe, ThreadIconsComponent, RankBadgeComponent, AppIconComponent, MemberHoverDirective, PrefixBadgeComponent, TagChipComponent, BreadcrumbsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './category.component.html',
  styleUrl: './category.component.scss',
})
export class CategoryComponent implements OnInit {

  private readonly title = inject(Title);
  private readonly seo = inject(SeoService);
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthStore);

  readonly board = signal<Category | null>(null);
  readonly threads = signal<Page<ThreadListItem>>({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 });
  readonly currentPage = signal(0);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly sort = signal<'last' | 'replies' | 'views' | 'new'>('last');
  readonly prefixOptions = signal<ThreadPrefix[]>([]);
  readonly prefixFilter = signal('');

  readonly sortOptions: ReadonlyArray<{ value: 'last' | 'replies' | 'views' | 'new'; label: string }> = [
    { value: 'last', label: 'Actividad reciente' },
    { value: 'new', label: 'Más nuevos' },
    { value: 'replies', label: 'Más respuestas' },
    { value: 'views', label: 'Más vistos' },
  ];

  ngOnInit(): void {
    this.api.prefixes().subscribe((prefixes) => this.prefixOptions.set(prefixes));
    this.route.paramMap.subscribe((params) => {
      const slug = params.get('slug');
      if (slug) {
        this.loadBoard(slug, 0);
        // Reading a node marks it as read for the member (XF behavior).
        if (this.auth.isAuthenticated()) {
          this.api.visitForum(slug);
        }
      }
    });
  }

  /** Filters the board listing by prefix, XenForo style. */
  setPrefixFilter(prefix: string): void {
    this.prefixFilter.set(prefix);
    const slug = this.board()?.slug;
    if (slug) {
      this.loadBoard(slug, 0);
    }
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
      // Cambiar de página devuelve al principio del listado, como una recarga de foro.
      window.scrollTo({ top: 0, behavior: 'auto' });
      this.loadBoard(slug, page);
    }
  }

  /** Reintenta la última carga fallida sin volver a leer la ruta. */
  retry(): void {
    if (this.lastSlug) {
      this.loadBoard(this.lastSlug, this.currentPage());
    }
  }

  private lastSlug = '';

  private loadBoard(slug: string, page: number): void {
    this.lastSlug = slug;
    this.failed.set(false);
    this.loading.set(true);
    this.currentPage.set(page);
    this.api.category(slug).subscribe({
      next: (group) => {
        const single = group.forums[0] ?? null;
        this.board.set(single ? { ...single, slug: group.slug, name: group.name } : null);
        if (single) {
          this.title.setTitle(`${single.name} — Serenity`);
          this.seo.setDescription(single.description ?? `Hilos del foro ${single.name}.`);
        }
      },
    });
    this.api.threadsOf(slug, page, 15, this.sort(), this.prefixFilter() || undefined).subscribe({
      next: (threads) => {
        this.threads.set(threads);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
