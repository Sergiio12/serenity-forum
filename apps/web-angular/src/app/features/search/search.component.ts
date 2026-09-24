import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { ForumApi } from '../../core/forum-api.service';
import { Post, SearchResults as SearchResultsModel, Tag } from '../../core/models/api.models';
import { TagChipComponent } from '../../shared/tag-chip/tag-chip.component';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { excerptAround, highlightTerms } from '../../shared/rich-text';

/**
 * Search results across threads, messages and members.
 */
@Component({
  selector: 'app-search',
  standalone: true,
  imports: [RouterLink, FormsModule, AvatarComponent, RelativeTimePipe, AppIconComponent, TagChipComponent, BreadcrumbsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './search.component.html',
  styleUrl: './search.component.scss',
})
export class SearchComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);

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
    this.route.queryParamMap.subscribe((params) => {
      const author = params.get('author') ?? '';
      const query = params.get('q') ?? '';
      this.author.set(author);
      this.query.set(query);
      this.scopedQuery.set('');
      if (author && query.length >= 2) {
        this.runScoped(author, query);
      } else if (author) {
        this.runAuthor(author);
      } else if (query.length >= 2) {
        this.run(query);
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
      this.run(term);
    }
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
      this.run(this.query().trim());
    }
  }

  private run(query: string): void {
    this.failed.set(false);
    this.loading.set(true);
    this.searched.set(true);
    this.highlighted.set(query);
    this.api.search(query).subscribe(this.observer());
  }

  private runScoped(username: string, term: string): void {
    this.failed.set(false);
    this.loading.set(true);
    this.searched.set(true);
    this.scopedQuery.set(term);
    this.highlighted.set(term);
    this.api.searchInAuthor(term, username).subscribe(this.observer());
  }

  private runAuthor(username: string): void {
    this.failed.set(false);
    this.loading.set(true);
    this.searched.set(true);
    this.highlighted.set('');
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
