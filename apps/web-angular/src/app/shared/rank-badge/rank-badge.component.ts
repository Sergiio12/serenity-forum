import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { ladderProgress, titleStep } from '../../core/member-titles';
import { AppIconComponent } from '../icon/icon.component';

/**
 * Displays a member title as a shiny plate, in the spirit of the XenForo
 * banners: gold for administrators, emerald for the staff team and a colored
 * gradient per trophy ladder step for everyone else, each step with its own
 * glyph (leaf → message → users → medal → star → crown). A light sweep
 * periodically travels across the plate (stronger on staff/admin plates) and
 * the top of the ladder glows. The tooltip explains how the rank is earned
 * and, when the points are known, how far the next step is.
 */
@Component({
  selector: 'app-rank-badge',
  standalone: true,
  imports: [AppIconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isStaff()) {
      <span class="rank rank--team" [class.rank--admin]="isAdmin()"
            [attr.title]="isAdmin() ? ('Administración del foro' | t) : ('Equipo de moderación' | t)">
        <app-icon [name]="isAdmin() ? 'crown' : 'shield'" [size]="10" aria-hidden="true" />
        <span class="rank-text">{{ staffLabel() }}</span>
      </span>
    }
    <span class="rank {{ step().css }}" [attr.title]="tooltip()">
      <app-icon [name]="step().icon" [size]="11" aria-hidden="true" />
      <span class="rank-text">{{ step().label | t }}</span>
    </span>
  `,
  styles: [`
    /* La chapa nunca ensancha la fila donde va: si no cabe, se recorta con
       puntos suspensivos (el título completo sigue en el perfil) (U-49). */
    :host { display: inline-block; max-width: 100%; vertical-align: baseline; }

    .rank {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 0.3em;
      box-sizing: border-box;
      max-width: 100%;
      vertical-align: middle;
      overflow: hidden;
      font-size: 0.72rem;
      font-weight: 700;
      line-height: 1.35;
      padding: 0.14rem 0.6rem 0.14rem 0.5rem;
      border-radius: 6px;
      letter-spacing: 0.03em;
      border: 1px solid color-mix(in srgb, currentColor 28%, transparent);
      text-shadow: 0 1px 1px rgba(0, 0, 0, 0.18);
      /* bisel: luz arriba, sombra abajo, como una chapa esmaltada */
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), inset 0 -1px 0 rgba(0, 0, 0, 0.14);
      isolation: isolate;
    }

    .rank app-icon { flex: 0 0 auto; opacity: 0.95; filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.18)); }

    .rank-text {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Light sweep that travels across the plate. */
    .rank::after {
      content: "";
      position: absolute;
      top: -4px;
      bottom: -4px;
      left: -70%;
      width: 45%;
      background: linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.28), transparent);
      transform: skewX(-20deg);
      animation: rank-shine 4.6s ease-in-out infinite;
      pointer-events: none;
    }

    .rank--team {
      background: linear-gradient(135deg, var(--rank-team-from), var(--rank-team-to));
      color: var(--rank-team-text);
      border-color: rgba(46, 168, 134, 0.55);
      box-shadow: 0 0 10px rgba(46, 168, 134, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.3);
      text-transform: uppercase;
    }

    .rank--team::after {
      background: linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent);
      animation-duration: 3s;
    }

    .rank--admin {
      background: linear-gradient(135deg, #f7d272, #f2c14e 45%, #d69e2e);
      color: #2b1f02;
      border-color: rgba(242, 193, 78, 0.7);
      box-shadow: 0 0 12px rgba(242, 193, 78, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.45);
      text-shadow: 0 1px 0 rgba(255, 255, 255, 0.35);
    }

    .rank--admin::after {
      background: linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.65), transparent);
      animation-duration: 2.3s;
    }

    .rank--new { background: linear-gradient(135deg, rgba(148, 163, 184, 0.26), rgba(148, 163, 184, 0.1)); color: var(--rank-new); }
    .rank--active { background: linear-gradient(135deg, rgba(75, 163, 227, 0.28), rgba(75, 163, 227, 0.1)); color: var(--rank-active); }
    .rank--known { background: linear-gradient(135deg, rgba(46, 168, 134, 0.28), rgba(46, 168, 134, 0.1)); color: var(--rank-known); }
    .rank--veteran { background: linear-gradient(135deg, rgba(224, 169, 93, 0.3), rgba(224, 169, 93, 0.1)); color: var(--rank-veteran); }
    .rank--expert { background: linear-gradient(135deg, rgba(196, 120, 220, 0.3), rgba(196, 120, 220, 0.1)); color: var(--rank-expert); }
    .rank--legend {
      background: linear-gradient(135deg, rgba(224, 90, 90, 0.34), rgba(224, 90, 90, 0.12));
      color: var(--rank-legend);
      animation: rank-glow 3.4s ease-in-out infinite;
    }

    .rank--legend::after { animation-duration: 3.4s; }

    @keyframes rank-shine {
      0%, 55% { left: -70%; }
      85%, 100% { left: 130%; }
    }

    @keyframes rank-glow {
      0%, 100% { box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 0 0 rgba(224, 90, 90, 0); }
      50% { box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 0 10px rgba(224, 90, 90, 0.4); }
    }

    @media (prefers-reduced-motion: reduce) {
      .rank::after { animation: none; display: none; }
      .rank--legend { animation: none; }
    }

    /* Compact mode (narrow screens only): a team member shows just the team
       plate; the ladder title still reads on the profile. */
    @media (max-width: 51.1875em) {
      :host(.compact) .rank--team + .rank { display: none; }
    }
  `],
  host: { '[class.compact]': 'compact()' },
})
export class RankBadgeComponent {
  private readonly i18n = inject(I18nService);

  readonly title = input.required<string>();
  readonly isStaff = input(false);
  /** Narrow screens: team members show only their team plate. */
  readonly compact = input(false);
  /** Optional role of the member ('MEMBER' | 'STAFF' | 'ADMIN') to gild admin plates. */
  readonly role = input<string | undefined>(undefined);
  /** Trophy points, when known: the tooltip then says how far the next step is. */
  readonly points = input<number | undefined>(undefined);

  readonly isAdmin = computed(() => this.role()?.toUpperCase() === 'ADMIN');
  readonly staffLabel = computed(() => (this.isAdmin() ? 'ADMIN' : 'STAFF'));

  readonly step = computed(() => titleStep(this.title()));

  /** Plain-text explanation of the plate for the native tooltip. */
  readonly tooltip = computed(() => {
    const step = this.step();
    const base = this.i18n.t('Rango por puntos de trofeo: {title} (desde {points} pts)', {
      title: this.i18n.t(step.label), points: step.points,
    });
    const points = this.points();
    if (points === undefined) {
      return base;
    }
    const progress = ladderProgress(points);
    if (progress.next === null) {
      return base + ' · ' + this.i18n.t('Rango máximo');
    }
    return base + ' · ' + this.i18n.t('{n} pts para {title}', { n: progress.remaining, title: this.i18n.t(progress.next.label) });
  });
}
