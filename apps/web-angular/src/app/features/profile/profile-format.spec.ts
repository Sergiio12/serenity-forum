import { likeSummary, shortDate, xenDate } from './profile-format';

describe('profile-format', () => {
  it('shortDate habla como el foro: día, mes abreviado y año', () => {
    expect(shortDate('2020-06-08T10:00:00Z')).toBe('8 jun 2020');
  });

  it('xenDate distingue hoy, ayer, este año y otros años', () => {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 86400000);
    expect(xenDate(now.toISOString())).toMatch(/^Hoy a las \d{2}:\d{2}$/);
    expect(xenDate(yesterday.toISOString())).toMatch(/^Ayer a las \d{2}:\d{2}$/);
    expect(xenDate('2019-09-12T09:30:00')).toMatch(/^12 sep 2019 a las \d{2}:\d{2}$/);
  });

  it('likeSummary enumera a las personas y suma las que no nombra', () => {
    expect(likeSummary([], 0)).toBe('');
    expect(likeSummary(['ana'], 1)).toBe('A ana le gusta esto.');
    expect(likeSummary(['ana', 'bea'], 2)).toBe('A ana y bea les gusta esto.');
    expect(likeSummary(['ana', 'bea', 'carla'], 5)).toBe('A ana, bea y carla les gusta esto. y a 2 persona(s) más.');
  });
});
