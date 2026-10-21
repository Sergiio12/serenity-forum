import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Tag } from '../../core/models/api.models';
import { AppIconComponent } from '../icon/icon.component';

/**
 * A clickable tag chip that leads to the tag page, XenForo style.
 */
@Component({
  selector: 'app-tag-chip',
  standalone: true,
  imports: [RouterLink, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (tag(); as tag) {
      <a class="tag-chip" [routerLink]="['/etiquetas', tag.slug]" [attr.aria-label]="'Etiqueta ' + tag.title">
        <app-icon name="tag" [size]="11" />
        {{ tag.title }}
      </a>
    }
  `,
  styles: `
    .tag-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-height: 24px; /* objetivo táctil mínimo; el chip sigue viéndose fino */
      padding: 1px 9px 2px;
      border-radius: 999px;
      border: 1px solid var(--line);
      background: var(--panel-raised);
      color: inherit;
      font-size: 0.6875rem;
      line-height: 1.5;
      text-decoration: none;
      transition: border-color 0.15s, color 0.15s;
    }

    .tag-chip:hover {
      border-color: var(--accent);
      color: var(--accent);
    }
  `,
})
export class TagChipComponent {
  readonly tag = input.required<Tag | null>();

  /** Size class for compact listings. */
  readonly small = input(false);

  readonly classes = computed(() => ({ small: this.small() }));
}
