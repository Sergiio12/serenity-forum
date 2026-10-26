import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { titleStep } from '../../core/member-titles';
import { MemberRank, MemberTitleStep, Trophy, UserTrophy } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { tk } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';

/** The two families of trophies, in the order the catalogue lists them. */
const METRICS: ReadonlyArray<{ key: Trophy['metric']; title: string; unit: string }> = [
  { key: 'POSTS', title: tk('Por participar'), unit: tk('mensajes publicados') },
  { key: 'LIKES_RECEIVED', title: tk('Por ayudar'), unit: tk('me gusta recibidos') },
];

/**
 * Trophy catalogue help page, mirroring XenForo's trophies screen. Signed-in
 * members see which trophies they already hold, when they got them, and
 * where they stand on the title ladder.
 */
@Component({
  selector: 'app-trophies',
  standalone: true,
  imports: [TPipe, AppIconComponent, RouterLink, RelativeTimePipe, BreadcrumbsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trophies.component.html',
  styleUrl: './trophies.component.scss',
})
export class TrophiesComponent implements OnInit {
  private readonly api = inject(ForumApi);
  readonly auth = inject(AuthStore);

  readonly trophies = signal<Trophy[]>([]);
  readonly ladder = signal<MemberTitleStep[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);

  /** The reader's own trophies and rank; empty for visitors or while loading. */
  readonly mine = signal<UserTrophy[]>([]);
  readonly myRank = signal<MemberRank | null>(null);

  readonly metrics = METRICS;

  readonly groups = computed(() => METRICS
    .map((metric) => ({ ...metric, trophies: this.trophies().filter((trophy) => trophy.metric === metric.key) }))
    .filter((group) => group.trophies.length > 0));

  readonly earnedCount = computed(() => this.trophies().filter((trophy) => this.earned(trophy)).length);

  ngOnInit(): void {
    this.load();
    const me = this.auth.user()?.username;
    if (me) {
      // The profile carries the trophies with their award dates; the rank
      // gives the current title and the distance to the next one.
      this.api.member(me).subscribe({ next: (profile) => this.mine.set(profile.trophies), error: () => undefined });
      this.api.memberRank(me).subscribe({ next: (rank) => this.myRank.set(rank), error: () => undefined });
    }
  }

  load(): void {
    this.failed.set(false);
    this.loading.set(true);
    this.api.trophies().subscribe({
      next: (trophies) => {
        this.trophies.set(trophies);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
    // The ladder is a constant of the server: a failure leaves the strip out
    // rather than blocking the catalogue.
    this.api.memberTitles().subscribe({ next: (ladder) => this.ladder.set(ladder), error: () => undefined });
  }

  metricLabel(metric: Trophy['metric']): string {
    return METRICS.find((entry) => entry.key === metric)?.unit ?? metric;
  }

  /** When the reader earned this trophy, or null if not yet (or a visitor). */
  earned(trophy: Trophy): UserTrophy | null {
    return this.mine().find((entry) => entry.code === trophy.code) ?? null;
  }

  /** Plate data (icon, translated label, CSS modifier) of a ladder step, from the shared ladder. */
  plate(step: MemberTitleStep): { icon: string; label: string; css: string } {
    return titleStep(step.title);
  }

  /** Whether a ladder step is the reader's current title. */
  isCurrentTitle(step: MemberTitleStep): boolean {
    return this.myRank()?.title === step.title;
  }

  /** Whether the reader has already passed a ladder step. */
  isReached(step: MemberTitleStep): boolean {
    const rank = this.myRank();
    return rank !== null && rank.points >= step.requiredPoints;
  }
}
