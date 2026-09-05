import { Pipe, PipeTransform } from '@angular/core';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

/**
 * Formats an ISO timestamp as a compact relative time in Spanish,
 * e.g. "hace 5 min", "ayer", "hace 3 meses" (XenForo style).
 */
@Pipe({ name: 'timeAgo', standalone: true })
export class RelativeTimePipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    if (!value) {
      return '';
    }
    const then = new Date(value).getTime();
    if (Number.isNaN(then)) {
      return '';
    }
    const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000));
    if (seconds < MINUTE) {
      return 'ahora mismo';
    }
    if (seconds < HOUR) {
      return `hace ${Math.floor(seconds / MINUTE)} min`;
    }
    if (seconds < DAY) {
      return `hace ${Math.floor(seconds / HOUR)} h`;
    }
    if (seconds < 2 * DAY) {
      return 'ayer';
    }
    if (seconds < MONTH) {
      return `hace ${Math.floor(seconds / DAY)} días`;
    }
    if (seconds < YEAR) {
      return `hace ${Math.floor(seconds / MONTH)} mes${seconds < 2 * MONTH ? '' : 'es'}`;
    }
    return `hace ${Math.floor(seconds / YEAR)} año${seconds < 2 * YEAR ? '' : 's'}`;
  }
}
