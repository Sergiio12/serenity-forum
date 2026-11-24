import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { LowerCasePipe } from '@angular/common';
import { Observable, Subscription } from 'rxjs';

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
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { excerptAround, highlightTerms } from '../../shared/rich-text';
import { tk } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { StableImeSubmitDirective } from '../../shared/keyboard/stable-ime-submit.directive';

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

type SearchRequest =
  | { kind: 'keyword'; query: string; filters: SearchFilters }
  | { kind: 'author'; author: string }
  | { kind: 'scoped'; author: string; query: string };

/**
 * Search results across threads, messages and members.
 */
@Component({
  selector: 'app-search',
  standalone: true,
  imports: [TPipe, RouterLink, FormsModule, LowerCasePipe, AvatarComponent, RelativeTimePipe, AppIconComponent,
    TagChipComponent, BreadcrumbsComponent, LoadErrorComponent, StableImeSubmitDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './search.component.html',
  styleUrl: './search.component.scss',
})
export class SearchComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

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
  private lastRequest: SearchRequest | null = null;
  private searchSubscription: Subscription | null = null;
  private searchRevision = 0;

  readonly query = signal('');
  readonly results = signal<SearchResultsModel | null>(null);
  /** The author's context card is not a visible result on an author search. */
  readonly noVisibleResults = computed(() => {
    const results = this.results();
    if (!results) { return false; }
    const onlyTitles = this.filters().in === 'titles';
    const membersHidden = !!this.author() || onlyTitles || !!this.filters().category;
    return results.threads.totalElements === 0
      && (onlyTitles || results.posts.totalElements === 0)
      && (membersHidden || results.members.totalElements === 0);
  });
  /** The API returns a preview per section; make that limit clear rather than implying the list is complete. */
  readonly hasMoreMatches = computed(() => {
    const results = this.results();
    if (!results) { return false; }
    const onlyTitles = this.filters().in === 'titles';
    const membersHidden = !!this.author() || onlyTitles || !!this.filters().category;
    return results.threads.totalElements > results.threads.items.length
      || (!onlyTitles && results.posts.totalElements > results.posts.items.length)
      || (!membersHidden && results.members.totalElements > results.members.items.length);
  });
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
    this.api.tagCloud(8).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (tags) => this.popularTags.set(tags),
      error: () => this.popularTags.set([]),
    });
    this.api.categories().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (groups) => this.groups.set(groups),
      error: () => this.groups.set([]),
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const author = (params.get('author') ?? '').trim();
      const query = params.get('q') ?? '';
      const term = query.trim();
      const filters = readFilters(params.get('category'), params.get('since'), params.get('in'), params.get('order'));
      this.author.set(author);
      this.query.set(query);
      this.scopedQuery.set(author && term.length >= 2 ? term : '');
      this.filters.set(filters);
      const key = keyOf(author && term.length < 2 ? '' : term, author, author ? {} : filters);
      if (key === this.lastKey) {
        // The URL just caught up with a search already sent from the box.
        return;
      }
      if (author && term.length >= 2) {
        this.runScoped(author, term);
      } else if (author) {
        this.runAuthor(author);
      } else if (term.length >= 2) {
        this.run(term, filters);
      } else {
        this.searchSubscription?.unsubscribe();
        this.searchRevision++;
        this.lastRequest = null;
        this.lastKey = key;
        this.results.set(null);
        this.loading.set(false);
        this.failed.set(false);
        this.searched.set(false);
        this.highlighted.set('');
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
      void this.router.navigate([], { queryParams: { author, q: term }, replaceUrl: true });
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

  /** Retry the request that failed, not text typed afterwards without submitting. */
  retry(): void {
    const request = this.lastRequest;
    if (!request) { return; }
    if (request.kind === 'scoped') {
      this.runScoped(request.author, request.query);
    } else if (request.kind === 'author') {
      this.runAuthor(request.author);
    } else {
      this.run(request.query, request.filters);
    }
  }

  private run(query: string, filters: SearchFilters): void {
    const snapshot = { ...filters };
    this.highlighted.set(query);
    this.lastKey = keyOf(query, '', snapshot);
    this.execute({ kind: 'keyword', query, filters: snapshot }, this.api.search(query, snapshot));
  }

  private runScoped(username: string, term: string): void {
    this.scopedQuery.set(term);
    this.highlighted.set(term);
    this.lastKey = keyOf(term, username, {});
    this.execute({ kind: 'scoped', author: username, query: term }, this.api.searchInAuthor(term, username));
  }

  private runAuthor(username: string): void {
    this.highlighted.set('');
    this.lastKey = keyOf('', username, {});
    this.execute({ kind: 'author', author: username }, this.api.searchByAuthor(username));
  }

  private execute(request: SearchRequest, source: Observable<SearchResultsModel>): void {
    this.searchSubscription?.unsubscribe();
    const revision = ++this.searchRevision;
    this.lastRequest = request;
    this.failed.set(false);
    this.loading.set(true);
    this.searched.set(true);
    this.searchSubscription = source.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (results) => {
        if (revision !== this.searchRevision) { return; }
        this.results.set(results);
        this.loading.set(false);
      },
      error: () => {
        if (revision !== this.searchRevision) { return; }
        this.results.set(null);
        this.loading.set(false);
        this.failed.set(true);
      },
    });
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
  return JSON.stringify([query, author, filters.category ?? '', filters.since ?? '', filters.in ?? '', filters.order ?? '']);
}
