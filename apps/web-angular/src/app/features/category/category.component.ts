import { ChangeDetectionStrategy, Component, computed, OnInit, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';

import { SeoService } from '../../core/seo.service';
import { RouterLink, ActivatedRoute } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { problemStatus } from '../../core/problem-detail';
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
import { InlineSelection } from '../../shared/inline-mod/inline-selection';
import { CategoryInlineModComponent } from './category-inline-mod.component';
import { boardIcon } from '../../core/board-icons';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService, tk } from '../../core/i18n/i18n.service';

const PAGE_SIZE = 15;

/**
 * Board page: the thread list with sticky threads first, XenForo style.
 */
@Component({
  selector: 'app-category',
  standalone: true,
  imports: [TPipe, RouterLink, AvatarComponent, PaginationComponent, RelativeTimePipe, ThreadIconsComponent, RankBadgeComponent, AppIconComponent, MemberHoverDirective, PrefixBadgeComponent, TagChipComponent, BreadcrumbsComponent, CategoryInlineModComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './category.component.html',
  styleUrl: './category.component.scss',
})
export class CategoryComponent implements OnInit {

  private readonly title = inject(Title);
  private readonly i18n = inject(I18nService);
  private readonly seo = inject(SeoService);
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthStore);

  readonly board = signal<Category | null>(null);
  /** Icon of the board in the page title, the same one the index shows. */
  readonly boardIcon = computed(() => boardIcon(this.board()?.slug));
  readonly threads = signal<Page<ThreadListItem>>({ items: [], page: 0, size: PAGE_SIZE, totalElements: 0, totalPages: 0 });
  readonly currentPage = signal(0);
  readonly loading = signal(true);
  readonly failed = signal(false);
  /** The slug names no board: a 404 from the API, not a network hiccup. */
  readonly notFound = signal(false);
  readonly sort = signal<'last' | 'replies' | 'views' | 'new'>('last');
  readonly prefixOptions = signal<ThreadPrefix[]>([]);
  readonly prefixFilter = signal('');
  /** Inline moderation: threads the team ticked on this page (`category-inline-mod.component.ts` acts on them). */
  readonly picked = new InlineSelection<number>();

  readonly sortOptions: ReadonlyArray<{ value: 'last' | 'replies' | 'views' | 'new'; label: string }> = [
    { value: 'last', label: tk('Actividad reciente') },
    { value: 'new', label: tk('Más nuevos') },
    { value: 'replies', label: tk('Más respuestas') },
    { value: 'views', label: tk('Más vistos') },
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
    this.notFound.set(false);
    this.loading.set(true);
    this.currentPage.set(page);
    // The card only needs fetching once per board; paging and sorting reuse it.
    if (this.board()?.slug !== slug) {
      this.board.set(null);
      this.api.category(slug).subscribe({
        next: (group) => {
          const single = group.forums[0] ?? null;
          this.board.set(single ? { ...single, slug: group.slug, name: group.name } : null);
          if (single) {
            this.title.setTitle(`${single.name} — Serenity`);
            this.seo.setDescription(single.description ?? `Hilos del foro ${single.name}.`);
          }
        },
        error: (error) => this.fail(error),
      });
    }
    this.api.threadsOf(slug, page, PAGE_SIZE, this.sort(), this.prefixFilter() || undefined).subscribe({
      next: (threads) => {
        // Past the last page (a stale link, a thread removed) the API answers an
        // empty page: showing «no threads yet» there would be a lie, so the
        // listing steps back to the real last page.
        if (threads.items.length === 0 && page > 0 && threads.totalPages > 0) {
          this.loadBoard(slug, threads.totalPages - 1);
          return;
        }
        this.threads.set(threads);
        this.picked.retain(threads.items.map((thread) => thread.id));
        this.loading.set(false);
      },
      error: (error) => this.fail(error),
    });
  }

  private fail(error: unknown): void {
    this.loading.set(false);
    if (problemStatus(error) === 404) {
      this.notFound.set(true);
      this.title.setTitle(this.i18n.t('Foro no encontrado') + ' — Serenity');
    } else {
      this.failed.set(true);
    }
  }
}
