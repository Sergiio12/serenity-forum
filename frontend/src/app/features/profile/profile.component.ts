import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { MemberProfile } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';

/**
 * Public member profile: stats, trophies and recent activity.
 */
@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [RouterLink, AvatarComponent, RankBadgeComponent, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthStore);

  readonly profile = signal<MemberProfile | null>(null);
  readonly notFound = signal(false);
  readonly isOwnProfile = signal(false);

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const username = params.get('username');
      if (username) {
        this.isOwnProfile.set(this.auth.user()?.username === username);
        this.api.member(username).subscribe({
          next: (profile) => this.profile.set(profile),
          error: () => this.notFound.set(true),
        });
      }
    });
  }

  /** Persists the new biography of the logged-in member. */
  saveBio(bio: string): void {
    this.api.updateProfile(bio).subscribe({
      next: (user) => {
        this.auth.updateUser(user);
        const current = this.profile();
        if (current) {
          this.profile.set({ ...current, bio: user.bio ?? null });
        }
      },
    });
  }
}
