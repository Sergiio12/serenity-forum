import { RelativeTimePipe } from './relative-time.pipe';

describe('RelativeTimePipe', () => {
  const pipe = new RelativeTimePipe();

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
