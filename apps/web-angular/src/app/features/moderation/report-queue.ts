import { tk } from '../../core/i18n/i18n.service';
import { Page, Report, ReportStatus } from '../../core/models/api.models';

export type QueueFilter = ReportStatus | 'ALL';

export const REPORT_FILTERS: QueueFilter[] = ['OPEN', 'RESOLVED', 'DISMISSED', 'ALL'];
export const REPORT_FILTER_LABELS: Record<QueueFilter, string> = {
  OPEN: tk('Abiertas'), RESOLVED: tk('Resueltas'), DISMISSED: tk('Descartadas'), ALL: tk('Todas'),
};

/** Reflect a server-confirmed verdict without inventing an outcome locally. */
export function reconcileReport(page: Page<Report> | null, id: number, filter: QueueFilter, updated?: Report): Page<Report> | null {
  if (!page || !page.items.some((item) => item.id === id)) { return page; }
  if (filter === 'ALL' && updated) {
    return { ...page, items: page.items.map((item) => item.id === id ? updated : item) };
  }
  const totalElements = Math.max(0, page.totalElements - 1);
  return {
    ...page,
    items: page.items.filter((item) => item.id !== id),
    totalElements,
    totalPages: page.size > 0 ? Math.ceil(totalElements / page.size) : page.totalPages,
  };
}
