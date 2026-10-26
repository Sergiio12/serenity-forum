import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { MemberCardPopup, MemberCardService } from '../../core/member-card.service';
import { LadderProgress, ladderProgress, titleStep } from '../../core/member-titles';
import { MemberCard, RecentPost, RecentThread } from '../../core/models/api.models';
import { AvatarComponent } from '../avatar/avatar.component';
import { PresenceDotComponent } from '../presence-dot/presence-dot.component';
import { RankBadgeComponent } from '../rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../relative-time/relative-time.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';

/** Whether the post is the opening message of the thread: same thread, written at the same moment. */
function opens(post: RecentPost, thread: RecentThread): boolean {
  const sameThread = post.threadId === thread.id;
  return sameThread && Math.abs(Date.parse(post.createdAt) - Date.parse(thread.createdAt)) < 5_000;
}

/** What the «última publicación» line of the card shows. */
export interface LatestPublication {
  kind: 'thread' | 'post';
  title: string;
  link: (string | number)[];
  at: string;
}

/**
 * The floating quick-profile card itself: cover tinted by rank or team,
 * avatar, badges, presence and join lines, location, bio, the stretch left
 * to the next rank, a stats strip and quick actions (profile, follow,
 * private message). Pinned cards carry a close button.
 */
@Component({
  selector: 'app-member-hover-card',
  standalone: true,
  imports: [TPipe, AppIconComponent, RouterLink, AvatarComponent, RankBadgeComponent, RelativeTimePipe, PresenceDotComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-hover-card.component.html',
  styleUrl: './member-hover-card.component.scss',
})
export class MemberHoverCardComponent {
  @Input({ required: true }) state!: MemberCardPopup;
  @Output() goProfile = new EventEmitter<void>();
  @Output() goMessage = new EventEmitter<void>();
  /** The close button of a pinned card. */
  @Output() closed = new EventEmitter<void>();

  private readonly auth = inject(AuthStore);
  private readonly cards = inject(MemberCardService);

  /** Compact data available instantly; falls back to the enriched profile. */
  get display(): MemberCard | null {
    return this.state.card ?? this.state.profile?.member ?? null;
  }

  get bio(): string | null {
    return this.state.profile?.bio ?? null;
  }

  /** Latest line the member left on their own wall. */
  get statusMessage(): string | null {
    return this.state.profile?.status?.message ?? null;
  }

  /**
   * The newest thing the member published: a thread they opened or a reply,
   * whichever is more recent. Both profile lists arrive newest first.
   */
  get latest(): LatestPublication | null {
    const profile = this.state.profile;
    if (!profile) {
      return null;
    }
    const thread = profile.recentThreads?.[0];
    const post = profile.recentPosts?.[0];
    if (thread && (!post || thread.createdAt >= post.createdAt || opens(post, thread))) {
      return { kind: 'thread', title: thread.title, link: ['/t', thread.publicKey || thread.id], at: thread.createdAt };
    }
    if (post) {
      return { kind: 'post', title: post.threadTitle, link: ['/t', post.threadKey || post.threadId], at: post.createdAt };
    }
    return null;
  }

  get followsYou(): boolean {
    return this.state.profile?.followsYou ?? false;
  }

  /** How far the next rank is; null while nothing is known about the member. */
  get ladder(): LadderProgress | null {
    const card = this.display;
    return card ? ladderProgress(card.trophyPoints) : null;
  }

  /** The directory filter that lists the member's peers: the team, or the step of the ladder. */
  get rankFilter(): string {
    const card = this.display;
    return card?.staff ? 'team' : titleStep(card?.title).slug;
  }

  /** Cover tint: team emerald, administration gold, otherwise the rank's own hue. */
  get coverClass(): string {
    const card = this.display;
    if (!card) {
      return 'tint-plain';
    }
    if (card.role === 'ADMIN') {
      return 'tint-admin';
    }
    if (card.staff) {
      return 'tint-team';
    }
    return 'tint-' + titleStep(card.title).css;
  }

  get location(): string | null {
    return this.state.profile?.location ?? null;
  }

  /** Private messaging is offered to logged-in members on other profiles. */
  get canMessage(): boolean {
    return this.auth.isAuthenticated() && this.auth.user()?.username !== this.state.username;
  }

  /** The follow button appears for logged-in members on other profiles. */
  get canFollow(): boolean {
    return this.auth.isAuthenticated() && this.auth.user()?.username !== this.state.username;
  }

  /** Threads the member opened, once the profile arrived (null while the card only knows the summary). */
  get threadCount(): number | null {
    return this.state.profile?.threadCount ?? null;
  }

  /** Whole days since the account was created; the same figure the profile shows. */
  get daysInCommunity(): number | null {
    const since = this.display?.createdAt;
    if (!since) {
      return null;
    }
    return Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 86_400_000));
  }

  get followersCount(): number {
    return this.state.profile?.followersCount ?? 0;
  }

  get viewerFollows(): boolean {
    return this.state.profile?.viewerFollows ?? false;
  }

  follow(): void {
    this.cards.toggleFollow();
  }
}
