import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const TITLE_CLASSES: Record<string, string> = {
  'Nuevo miembro': 'rank--new',
  'Miembro activo': 'rank--active',
  'Miembro conocido': 'rank--known',
  'Veterano del foro': 'rank--veteran',
  'Experto del foro': 'rank--expert',
  'Leyenda del foro': 'rank--legend',
};

/**
 * Displays a member title as a shiny plate, in the spirit of the XenForo
 * banners: gold for administrators, emerald for the staff team and a colored
 * gradient per trophy ladder for everyone else. A light sweep periodically
 * travels across the plate (stronger on staff/admin plates).
 */
@Component({
  selector: 'app-rank-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isStaff()) {
      <span class="rank rank--team" [class.rank--admin]="isAdmin()">{{ staffLabel() }}</span>
    }
    <span class="rank {{ rankClass() }}">{{ title() }}</span>
  `,
  styles: [`
    /* La chapa nunca ensancha la fila donde va: si no cabe, se recorta con
       puntos suspensivos (el título completo sigue en el perfil) (U-49). */
    :host { display: inline-block; max-width: 100%; vertical-align: baseline; }

    .rank {
      position: relative;
      display: inline-block;
      box-sizing: border-box;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 0.72rem;
      font-weight: 700;
      padding: 0.14rem 0.55rem;
      border-radius: 5px;
      letter-spacing: 0.03em;
      border: 1px solid rgba(255, 255, 255, 0.06);
      text-shadow: 0 1px 1px rgba(0, 0, 0, 0.18);
      isolation: isolate;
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
      box-shadow: 0 0 10px rgba(46, 168, 134, 0.28);
      text-transform: uppercase;
    }

    .rank--team::after {
      background: linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent);
      animation-duration: 3s;
    }

    .rank--admin {
      background: linear-gradient(135deg, #f2c14e, #d69e2e);
      color: #2b1f02;
      border-color: rgba(242, 193, 78, 0.7);
      box-shadow: 0 0 12px rgba(242, 193, 78, 0.35);
    }

    .rank--admin::after {
      background: linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.65), transparent);
      animation-duration: 2.3s;
    }

    .rank--new { background: linear-gradient(135deg, rgba(148, 163, 184, 0.22), rgba(148, 163, 184, 0.1)); color: var(--rank-new); }
    .rank--active { background: linear-gradient(135deg, rgba(75, 163, 227, 0.24), rgba(75, 163, 227, 0.1)); color: var(--rank-active); }
    .rank--known { background: linear-gradient(135deg, rgba(46, 168, 134, 0.24), rgba(46, 168, 134, 0.1)); color: var(--rank-known); }
    .rank--veteran { background: linear-gradient(135deg, rgba(224, 169, 93, 0.26), rgba(224, 169, 93, 0.1)); color: var(--rank-veteran); }
    .rank--expert { background: linear-gradient(135deg, rgba(196, 120, 220, 0.26), rgba(196, 120, 220, 0.1)); color: var(--rank-expert); }
    .rank--legend { background: linear-gradient(135deg, rgba(224, 90, 90, 0.28), rgba(224, 90, 90, 0.12)); color: var(--rank-legend); }

    .rank--legend::after { animation-duration: 3.4s; }

    @keyframes rank-shine {
      0%, 55% { left: -70%; }
      85%, 100% { left: 130%; }
    }

    @media (prefers-reduced-motion: reduce) {
      .rank::after { animation: none; display: none; }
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
  readonly title = input.required<string>();
  readonly isStaff = input(false);
  /** Narrow screens: team members show only their team plate. */
  readonly compact = input(false);
  /** Optional role of the member ('MEMBER' | 'STAFF' | 'ADMIN') to gild admin plates. */
  readonly role = input<string | undefined>(undefined);

  readonly isAdmin = computed(() => this.role()?.toUpperCase() === 'ADMIN');
  readonly staffLabel = computed(() => (this.isAdmin() ? 'ADMIN' : 'STAFF'));

  readonly rankClass = computed(() => TITLE_CLASSES[this.title()] ?? 'rank--new');
}
