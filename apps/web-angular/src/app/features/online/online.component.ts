import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription, interval } from 'rxjs';
import { filter } from 'rxjs/operators';

import { AuthStore } from '../../core/auth-store';
import { MemberCard, PresenceSummary } from '../../core/models/api.models';
import { PresenceService } from '../../core/presence.service';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';

/** The server keeps a member online this long after their last request. */
export const ONLINE_WINDOW_MINUTES = 15;

/** The list refreshes itself this often while the tab is visible. */
export const REFRESH_EVERY_MS = 60_000;

/** Rows asked to the server: the ceiling every listing shares. */
const PAGE_LIMIT = 100;

/**
 * The who-is-online page, XenForo style: staff first, then every member
 * seen inside the online window. It refreshes on its own while the tab is
 * visible —a presence list that only changes on reload is a photograph—
 * and tells the signed-in reader why they may not find themselves in it.
 */
@Component({
  selector: 'app-online',
  standalone: true,
  imports: [BusyDirective, TPipe, RouterLink, AppIconComponent, BreadcrumbsComponent, AvatarComponent, MemberHoverDirective,
    RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './online.component.html',
  styleUrl: './online.component.scss',
})
export class OnlineComponent implements OnInit, OnDestroy {
  private readonly presence = inject(PresenceService);
  private readonly auth = inject(AuthStore);

  readonly windowMinutes = ONLINE_WINDOW_MINUTES;

  readonly summary = signal<PresenceSummary | null>(null);
  readonly loading = signal(true);
  readonly refreshing = signal(false);
  readonly failed = signal(false);
  /** When the shown list was last received; null before the first answer. */
  readonly updatedAt = signal<string | null>(null);

  readonly isAuthenticated = this.auth.isAuthenticated;

  readonly staffOnline = computed<MemberCard[]>(() => {
    const current = this.summary();
    return current ? this.presence.staffOf(current) : [];
  });

  readonly membersOnline = computed<MemberCard[]>(() => {
    const current = this.summary();
    return current ? this.presence.membersOf(current) : [];
  });

  /** Members the server counted but did not list (over the row ceiling). */
  readonly notListed = computed(() => {
    const current = this.summary();
    return current ? Math.max(0, current.total - current.members.length) : 0;
  });

  /**
   * Whether the signed-in reader appears in the list. The heartbeat that
   * puts them there runs on navigation, so on the first load after signing
   * in they are usually already present; when they hid their presence in
   * their settings they never are, and the page says so instead of letting
   * them wonder whether the list is broken.
   */
  readonly viewerListed = computed(() => {
    const me = this.auth.user()?.username;
    const current = this.summary();
    if (!me || !current) {
      return false;
    }
    return current.members.some((entry) => entry.card.username === me);
  });

  private refreshTimer: Subscription | null = null;

  ngOnInit(): void {
    this.load();
    this.refreshTimer = interval(REFRESH_EVERY_MS)
      .pipe(filter(() => typeof document === 'undefined' || document.visibilityState !== 'hidden'))
      .subscribe(() => this.refresh());
  }

  ngOnDestroy(): void {
    this.refreshTimer?.unsubscribe();
  }

  /** First load, or retry after a failure: the whole page waits. */
  load(): void {
    this.failed.set(false);
    this.loading.set(true);
    this.presence.online(PAGE_LIMIT).subscribe({
      next: (summary) => this.accept(summary),
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  /**
   * Background refresh: the list on screen stays put and a failure keeps
   * the last good answer instead of replacing it with an error state.
   */
  refresh(): void {
    if (this.loading() || this.refreshing()) {
      return;
    }
    this.refreshing.set(true);
    this.presence.online(PAGE_LIMIT).subscribe({
      next: (summary) => this.accept(summary),
      error: () => this.refreshing.set(false),
    });
  }

  /** The signed-in reader's own username, for the «tú» mark on their tile. */
  isMe(member: MemberCard): boolean {
    return this.auth.user()?.username === member.username;
  }

  private accept(summary: PresenceSummary): void {
    this.summary.set(summary);
    this.updatedAt.set(new Date().toISOString());
    this.loading.set(false);
    this.refreshing.set(false);
    this.failed.set(false);
  }
}
