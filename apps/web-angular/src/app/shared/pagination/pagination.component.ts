import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/**
 * Numbered pagination bar in the XenForo style.
 */
@Component({
  selector: 'app-pagination',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (totalPages() > 1) {
      <nav class="pagination" aria-label="Paginación">
        @for (page of visiblePages(); track page) {
          @if (page === -1) {
            <span class="page gap">…</span>
          } @else {
            <a class="page"
               [class.current]="page === currentPage()"
               href="javascript:void(0)"
               (click)="pageSelected.emit(page)">
              {{ page + 1 }}
            </a>
          }
        }
      </nav>
    }
  `,
  styles: [`
    .pagination { display: flex; gap: 0.3rem; flex-wrap: wrap; align-items: center; }
    .page {
      min-width: 2rem;
      text-align: center;
      padding: 0.3rem 0.5rem;
      border-radius: 4px;
      border: 1px solid var(--line);
      background: var(--panel);
      color: var(--text-soft);
      text-decoration: none;
      font-size: 0.85rem;
    }
    .page:hover { border-color: var(--accent); color: var(--accent); }
    .page.current { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
    .gap { border: none; background: none; }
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
}
