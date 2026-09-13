import { TestBed } from '@angular/core/testing';

import { PaginationComponent } from './pagination.component';

describe('PaginationComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [PaginationComponent] });
  });

  const build = (currentPage: number, totalPages: number) => {
    const fixture = TestBed.createComponent(PaginationComponent);
    fixture.componentRef.setInput('currentPage', currentPage);
    fixture.componentRef.setInput('totalPages', totalPages);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('computes a compact page window around the current page', () => {
    expect(build(4, 12).visiblePages()).toEqual([0, 1, -1, 3, 4, 5, -1, 10, 11]);
  });

  it('shows every page when there are few', () => {
    expect(build(0, 3).visiblePages()).toEqual([0, 1, 2]);
  });

  it('does not repeat ellipsis separators', () => {
    const pages = build(5, 30).visiblePages();
    const doubleGap = pages.some((page, index) => page === -1 && pages[index + 1] === -1);
    expect(doubleGap).toBe(false);
  });
});
