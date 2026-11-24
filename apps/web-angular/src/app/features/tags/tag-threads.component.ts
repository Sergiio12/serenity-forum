import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { problemMessage, problemStatus } from '../../core/problem-detail';
import { Page, Tag, TagWatchState, ThreadListItem } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { PrefixBadgeComponent } from '../../shared/prefix-badge/prefix-badge.component';
import { TagChipComponent } from '../../shared/tag-chip/tag-chip.component';
import { ThreadIconsComponent } from '../../shared/thread-icons/thread-icons.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { PageTitleStrategy } from '../../core/i18n/page-title.strategy';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';
import { BusyDirective } from '../../shared/busy/busy.directive';

/**
 * The threads wearing one tag: a focused listing like XenForo's tag pages.
 */
@Component({
  selector: 'app-tag-threads',
  standalone: true,
  imports: [BusyDirective, TPipe, RouterLink, AppIconComponent, BreadcrumbsComponent, RelativeTimePipe,
    PrefixBadgeComponent, TagChipComponent, ThreadIconsComponent, PaginationComponent, MemberHoverDirective, IllustrationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tag-threads.component.html',
  styleUrl: './tag-threads.component.scss',
})
export class TagThreadsComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly pageTitle = inject(PageTitleStrategy);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(FeedbackService);
  readonly auth = inject(AuthStore);

  readonly slug = signal('');
  readonly tag = signal<Tag | null>(null);
  /** Watch state of the tag for the viewer; null until it arrives. */
  readonly watch = signal<TagWatchState | null>(null);
  readonly watchBusy = signal(false);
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
      this.watch.set(null);
      this.api.tagWatchState(this.slug()).subscribe({
        next: (state) => this.watch.set(state),
        // The button is a convenience: without the state the page still lists.
        error: () => undefined,
      });
      this.api.tagBySlug(this.slug()).subscribe({
        next: (tag) => {
          this.tag.set(tag);
          // «ansiedad · Etiqueta — Serenity»: the tag names the page (U-69).
          this.pageTitle.setSection({ label: tag.title, literal: true });
        },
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

  /**
   * Watch/unwatch with an optimistic flip; visitors are sent to the login.
   * New threads wearing the tag ring the bell of whoever watches it.
   */
  toggleWatch(): void {
    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    const current = this.watch();
    if (!current || this.watchBusy()) {
      return;
    }
    const watching = !current.watching;
    this.watch.set({ watching, watchers: Math.max(0, current.watchers + (watching ? 1 : -1)) });
    this.watchBusy.set(true);
    const request = watching ? this.api.watchTag(this.slug()) : this.api.unwatchTag(this.slug());
    request.subscribe({
      next: (state) => {
        this.watch.set(state);
        this.watchBusy.set(false);
        this.toast.success(watching
          ? this.i18n.t('Vigilas esta etiqueta: te avisaremos de los hilos nuevos que la lleven.')
          : this.i18n.t('Ya no vigilas esta etiqueta.'));
      },
      error: (error: unknown) => {
        this.watch.set(current);
        this.watchBusy.set(false);
        // The ceiling of watched tags (S-107) explains itself; anything else gets the generic line.
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cambiar la vigilancia de la etiqueta.')));
      },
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
