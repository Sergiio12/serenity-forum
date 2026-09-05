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
 * Displays a member title with the ladder color used by XenForo boards.
 */
@Component({
  selector: 'app-rank-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isStaff()) {
      <span class="rank rank--staff">STAFF</span>
    }
    <span class="rank {{ rankClass() }}">{{ title() }}</span>
  `,
  styles: [`
    .rank {
      display: inline-block;
      font-size: 0.72rem;
      font-weight: 600;
      padding: 0.1rem 0.5rem;
      border-radius: 3px;
      letter-spacing: 0.02em;
    }
    .rank--staff { background: var(--danger); color: #fff; }
    .rank--new { background: rgba(148, 163, 184, 0.15); color: #94a3b8; }
    .rank--active { background: rgba(75, 163, 227, 0.16); color: #6db3e8; }
    .rank--known { background: rgba(96, 200, 160, 0.16); color: #5fd0a5; }
    .rank--veteran { background: rgba(214, 158, 84, 0.16); color: #e0a95d; }
    .rank--expert { background: rgba(196, 120, 220, 0.18); color: #cf8fe0; }
    .rank--legend { background: rgba(224, 90, 90, 0.18); color: #ee7d7d; }
  `],
})
export class RankBadgeComponent {
  readonly title = input.required<string>();
  readonly isStaff = input(false);

  readonly rankClass = computed(() => TITLE_CLASSES[this.title()] ?? 'rank--new');
}
