import { Pipe, PipeTransform, inject } from '@angular/core';

import { I18nService } from '../../core/i18n/i18n.service';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

/**
 * Formats an ISO timestamp as a compact relative time in the interface
 * language, e.g. "hace 5 min", "ayer", "hace 3 meses" (XenForo style).
 * Impure so a language switch re-renders the stamps already on screen; the
 * arithmetic is a handful of divisions per check.
 */
@Pipe({ name: 'timeAgo', standalone: true, pure: false })
export class RelativeTimePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(value: string | null | undefined): string {
    if (!value) {
      return '';
    }
    const then = new Date(value).getTime();
    if (Number.isNaN(then)) {
      return '';
    }
    const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000));
    const t = (text: string, n?: number): string => this.i18n.t(text, n === undefined ? undefined : { n });
    if (seconds < MINUTE) {
      return t('ahora mismo');
    }
    if (seconds < HOUR) {
      return t('hace {n} min', Math.floor(seconds / MINUTE));
    }
    if (seconds < DAY) {
      return t('hace {n} h', Math.floor(seconds / HOUR));
    }
    if (seconds < 2 * DAY) {
      return t('ayer');
    }
    if (seconds < MONTH) {
      return t('hace {n} días', Math.floor(seconds / DAY));
    }
    if (seconds < YEAR) {
      return seconds < 2 * MONTH ? t('hace 1 mes') : t('hace {n} meses', Math.floor(seconds / MONTH));
    }
    return seconds < 2 * YEAR ? t('hace 1 año') : t('hace {n} años', Math.floor(seconds / YEAR));
  }
}
