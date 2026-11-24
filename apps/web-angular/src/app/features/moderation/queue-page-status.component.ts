import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Page } from '../../core/models/api.models';
import { TPipe } from '../../core/i18n/t.pipe';

/** A stable live region announces the page that actually arrived, not the requested or cached one. */
@Component({
  selector: 'app-queue-page-status',
  standalone: true,
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="queue-page-status" role="status" aria-live="polite" aria-atomic="true">
      @if (page(); as current) {
        @if (current.totalPages > 0) {
          {{ 'Página {n} de {total}' | t: { n: current.page + 1, total: current.totalPages } }}
        } @else {
          <span class="visually-hidden">{{ 'Sin resultados' | t }}</span>
        }
      }
    </span>
  `,
  styles: [`
    :host { display: block; margin-inline-start: auto; }
    .queue-page-status { color: var(--text-muted); font-size: 0.8rem; font-weight: 600; font-variant-numeric: tabular-nums; }
  `],
})
export class QueuePageStatusComponent {
  /** Null while loading or failed: don't announce a stale or non-existent page. */
  readonly page = input<Page<unknown> | null>(null);
}
