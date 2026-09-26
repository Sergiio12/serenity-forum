import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PaginationComponent } from './pagination.component';

describe('PaginationComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [PaginationComponent] });
  });

  const build = (currentPage: number, totalPages: number): ComponentFixture<PaginationComponent> => {
    const fixture = TestBed.createComponent(PaginationComponent);
    fixture.componentRef.setInput('currentPage', currentPage);
    fixture.componentRef.setInput('totalPages', totalPages);
    fixture.detectChanges();
    return fixture;
  };

  it('computes a compact page window around the current page', () => {
    expect(build(4, 12).componentInstance.visiblePages()).toEqual([0, 1, -1, 3, 4, 5, -1, 10, 11]);
  });

  it('shows every page when there are few', () => {
    expect(build(0, 3).componentInstance.visiblePages()).toEqual([0, 1, 2]);
  });

  it('does not repeat ellipsis separators', () => {
    const pages = build(5, 30).componentInstance.visiblePages();
    const doubleGap = pages.some((page, index) => page === -1 && pages[index + 1] === -1);
    expect(doubleGap).toBe(false);
  });

  it('emits the previous and next page from the step buttons', () => {
    const fixture = build(3, 7);
    const emitted: number[] = [];
    fixture.componentInstance.pageSelected.subscribe((page) => emitted.push(page));
    const element = fixture.nativeElement as HTMLElement;
    const [previous, next] = Array.from(element.querySelectorAll<HTMLButtonElement>('.page-step'));
    next.click();
    previous.click();
    expect(emitted).toEqual([4, 2]);
  });

  it('disables the step buttons at both ends', () => {
    const first = build(0, 5).nativeElement as HTMLElement;
    const [prevFirst, nextFirst] = Array.from(first.querySelectorAll<HTMLButtonElement>('.page-step'));
    expect(prevFirst.disabled).toBe(true);
    expect(nextFirst.disabled).toBe(false);

    const last = build(4, 5).nativeElement as HTMLElement;
    const [prevLast, nextLast] = Array.from(last.querySelectorAll<HTMLButtonElement>('.page-step'));
    expect(prevLast.disabled).toBe(false);
    expect(nextLast.disabled).toBe(true);
  });

  it('does not re-emit when the current page is clicked', () => {
    const fixture = build(2, 6);
    const emitted: number[] = [];
    fixture.componentInstance.pageSelected.subscribe((page) => emitted.push(page));
    fixture.componentInstance.goTo(2);
    fixture.componentInstance.goTo(-1);
    fixture.componentInstance.goTo(6);
    expect(emitted).toEqual([]);
  });

  it('marks the current page with aria-current and names every page', () => {
    const element = build(1, 4).nativeElement as HTMLElement;
    const current = element.querySelector<HTMLButtonElement>('.page.current');
    expect(current?.getAttribute('aria-current')).toBe('page');
    expect(current?.getAttribute('aria-label')).toBe('Página 2');
    for (const button of Array.from(element.querySelectorAll<HTMLButtonElement>('.page:not(.page-step)'))) {
      expect(button.getAttribute('aria-label')).toMatch(/^Página \d+$/);
    }
  });
});
