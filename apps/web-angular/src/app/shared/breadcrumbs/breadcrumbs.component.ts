import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '../../core/i18n/t.pipe';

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
  imports: [TPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="crumbs" [attr.aria-label]="'Ruta de navegación' | t">
      <a routerLink="/" class="crumb home" [attr.aria-label]="'Inicio' | t">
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
    :host {
      display: block;
      min-width: 0;
    }

    .crumbs {
      display: flex;
      align-items: center;
      flex-wrap: nowrap;
      gap: 0.45rem;
      padding: 0.85rem 0;
      font-size: 0.85rem;
      min-width: 0;
    }

    /* The trail is a path, not a heading: a long thread title stays on one
       line with an ellipsis instead of repeating the whole title above the
       real one. */
    .crumb {
      white-space: nowrap;
    }

    .crumb.current {
      /* A block, not inline-flex: text-overflow only clips the text of a
         block container, never the anonymous item of a flex box. */
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
      flex: 0 1 auto;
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
