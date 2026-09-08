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
      font-size: 11px;
      font-weight: 600;
      line-height: 1.5;
      color: #fff;
      background: var(--accent);
      vertical-align: middle;
    }

    .prefix-duda { background: #0074cc; }
    .prefix-apoyo { background: #2e7d32; }
    .prefix-guia { background: var(--accent-bright); }
    .prefix-exito { background: #6a9f58; }
    .prefix-sugerencia { background: #7d5bb7; }
    .prefix-aviso { background: #d48806; }
    .prefix-emergencia { background: #c22e32; }
  `,
})
export class PrefixBadgeComponent {
  readonly prefix = input.required<ThreadPrefix | null>();

  /** Joins the base class with the prefix-specific tone class. */
  badgeClasses(cssClass: string): string {
    return 'prefix-badge ' + cssClass;
  }
}
