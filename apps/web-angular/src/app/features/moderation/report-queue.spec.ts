import { Page, Report } from '../../core/models/api.models';
import { reconcileReport } from './report-queue';

const report = (id: number, status: Report['status']): Report => ({ id, status } as Report);
const page: Page<Report> = { items: [report(1, 'OPEN'), report(2, 'OPEN')], page: 0, size: 15, totalElements: 2, totalPages: 1 };

describe('reconcileReport', () => {
  it('retira de abiertas solo la denuncia confirmada y ajusta el total', () => {
    const result = reconcileReport(page, 1, 'OPEN', report(1, 'RESOLVED'))!;
    expect(result.items.map((item) => item.id)).toEqual([2]);
    expect(result.totalElements).toBe(1);
    expect(page.items).toHaveLength(2);
  });

  it('en todas conserva el elemento con la respuesta confirmada', () => {
    const updated = report(1, 'DISMISSED');
    const result = reconcileReport(page, 1, 'ALL', updated)!;
    expect(result.items).toEqual([updated, page.items[1]]);
    expect(result.totalElements).toBe(2);
  });

  it('ajusta el número de páginas cuando el total cae por debajo del límite', () => {
    const result = reconcileReport({ ...page, size: 1, totalPages: 2 }, 1, 'OPEN', report(1, 'RESOLVED'))!;
    expect(result.totalElements).toBe(1);
    expect(result.totalPages).toBe(1);
  });

  it('no cambia una página distinta o ausente', () => {
    expect(reconcileReport(page, 42, 'OPEN')).toBe(page);
    expect(reconcileReport(null, 42, 'OPEN')).toBeNull();
  });
});
