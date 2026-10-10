import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { LowerCasePipe } from '@angular/common';

import { ForumApi } from '../../core/forum-api.service';
import {
  CategoryGroup,
  Post,
  SearchFilters,
  SearchOrder,
  SearchResults as SearchResultsModel,
  SearchWindow,
  Tag,
} from '../../core/models/api.models';
import { TagChipComponent } from '../../shared/tag-chip/tag-chip.component';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { excerptAround, highlightTerms } from '../../shared/rich-text';
import { tk } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';

/** Time windows offered by the filter row, in the order they are shown. */
const WINDOWS: ReadonlyArray<{ value: SearchWindow | ''; label: string }> = [
  { value: '', label: tk('Cualquier fecha') },
  { value: 'day', label: tk('Último día') },
  { value: 'week', label: tk('Última semana') },
  { value: 'month', label: tk('Último mes') },
  { value: 'year', label: tk('Último año') },
];

/** Orderings offered by the filter row; relevance is what the API does when none is sent. */
const ORDERS: ReadonlyArray<{ value: SearchOrder; label: string }> = [
  { value: 'relevance', label: tk('Relevancia') },
  { value: 'newest', label: tk('Actividad reciente') },
  { value: 'oldest', label: tk('Más antiguos primero') },
  { value: 'replies', label: tk('Más respuestas') },
];

/**
 * Search results across threads, messages and members.
 */
@Component({
  selector: 'app-search',
  standalone: true,
  imports: [TPipe, RouterLink, FormsModule, LowerCasePipe, AvatarComponent, RelativeTimePipe, AppIconComponent, TagChipComponent, BreadcrumbsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './search.component.html',
  styleUrl: './search.component.scss',
})
export class SearchComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly windows = WINDOWS;
  readonly orders = ORDERS;
  /** Forums the reader can narrow the search to, grouped as on the home page. */
  readonly groups = signal<CategoryGroup[]>([]);
  /** Advanced filters of the keyword search; none set means the plain search. */
  readonly filters = signal<SearchFilters>({});
  /** True when at least one filter narrows the search: shows the reset link. */
  readonly filtering = computed(() => {
    const f = this.filters();
    return Boolean(f.category || f.since || f.in === 'titles' || (f.order && f.order !== 'relevance'));
  });
  /** Name of the forum currently filtered, for the subtitle. */
  readonly filteredForum = computed(() => {
    const slug = this.filters().category;
    if (!slug) {
      return '';
    }
    for (const group of this.groups()) {
      const forum = group.forums.find((candidate) => candidate.slug === slug);
      if (forum) {
        return forum.name;
      }
    }
    return slug;
  });
  /** Label of the active time window, for the subtitle. */
  readonly sinceLabel = computed(() => WINDOWS.find((option) => option.value === this.filters().since)?.label ?? '');
  /** Signature of the last search sent, so a URL echo of it is not sent twice. */
  private lastKey = '';

  readonly query = signal('');
  readonly results = signal<SearchResultsModel | null>(null);
  readonly loading = signal(false);
  readonly searched = signal(false);
  readonly failed = signal(false);
  /** When set, the page shows the "find all content" view of this member. */
  readonly author = signal('');
  /** Keyword of a scoped search ("within this member's content"), or none. */
  readonly scopedQuery = signal('');
  /** Most used tags, suggested when a search finds nothing. */
  readonly popularTags = signal<Tag[]>([]);
  /** Message previews whose cover (sensitive or ignored author) the reader lifted. */
  readonly revealed = signal<ReadonlySet<number>>(new Set());
  /**
   * Words of the search that produced the current results. Kept apart from
   * `query` so typing in the box does not move the highlights until the
   * search is actually sent.
   */
  private readonly highlighted = signal('');

  /** Title or name with the searched words marked; safe for `[innerHTML]`. */
  protected highlight(text: string): string {
    return highlightTerms(text, this.activeTerms());
  }

  /** Message preview centred on the first searched word, then marked. */
  protected excerpt(content: string): string {
    return highlightTerms(excerptAround(content, this.activeTerms()), this.activeTerms());
  }

  /** The words being highlighted: what the last search actually asked for. */
  private activeTerms(): string {
    return this.highlighted();
  }

  ngOnInit(): void {
    this.api.tagCloud(8).subscribe({
      next: (tags) => this.popularTags.set(tags),
      error: () => this.popularTags.set([]),
    });
    this.api.categories().subscribe({
      next: (groups) => this.groups.set(groups),
      error: () => this.groups.set([]),
    });
    this.route.queryParamMap.subscribe((params) => {
      const author = params.get('author') ?? '';
      const query = params.get('q') ?? '';
      const filters = readFilters(params.get('category'), params.get('since'), params.get('in'), params.get('order'));
      this.author.set(author);
      this.query.set(query);
      this.scopedQuery.set('');
      this.filters.set(filters);
      const key = keyOf(query, author, filters);
      if (key === this.lastKey) {
        // The URL just caught up with a search already sent from the box.
        return;
      }
      if (author && query.length >= 2) {
        this.runScoped(author, query);
      } else if (author) {
        this.runAuthor(author);
      } else if (query.length >= 2) {
        this.run(query, filters);
      } else {
        this.results.set(null);
        this.searched.set(false);
      }
    });
  }

  submit(): void {
    const term = this.query().trim();
    if (term.length < 2) {
      return;
    }
    const author = this.author();
    if (author) {
      this.runScoped(author, term);
    } else {
      this.run(term, this.filters());
      this.syncUrl(term);
    }
  }

  /** Narrows the search to one forum ('' for all) and reruns it. */
  setCategory(slug: string): void {
    this.patchFilters({ category: slug || undefined });
  }

  /** Limits the search to a time window ('' for any date) and reruns it. */
  setSince(value: string): void {
    this.patchFilters({ since: (value || undefined) as SearchWindow | undefined });
  }

  /** Switches between searching everything and thread titles only. */
  setScope(scope: 'all' | 'titles'): void {
    this.patchFilters({ in: scope === 'titles' ? 'titles' : undefined });
  }

  /** Changes the ordering of the results. */
  setOrder(value: string): void {
    this.patchFilters({ order: ORDERS.some((option) => option.value === value) ? (value as SearchOrder) : undefined });
  }

  /** Back to the plain search. */
  clearFilters(): void {
    this.filters.set({});
    this.rerun();
  }

  private patchFilters(patch: SearchFilters): void {
    this.filters.update((current) => ({ ...current, ...patch }));
    this.rerun();
  }

  /** Reruns the keyword search with the current filters, if there is one to run. */
  private rerun(): void {
    const term = this.query().trim();
    if (term.length < 2 || this.author()) {
      return;
    }
    this.run(term, this.filters());
    this.syncUrl(term);
  }

  /** Mirrors the search in the address bar so it can be shared or revisited. */
  private syncUrl(term: string): void {
    const f = this.filters();
    void this.router.navigate([], {
      queryParams: {
        q: term,
        category: f.category ?? null,
        since: f.since ?? null,
        in: f.in === 'titles' ? 'titles' : null,
        order: f.order && f.order !== 'relevance' ? f.order : null,
      },
      replaceUrl: true,
    });
  }

  /** Repite la última búsqueda: acotada, por autor o por palabras clave. */
  /**
   * Why the preview of a message is hidden, or null when it shows: the same
   * covers as the thread page, so a search cannot leak what the thread hides.
   */
  coverOf(post: Post): 'ignored' | 'sensitive' | null {
    if (this.revealed().has(post.id)) {
      return null;
    }
    if (post.ignoredByViewer) {
      return 'ignored';
    }
    return post.sensitiveContent === true ? 'sensitive' : null;
  }

  /** Lifts the cover of one message preview for this visit. */
  reveal(post: Post): void {
    this.revealed.update((current) => new Set(current).add(post.id));
  }

  /** `#post-<key>` anchor that opens the thread on this very message. */
  postFragment(post: Post): string {
    return 'post-' + (post.publicKey || post.id);
  }

  retry(): void {
    const author = this.author();
    const term = this.scopedQuery();
    if (author && term.length >= 2) {
      this.runScoped(author, term);
    } else if (author) {
      this.runAuthor(author);
    } else if (this.query().trim().length >= 2) {
      this.run(this.query().trim(), this.filters());
    }
  }

  private run(query: string, filters: SearchFilters): void {
    this.failed.set(false);
    this.loading.set(true);
    this.searched.set(true);
    this.highlighted.set(query);
    this.lastKey = keyOf(query, '', filters);
    this.api.search(query, filters).subscribe(this.observer());
  }

  private runScoped(username: string, term: string): void {
    this.failed.set(false);
    this.loading.set(true);
    this.searched.set(true);
    this.scopedQuery.set(term);
    this.highlighted.set(term);
    this.lastKey = keyOf(term, username, {});
    this.api.searchInAuthor(term, username).subscribe(this.observer());
  }

  private runAuthor(username: string): void {
    this.failed.set(false);
    this.loading.set(true);
    this.searched.set(true);
    this.highlighted.set('');
    this.lastKey = keyOf('', username, {});
    this.api.searchByAuthor(username).subscribe(this.observer());
  }

  private observer() {
    return {
      next: (results: SearchResultsModel) => {
        this.results.set(results);
        this.loading.set(false);
      },
      error: () => {
        this.results.set(null);
        this.loading.set(false);
        this.failed.set(true);
      },
    };
  }
}

/** Filters as the address bar spells them; unknown values are dropped, never sent. */
function readFilters(category: string | null, since: string | null, scope: string | null,
                     order: string | null): SearchFilters {
  const filters: SearchFilters = {};
  if (category) {
    filters.category = category;
  }
  if (WINDOWS.some((option) => option.value && option.value === since)) {
    filters.since = since as SearchWindow;
  }
  if (scope === 'titles') {
    filters.in = 'titles';
  }
  if (ORDERS.some((option) => option.value === order) && order !== 'relevance') {
    filters.order = order as SearchOrder;
  }
  return filters;
}

/** One string per distinct search, to tell an echo from a new request. */
function keyOf(query: string, author: string, filters: SearchFilters): string {
  return [query, author, filters.category ?? '', filters.since ?? '', filters.in ?? '', filters.order ?? '']
    .join('|');
}
