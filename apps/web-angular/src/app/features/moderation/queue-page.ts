import { Page } from '../../core/models/api.models';

/**
 * A queue can shrink between the click and the read (or while a verdict is
 * being saved). An empty page past the new end is not an empty queue. Retry
 * the last available page, including page zero when the whole queue emptied.
 * A valid empty page is left alone; only a strictly smaller page is returned,
 * so repeated changes can never make recovery loop on the same page.
 */
export function queueRecoveryPage(page: Pick<Page<unknown>, 'items' | 'totalPages'>, requested: number): number | null {
  const last = Math.max(0, page.totalPages - 1);
  return page.items.length === 0 && requested > last ? last : null;
}
