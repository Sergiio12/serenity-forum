import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { LogEntry, MemberProfile } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { PresenceDotComponent } from '../../shared/presence-dot/presence-dot.component';
import { ToastService } from '../../core/toast.service';

/** Choices offered to staff for temporary silences. */
const MUTE_OPTIONS = [
  { hours: 1, label: '1 hora' },
  { hours: 24, label: '24 horas' },
  { hours: 168, label: '7 días' },
  { hours: 720, label: '30 días' },
];

/**
 * Public member profile in the XenForo style: presence header, statistics,
 * about section, recent activity, trophies and a staff-only moderation panel
 * with the member's sanction history.
 */
@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [RouterLink, FormsModule, AvatarComponent, RankBadgeComponent, RelativeTimePipe, PresenceDotComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly auth = inject(AuthStore);

  readonly profile = signal<MemberProfile | null>(null);
  readonly notFound = signal(false);
  readonly isOwnProfile = signal(false);

  readonly editing = signal(false);
  readonly editBio = signal('');
  readonly editLocation = signal('');

  readonly staffPanelOpen = signal(false);
  readonly history = signal<LogEntry[]>([]);
  readonly muteOptions = MUTE_OPTIONS;
  readonly muteHours = signal(24);
  readonly staffReason = signal('');
  readonly staffRole = signal<'MEMBER' | 'STAFF' | 'ADMIN'>('MEMBER');
  readonly busy = signal(false);

  /** Staff viewing somebody else can moderate from the profile itself. */
  readonly canManage = computed(() => {
    const current = this.profile();
    return this.auth.isStaff() && current !== null && !this.isOwnProfile();
  });

  /** True while an active silence is in force on this member. */
  readonly isMutedNow = computed(() => {
    const mutedUntil = this.profile()?.member.mutedUntil;
    return mutedUntil !== null && mutedUntil !== undefined && new Date(mutedUntil).getTime() > Date.now();
  });

  readonly canChangeRole = computed(() => this.auth.isAdmin() && !this.isOwnProfile());

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const username = params.get('username');
      if (username) {
        this.isOwnProfile.set(this.auth.user()?.username === username);
        this.staffPanelOpen.set(false);
        this.history.set([]);
        this.reload(username);
      }
    });
  }

  /** Persists the biography and location of the logged-in member. */
  saveProfile(): void {
    const username = this.auth.user()?.username;
    if (!username) {
      return;
    }
    this.api.updateProfile(this.editBio().trim() || null, this.editLocation().trim() || null).subscribe({
      next: (user) => {
        this.auth.updateUser(user);
        this.editing.set(false);
        this.toast.info('Perfil actualizado.');
        this.reload(username);
      },
      error: () => this.toast.error('No se pudo guardar el perfil.'),
    });
  }

  startEdit(): void {
    const current = this.profile();
    this.editBio.set(current?.bio ?? '');
    this.editLocation.set(current?.location ?? '');
    this.editing.set(true);
  }

  /** Opens the private conversation composer addressed to this member. */
  startConversation(): void {
    const username = this.profile()?.member.username;
    if (username) {
      void this.router.navigate(['/mensajes/nueva'], { queryParams: { to: username } });
    }
  }

  toggleStaffPanel(): void {
    const opening = !this.staffPanelOpen();
    this.staffPanelOpen.set(opening);
    if (opening && this.history().length === 0) {
      this.loadHistory();
    }
  }

  loadHistory(): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.api.moderationHistory(username).subscribe({
      next: (entries) => this.history.set(entries),
      error: () => this.history.set([]),
    });
  }

  async ban(): Promise<void> {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.api.banUser(username, this.staffReason().trim() || 'Incumplimiento de las normas').subscribe({
      next: () => this.afterStaffAction('Cuenta suspendida.'),
      error: () => this.toast.error('No se pudo suspender la cuenta.'),
    });
  }

  unban(): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.api.unbanUser(username).subscribe({
      next: () => this.afterStaffAction('Suspensión levantada.'),
      error: () => this.toast.error('No se pudo levantar la suspensión.'),
    });
  }

  mute(): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.api.muteUser(username, this.muteHours(), this.staffReason().trim()).subscribe({
      next: () => this.afterStaffAction('Miembro silenciado.'),
      error: () => this.toast.error('No se pudo silenciar al miembro.'),
    });
  }

  unmute(): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.api.unmuteUser(username).subscribe({
      next: () => this.afterStaffAction('Silencio levantado.'),
      error: () => this.toast.error('No se pudo levantar el silencio.'),
    });
  }

  changeRole(): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.api.changeRole(username, this.staffRole()).subscribe({
      next: () => this.afterStaffAction('Rol actualizado.'),
      error: () => this.toast.error('No se pudo cambiar el rol.'),
    });
  }

  private afterStaffAction(message: string): void {
    this.staffReason.set('');
    this.toast.info(message);
    this.loadHistory();
    const username = this.profile()?.member.username;
    if (username) {
      this.reload(username);
    }
  }

  private reload(username: string): void {
    this.api.member(username).subscribe({
      next: (profile) => {
        this.profile.set(profile);
        const role = profile.member.role;
        this.staffRole.set(role);
      },
      error: () => this.notFound.set(true),
    });
  }
}
