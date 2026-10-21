import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { MemberCardPopup, MemberCardService } from '../../core/member-card.service';
import { MemberCard } from '../../core/models/api.models';
import { AvatarComponent } from '../avatar/avatar.component';
import { PresenceDotComponent } from '../presence-dot/presence-dot.component';
import { RankBadgeComponent } from '../rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../relative-time/relative-time.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * The floating quick-profile card itself: cover, avatar, badges, presence,
 * join/last-seen lines, stats strip and quick actions (profile, private message).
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

  private readonly auth = inject(AuthStore);
  private readonly cards = inject(MemberCardService);

  /** Compact data available instantly; falls back to the enriched profile. */
  get display(): MemberCard | null {
    return this.state.card ?? this.state.profile?.member ?? null;
  }

  get bio(): string | null {
    return this.state.profile?.bio ?? null;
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
