import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { titleStep } from '../../core/member-titles';
import { CategoryGroup, MemberCard, MemberRank, MonthlyHighlight } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';


/**
 * Trophy leaderboard in the spirit of the CubeCraft league: podium for the
 * top three members, ranked table for everyone else and the reader's own
 * position with the distance to the next title.
 */
@Component({
  selector: 'app-leaderboard',
  standalone: true,
  imports: [TPipe, AppIconComponent, RouterLink, AvatarComponent, RankBadgeComponent, MemberHoverDirective, BreadcrumbsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './leaderboard.component.html',
  styleUrl: './leaderboard.component.scss',
})
export class LeaderboardComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  readonly auth = inject(AuthStore);

  readonly members = signal<MemberCard[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);

  readonly podium = computed(() => this.members().slice(0, 3));
  readonly rest = computed(() => this.members().slice(3));

  readonly myRank = signal<MemberRank | null>(null);
  readonly highlightGroups = signal<CategoryGroup[]>([]);
  readonly highlightForum = signal('');
  readonly highlightLoading = signal(true);
  readonly highlights = signal<MonthlyHighlight[]>([]);
  readonly myPositionLabel = computed(() => {
    const rank = this.myRank();
    return rank === null ? '' : `#${rank.position}`;
  });

  /** Renders the server's UTC period in the language of the interface. */
  periodLabel(period: string): string {
    const [year, month] = period.split('-').map(Number);
    return new Intl.DateTimeFormat(this.i18n.locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(year, month - 1, 1)));
  }

  /** Resolves the selected forum name without another API request. */
  highlightForumLabel(): string {
    const slug = this.highlightForum();
    if (!slug) {
      return this.i18n.t('todo el foro');
    }
    for (const group of this.highlightGroups()) {
      const forum = group.forums.find((candidate) => candidate.slug === slug);
      if (forum) {
        return forum.name;
      }
    }
    return slug;
  }

  /** Reloads recognition for the selected global or child-forum scope. */
  selectHighlightForum(slug: string): void {
    this.highlightForum.set(slug);
    this.loadHighlights();
  }

  private loadHighlights(): void {
    this.highlightLoading.set(true);
    this.api.memberHighlights(3, this.highlightForum() || undefined).subscribe({
      next: (entries) => {
        this.highlights.set(entries);
        this.highlightLoading.set(false);
      },
      // Recognition is a companion widget: a transient failure must not hide
      // the lifetime ranking that is the main page content.
      error: () => {
        this.highlights.set([]);
        this.highlightLoading.set(false);
      },
    });
  }

  /** Whether a row is the reader's own, to highlight it in the table. */
  /** Translated label of a title as the API writes it (unknown titles come back as typed). */
  titleLabel(title: string | null | undefined): string {
    return titleStep(title).label;
  }

  /** Tint class of a row: the member's rank, or the team / administration (`_rank-tints.scss`). */
  rankTint(member: MemberCard): string {
    if (member.role === 'ADMIN') {
      return 'tint-admin';
    }
    return member.staff ? 'tint-team' : 'tint-' + titleStep(member.title).css;
  }

  /** Directory filter listing the reader's peers: the team, or the step of the ladder. */
  myRankFilter(): string {
    const role = this.auth.user()?.role;
    return role === 'STAFF' || role === 'ADMIN' ? 'team' : titleStep(this.myRank()?.title).slug;
  }

  isMe(member: MemberCard): boolean {
    return this.auth.user()?.username === member.username;
  }

  ngOnInit(): void {
    this.load();
    this.api.categories().subscribe({
      next: (groups) => this.highlightGroups.set(groups),
      error: () => this.highlightGroups.set([]),
    });
    this.loadHighlights();
    const me = this.auth.user()?.username;
    if (me) {
      this.api.memberRank(me).subscribe((rank) => this.myRank.set(rank));
    }
  }

  load(): void {
    this.failed.set(false);
    this.loading.set(true);
    this.api.members(0, 25, 'points').subscribe({
      next: (page) => {
        this.members.set(page.items);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
