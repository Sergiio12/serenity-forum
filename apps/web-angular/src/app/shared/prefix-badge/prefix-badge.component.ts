import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { ThreadPrefix } from '../../core/models/api.models';

/**
 * The colored label a thread wears, XenForo prefixes style.
 */
@Component({
  selector: 'app-prefix-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (prefix(); as prefix) {
      <span [class]="badgeClasses(prefix.cssClass)">{{ prefix.title }}</span>
    }
  `,
  styles: `
    .prefix-badge {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 4px;
      font-size: 0.6875rem;
      font-weight: 600;
      line-height: 1.5;
      color: var(--on-accent);
      background: var(--accent);
      vertical-align: middle;
    }

    /* Tonos fijos: todos con texto blanco a ≥ 4.5:1 (éxito y aviso se oscurecieron en 2.141.3). */
    .prefix-duda { background: #0074cc; color: #fff; }
    .prefix-apoyo { background: #2e7d32; color: #fff; }
    .prefix-guia { background: var(--accent-bright); }
    .prefix-exito { background: #558047; color: #fff; }
    .prefix-sugerencia { background: #7d5bb7; color: #fff; }
    .prefix-aviso { background: #a26805; color: #fff; }
    .prefix-emergencia { background: #c22e32; color: #fff; }
  `,
})
export class PrefixBadgeComponent {
  readonly prefix = input.required<ThreadPrefix | null>();

  /** Joins the base class with the prefix-specific tone class. */
  badgeClasses(cssClass: string): string {
    return 'prefix-badge ' + cssClass;
  }
}
