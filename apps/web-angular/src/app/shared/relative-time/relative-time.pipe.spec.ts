import { TestBed } from '@angular/core/testing';

import { I18nService } from '../../core/i18n/i18n.service';
import { RelativeTimePipe } from './relative-time.pipe';

describe('RelativeTimePipe', () => {
  let pipe: RelativeTimePipe;

  beforeEach(() => {
    localStorage.clear();
    pipe = TestBed.runInInjectionContext(() => new RelativeTimePipe());
  });

  afterEach(() => localStorage.clear());

  it('follows the interface language, singular and plural included', async () => {
    await TestBed.inject(I18nService).set('en');
    expect(pipe.transform(new Date().toISOString())).toBe('just now');
    expect(pipe.transform(new Date(Date.now() - 5 * 60_000).toISOString())).toBe('5 min ago');
    expect(pipe.transform(new Date(Date.now() - 30 * 3_600_000).toISOString())).toBe('yesterday');
    expect(pipe.transform(new Date(Date.now() - 40 * 86_400_000).toISOString())).toBe('1 month ago');
    expect(pipe.transform(new Date(Date.now() - 800 * 86_400_000).toISOString())).toBe('2 years ago');
  });

  it('returns an empty string for missing values', () => {
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform('')).toBe('');
    expect(pipe.transform('not-a-date')).toBe('');
  });

  it('says "ahora mismo" for fresh timestamps', () => {
    const now = new Date().toISOString();
    expect(pipe.transform(now)).toBe('ahora mismo');
  });

  it('formats minutes and hours', () => {
    const fiveMinAgo = new Date(Date.now() - 5 * 60_000).toISOString();
    const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000).toISOString();
    expect(pipe.transform(fiveMinAgo)).toBe('hace 5 min');
    expect(pipe.transform(twoHoursAgo)).toBe('hace 2 h');
  });

  it('says "ayer" between one and two days', () => {
    const yesterday = new Date(Date.now() - 30 * 3_600_000).toISOString();
    expect(pipe.transform(yesterday)).toBe('ayer');
  });

  it('formats days and months', () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const twoMonthsAgo = new Date(Date.now() - 70 * 86_400_000).toISOString();
    expect(pipe.transform(threeDaysAgo)).toBe('hace 3 días');
    expect(pipe.transform(twoMonthsAgo)).toBe('hace 2 meses');
  });
});
