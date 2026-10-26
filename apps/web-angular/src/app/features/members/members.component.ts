import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';

import { ForumApi } from '../../core/forum-api.service';
import { MEMBER_TITLES, titleStep } from '../../core/member-titles';
import { MemberCard, Page } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { PresenceDotComponent } from '../../shared/presence-dot/presence-dot.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { tk } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';

export const MEMBER_SORTS = [
  { key: 'points', label: tk('Puntos de trofeo'), unit: tk('puntos') },
  { key: 'posts', label: tk('Mensajes'), unit: tk('mensajes') },
  { key: 'likes', label: tk('Me gusta'), unit: tk('me gusta') },
  { key: 'newest', label: tk('Más nuevos'), unit: null },
] as const;

export type MemberSort = (typeof MEMBER_SORTS)[number]['key'];

/**
 * The ranks the directory can be narrowed to: the team, then each step of
 * the ladder. `key` is what `GET /api/members?rank=` accepts and what the URL
 * carries (`?rango=`); `tint` is the colour class of `_rank-tints.scss`.
 */
export const MEMBER_RANKS: readonly { key: string; label: string; icon: string; tint: string }[] = [
  { key: 'team', label: tk('Equipo'), icon: 'shield', tint: 'tint-team' },
  ...MEMBER_TITLES.map((step) => ({ key: step.slug, label: step.label, icon: step.icon, tint: 'tint-' + step.css })),
];

const PAGE_SIZE = 20;
/** Keystrokes settle for this long before the directory asks the server. */
const FILTER_DEBOUNCE_MS = 300;

/**
 * Member directory with sortable rankings, like the XenForo members page.
 *
 * Sort, filter and page live in the query string (`?orden=posts&q=nube&pagina=2`)
 * so a ranking can be shared or restored with the back button; the component
 * treats the URL as the single source of truth and only navigates.
 */
@Component({
  selector: 'app-members',
  standalone: true,
  imports: [TPipe, RouterLink, AvatarComponent, BreadcrumbsComponent, PaginationComponent, RankBadgeComponent,
    RelativeTimePipe, PresenceDotComponent, MemberHoverDirective, AppIconComponent, IllustrationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './members.component.html',
  styleUrl: './members.component.scss',
})
export class MembersComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly typed = new Subject<string>();

  readonly sorts = MEMBER_SORTS;
  readonly ranks = MEMBER_RANKS;
  readonly activeSort = signal<MemberSort>('points');
  /** Key of the rank the directory is narrowed to, or null for everyone. */
  readonly activeRank = signal<string | null>(null);
  readonly query = signal('');
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly members = signal<Page<MemberCard>>({ items: [], page: 0, size: PAGE_SIZE, totalElements: 0, totalPages: 0 });
  readonly currentPage = signal(0);

  /** Unit of the leading figure of each row, following the active sort. */
  readonly unit = computed(() => this.sorts.find((sort) => sort.key === this.activeSort())?.unit ?? null);
  /** The rank entry behind `activeRank`, for the empty state and the heading. */
  readonly rank = computed(() => this.ranks.find((rank) => rank.key === this.activeRank()) ?? null);

  ngOnInit(): void {
    const filterSubscription = this.typed
      .pipe(debounceTime(FILTER_DEBOUNCE_MS), distinctUntilChanged())
      .subscribe((term) => this.navigate({ q: term || null, pagina: null }));
    this.destroyRef.onDestroy(() => filterSubscription.unsubscribe());

    const routeSubscription = this.route.queryParamMap.subscribe((params) => {
      const rawSort = params.get('orden');
      const sort = this.sorts.some((option) => option.key === rawSort) ? rawSort as MemberSort : 'points';
      const page = Math.max(0, Number.parseInt(params.get('pagina') ?? '0', 10) || 0);
      const rawRank = params.get('rango');
      this.activeRank.set(this.ranks.some((rank) => rank.key === rawRank) ? rawRank : null);
      this.activeSort.set(sort);
      this.query.set(params.get('q') ?? '');
      this.load(page);
    });
    this.destroyRef.onDestroy(() => routeSubscription.unsubscribe());
  }

  sortBy(sort: MemberSort): void {
    if (sort === this.activeSort()) {
      return;
    }
    this.navigate({ orden: sort === 'points' ? null : sort, pagina: null });
  }

  /** Narrows the directory to one rank; pressing the active one lifts the filter. */
  filterByRank(rank: string | null): void {
    const next = rank === this.activeRank() ? null : rank;
    this.navigate({ rango: next, pagina: null });
  }

  /** Keystrokes go through the debounce; the URL changes once the typing settles. */
  onQueryInput(value: string): void {
    this.query.set(value);
    this.typed.next(value.trim());
  }

  clearQuery(): void {
    this.query.set('');
    this.typed.next('');
  }

  goToPage(page: number): void {
    // Cambiar de página devuelve al principio del listado, como una recarga de foro.
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.navigate({ pagina: page > 0 ? page : null });
  }

  /** 1-based position of a row in the current ranking, across pages. */
  position(index: number): number {
    return this.currentPage() * PAGE_SIZE + index + 1;
  }

  /** The figure that justifies the row's place in the active ranking. */
  /** Tint class of the row: the colour of the member's rank, or of the team. */
  rankTint(member: MemberCard): string {
    if (member.role === 'ADMIN') {
      return 'tint-admin';
    }
    return member.staff ? 'tint-team' : 'tint-' + titleStep(member.title).css;
  }

  leadFigure(member: MemberCard): number {
    switch (this.activeSort()) {
      case 'posts': return member.postCount;
      case 'likes': return member.likesReceived;
      default: return member.trophyPoints;
    }
  }

  load(page: number): void {
    this.failed.set(false);
    this.loading.set(true);
    this.currentPage.set(page);
    const term = this.query().trim();
    this.api.members(page, PAGE_SIZE, this.activeSort(), term || undefined, this.activeRank() ?? undefined).subscribe({
      next: (members) => {
        this.members.set(members);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  private navigate(params: Record<string, string | number | null>): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'merge',
      replaceUrl: 'q' in params,
    });
  }
}
