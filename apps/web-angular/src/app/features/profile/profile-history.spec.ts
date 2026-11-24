import { Subject, of, throwError } from 'rxjs';

import { PagedHistory } from './profile-history';

describe('PagedHistory', () => {
  const page = (items: number[], totalElements: number) => of({ items, page: 0, size: 20, totalElements, totalPages: 1 });

  it('muestra la vista previa del perfil hasta que llega la primera página', () => {
    const history = new PagedHistory<number>();
    expect(history.shown([1, 2, 3])).toEqual([1, 2, 3]);
    expect(history.hasMore([1, 2, 3], 3)).toBe(false);
    expect(history.hasMore([1, 2, 3], 12)).toBe(true);
  });

  it('la primera página sustituye la vista previa y las siguientes se acumulan', () => {
    const history = new PagedHistory<number>();
    const fetch = jest.fn((p: number) => (p === 0 ? page([1, 2, 3, 4, 5, 6], 8) : page([7, 8], 8)));

    history.load(fetch);
    expect(fetch).toHaveBeenCalledWith(0, PagedHistory.PAGE_SIZE);
    expect(history.shown([1, 2, 3])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(history.total()).toBe(8);
    expect(history.hasMore([1, 2, 3], 3)).toBe(true);

    history.load(fetch);
    expect(fetch).toHaveBeenLastCalledWith(1, PagedHistory.PAGE_SIZE);
    expect(history.items()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(history.hasMore([], 0)).toBe(false);
  });

  it('descarta una página anterior después de cambiar de perfil o de sesión', () => {
    const history = new PagedHistory<number>();
    const old = new Subject<{ items: number[]; page: number; size: number; totalElements: number; totalPages: number }>();
    history.load(() => old);
    history.reset();
    history.load(() => page([2], 1));
    old.next({ items: [1], page: 0, size: 20, totalElements: 1, totalPages: 1 });
    expect(history.items()).toEqual([2]);
    expect(history.total()).toBe(1);
  });

  it('un fallo deja la vista previa y permite reintentar; reset vuelve al principio', () => {
    const history = new PagedHistory<number>();
    history.load(() => throwError(() => new Error('caído')));
    expect(history.loading()).toBe(false);
    expect(history.shown([9])).toEqual([9]);

    history.load(() => page([1], 1));
    expect(history.items()).toEqual([1]);
    history.reset();
    expect(history.items()).toEqual([]);
    expect(history.total()).toBeNull();
  });
});
