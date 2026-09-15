import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** One breadcrumb step; when `link` is set the step is clickable. */
export interface Crumb {
  label: string;
  link?: string | (string | number)[];
}

/**
 * XenForo style breadcrumb trail shown at the top of inner pages.
 */
@Component({
  selector: 'app-breadcrumbs',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="crumbs" aria-label="Ruta de navegación">
      <a routerLink="/" class="crumb home" aria-label="Inicio">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor"
          d="M12 3 2 12h3v8h6v-6h2v6h6v-8h3L12 3z"/></svg>
      </a>
      @for (crumb of items(); track crumb.label; let last = $last) {
        <span class="sep" aria-hidden="true">›</span>
        @if (crumb.link && !last) {
          <a [routerLink]="crumb.link" class="crumb">{{ crumb.label }}</a>
        } @else {
          <span class="crumb current" [attr.aria-current]="last ? 'page' : null">{{ crumb.label }}</span>
        }
      }
    </nav>
  `,
  styles: `
    .crumbs {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.45rem;
      padding: 0.85rem 0;
      font-size: 0.85rem;
    }

    .sep {
      color: var(--text-faint);
    }

    .crumb {
      color: var(--text-muted);
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
    }

    a.crumb:hover {
      color: var(--accent);
    }

    .crumb.current {
      color: var(--text-strong);
      font-weight: 600;
    }

    .home svg {
      width: 15px;
      height: 15px;
    }
  `,
})
export class BreadcrumbsComponent {
  readonly items = input.required<Crumb[]>();
}
