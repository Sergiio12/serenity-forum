import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { NotificationStore } from '../../core/notification-store';
import { TPipe } from '../../core/i18n/t.pipe';
import { tk } from '../../core/i18n/i18n.service';
import { AppIconComponent } from '../icon/icon.component';

/** One queue of the bar: label, icon, console tab and the counter that feeds it. */
interface StaffQueue {
  id: 'reports' | 'quarantined' | 'appeals';
  label: string;
  icon: string;
  tab: string;
  /** Catalogue key that opens the queue; without it the link is not offered. */
  permission: string;
}

export const STAFF_QUEUES: readonly StaffQueue[] = [
  { id: 'reports', label: tk('Denuncias'), icon: 'flag', tab: 'denuncias', permission: 'moderation.reports' },
  { id: 'quarantined', label: tk('Cuarentena'), icon: 'shield', tab: 'cuarentena', permission: 'moderation.reports' },
  { id: 'appeals', label: tk('Apelaciones'), icon: 'reply', tab: 'apelaciones', permission: 'moderation.bans' },
];

/**
 * The staff bar (the strip XenForo-style boards show their team under the
 * navigation): the three queues that wait for a verdict, each with its
 * count and a direct link to its console tab, plus the two consoles. Only
 * the team sees it; a member on a wellbeing pause does not, like the rest
 * of the badges.
 */
@Component({
  selector: 'app-staff-bar',
  imports: [TPipe, AppIconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible() && (!inModeration() || factorNudge())) {
      <nav class="staff-bar" [class.security-only]="inModeration()" [attr.aria-label]="'Barra del equipo' | t">
        @if (!inModeration()) {
        <span class="staff-bar-label">
          <app-icon name="shield" [size]="12" aria-hidden="true" /> <span>{{ 'Equipo' | t }}</span>
        </span>
        @for (queue of queues(); track queue.id) {
          <a class="staff-queue" [class.attention]="canReadCounts() && count(queue.id) > 0"
             routerLink="/moderacion" [queryParams]="{ pestana: queue.tab }">
            <app-icon [name]="queue.icon" [size]="12" aria-hidden="true" />
            <span>{{ queue.label | t }}</span>
            @if (canReadCounts()) {
              <strong [attr.aria-label]="'{n} pendientes de revisar' | t: { n: count(queue.id) }">{{ count(queue.id) }}</strong>
            }
          </a>
        }
        <span class="spacer"></span>
        }
        @switch (factorNudge()) {
          @case ('none') {
            <a class="staff-link factor-nudge exposed" routerLink="/ajustes" [queryParams]="{ tab: 'cuenta' }"
               fragment="passkeys-block"
               [attr.title]="'Tu cuenta tiene permisos y solo la protege la contraseña: activa un segundo paso.' | t"
               [attr.aria-label]="'Tu cuenta tiene permisos y solo la protege la contraseña: activa un segundo paso.' | t">
              <app-icon name="lock" [size]="12" aria-hidden="true" />
              <span>{{ 'Sin segundo paso' | t }}</span>
            </a>
          }
          @case ('code') {
            <a class="staff-link factor-nudge" routerLink="/ajustes" [queryParams]="{ tab: 'cuenta' }"
               fragment="passkeys-block"
               [attr.title]="'El código de la app puede retransmitirse en una página falsa; una llave de acceso no.' | t"
               [attr.aria-label]="'El código de la app puede retransmitirse en una página falsa; una llave de acceso no.' | t">
              <app-icon name="lock" [size]="12" aria-hidden="true" />
              <span>{{ 'Añade una llave de acceso' | t }}</span>
            </a>
          }
        }
        @if (!inModeration()) {
        <a class="staff-link" routerLink="/moderacion" [attr.aria-label]="'Centro de moderación' | t">
          <app-icon name="chart" [size]="12" aria-hidden="true" /> <span>{{ 'Centro de moderación' | t }}</span>
        </a>
        @if (auth.isAdmin()) {
          <a class="staff-link" routerLink="/admin" [attr.aria-label]="'Administración' | t">
            <app-icon name="gear" [size]="12" aria-hidden="true" /> <span>{{ 'Administración' | t }}</span>
          </a>
        }
        }
      </nav>
    }
  `,
  styles: [`
    .staff-bar {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0 var(--page-inline, 1.25rem);
      min-height: 30px;
      background: var(--panel-header);
      border-bottom: 1px solid var(--line);
      font-size: 0.76rem;
      overflow-x: auto;
      white-space: nowrap;
    }

    .staff-bar-label {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding-right: 0.6rem;
      margin-right: 0.2rem;
      border-right: 1px solid var(--line);
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      font-size: 0.66rem;
      color: var(--text-faint);
    }

    .staff-queue, .staff-link {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.3rem 0.55rem;
      border-radius: var(--radius-sm);
      color: var(--text-muted);
      text-decoration: none;
      font-weight: 600;

      app-icon { color: var(--text-faint); }

      &:hover { background: var(--panel-raised); color: var(--text-strong); }
      &:focus-visible { outline: none; box-shadow: var(--ring); }
    }

    .staff-queue strong {
      min-width: 1.3em;
      padding: 0 0.35em;
      border-radius: 999px;
      background: var(--panel-raised);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
      text-align: center;
      font-size: 0.7rem;
      line-height: 1.5;
    }

    .staff-queue.attention {
      color: var(--text-strong);

      app-icon { color: var(--danger-text); }

      strong { background: var(--danger-text); color: #fff; }
    }

    .spacer { flex: 1; }

    /* The second-factor nudge (B-83): amber when only the code protects the account, red when nothing does. */
    .factor-nudge {
      color: var(--warning-text, #8a5a00);

      app-icon { color: currentColor; }

      &.exposed { color: var(--danger-text); }
    }

    /* Keep the security warning visible, even where the queue strip scrolls. */
    @media (max-width: 45em) {
      .staff-bar-label, .staff-link:not(.factor-nudge) span { display: none; }
      .factor-nudge { order: -1; }
    }

    .security-only { min-height: 30px; }
    .security-only .factor-nudge { padding-inline: 0; }
  `],
})
export class StaffBarComponent {
  readonly auth = inject(AuthStore);
  /** The queues whose verdicts this member may give (B-72). */
  readonly queues = computed(() => STAFF_QUEUES.filter((queue) => this.auth.can(queue.permission)));

  private readonly notifications = inject(NotificationStore);
  private readonly router = inject(Router);
  private readonly navigation = toSignal(this.router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    { initialValue: null });

  /** Inside the console its own navigation replaces the repeated queue strip. */
  readonly inModeration = computed(() => {
    this.navigation();
    return this.router.url.split(/[?#]/, 1)[0] === '/moderacion';
  });
  /** The pending-count endpoint requires audit; do not display a misleading zero to other delegates. */
  readonly canReadCounts = computed(() => this.auth.can('moderation.audit') && this.notifications.moderationQueuesLoaded());

  /** Whoever may moderate, and never during a wellbeing pause. */
  readonly visible = computed(() => this.auth.canModerate() && !this.auth.isPaused());

  /**
   * What still protects this privileged account (B-83): `none` when only
   * the password does, `code` when the TOTP could still be relayed by a
   * phishing page, null once a passkey is registered. Older servers that do
   * not report `passkeyCount` get no nudge at all rather than a wrong one.
   */
  readonly factorNudge = computed<'none' | 'code' | null>(() => {
    const user = this.auth.user();
    if (!user || user.passkeyCount === undefined) {
      return null;
    }
    if (user.passkeyCount > 0) {
      return null;
    }
    return user.totpEnabled ? 'code' : 'none';
  });

  count(queue: StaffQueue['id']): number {
    return this.notifications.moderationQueues()[queue];
  }
}
