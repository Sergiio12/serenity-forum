import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { AppIconComponent } from '../icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * Numbered pagination bar in the XenForo style: «Anterior / Siguiente» around
 * the window of numbered pages. The controls are real buttons (they fire an
 * action, they do not point to a URL), the current page carries
 * `aria-current="page"` and every page button names its destination so screen
 * readers announce «Página 4» instead of a bare number.
 */
@Component({
  selector: 'app-pagination',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIconComponent, TPipe],
  template: `
    @if (totalPages() > 1) {
      <nav class="pagination" [attr.aria-label]="'Paginación' | t">
        <button class="page page-step" type="button"
                [disabled]="currentPage() <= 0"
                (click)="goTo(currentPage() - 1)"
                [attr.aria-label]="'Página anterior' | t" [attr.title]="'Página anterior' | t">
          <app-icon name="chevron-left" [size]="13" />
          <span class="page-label">{{ 'Anterior' | t }}</span>
        </button>
        @for (page of visiblePages(); track page) {
          @if (page === -1) {
            <span class="page gap" aria-hidden="true">…</span>
          } @else {
            <button class="page" type="button"
                    [class.current]="page === currentPage()"
                    [attr.aria-current]="page === currentPage() ? 'page' : null"
                    [attr.aria-label]="'Página {n}' | t: { n: page + 1 }"
                    (click)="goTo(page)">
              <app-icon name="book" [size]="11" /> {{ page + 1 }}
            </button>
          }
        }
        <button class="page page-step" type="button"
                [disabled]="currentPage() >= totalPages() - 1"
                (click)="goTo(currentPage() + 1)"
                [attr.aria-label]="'Página siguiente' | t" [attr.title]="'Página siguiente' | t">
          <span class="page-label">{{ 'Siguiente' | t }}</span>
          <app-icon name="chevron-right" [size]="13" />
        </button>
      </nav>
    }
  `,
  styles: [`
    .pagination { display: flex; gap: 0.3rem; flex-wrap: wrap; align-items: center; }
    .page {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.25rem;
      min-width: 2rem;
      min-height: 2rem;
      text-align: center;
      padding: 0.3rem 0.5rem;
      border-radius: 4px;
      border: 1px solid var(--line);
      background: var(--panel);
      color: var(--text-soft);
      font: inherit;
      font-size: 0.85rem;
      cursor: pointer;
      user-select: none;
    }
    .page:hover:not(:disabled):not(.current) { border-color: var(--accent); color: var(--accent); }
    .page.current {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--on-accent);
      font-weight: 600;
      cursor: default;
    }
    .page:disabled { opacity: 0.45; cursor: not-allowed; }
    .page-step { font-weight: 600; }
    .gap { border: none; background: none; cursor: default; }
    @media (max-width: 40em) {
      .page-label { display: none; }
    }
  `],
})
export class PaginationComponent {
  readonly currentPage = input(0);
  readonly totalPages = input(1);
  readonly pageSelected = output<number>();

  readonly visiblePages = computed(() => {
    const total = this.totalPages();
    const current = this.currentPage();
    const pages: number[] = [];
    for (let index = 0; index < total; index++) {
      if (index <= 1 || index >= total - 2 || Math.abs(index - current) <= 1) {
        pages.push(index);
      } else if (pages[pages.length - 1] !== -1) {
        pages.push(-1);
      }
    }
    return pages;
  });

  /** Emits a page change only when the destination exists and differs. */
  goTo(page: number): void {
    if (page >= 0 && page < this.totalPages() && page !== this.currentPage()) {
      this.pageSelected.emit(page);
    }
  }
}
