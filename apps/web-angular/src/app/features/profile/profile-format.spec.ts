import { clockTime, dayLabel, likeSummary, shortDate, xenDate } from './profile-format';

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

  it('dayLabel y clockTime reparten la fecha entre el encabezado del día y la hora de la fila', () => {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 86400000);
    expect(dayLabel(now.toISOString())).toBe('Hoy');
    expect(dayLabel(yesterday.toISOString())).toBe('Ayer');
    expect(dayLabel('2019-09-12T09:30:00')).toBe('12 sep 2019');
    const january = new Date(now.getFullYear(), 0, 5);
    if (now.getTime() - january.getTime() > 2 * 86400000) { // not today nor yesterday: first week of January aside
      expect(dayLabel(january.toISOString())).toBe('5 ene');
    }
    expect(clockTime('2019-09-12T09:30:00')).toMatch(/^\d{2}:\d{2}$/);
    const t = (key: string, params: Record<string, string | number> = {}) =>
      ({ Hoy: 'Today', Ayer: 'Yesterday' }[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]));
    expect(dayLabel(now.toISOString(), t)).toBe('Today');
  });

  it('likeSummary enumera a las personas y suma las que no nombra', () => {
    expect(likeSummary([], 0)).toBe('');
    expect(likeSummary(['ana'], 1)).toBe('A ana le gusta esto.');
    expect(likeSummary(['ana', 'bea'], 2)).toBe('A ana y bea les gusta esto.');
    expect(likeSummary(['ana', 'bea', 'carla'], 5)).toBe('A ana, bea y carla y a 2 persona(s) más les gusta esto.');
  });

  it('con un traductor, las fechas y los «me gusta» salen en el idioma elegido (B-44)', () => {
    const en: Record<string, string> = {
      'jun': 'Jun', 'Hoy a las {time}': 'Today at {time}', '{a} y {b}': '{a} and {b}',
      '{who} y a {n} persona(s) más': '{who} and {n} more', 'A {who} les gusta esto.': '{who} like this.',
      'A {who} le gusta esto.': '{who} likes this.',
    };
    const t = (text: string, params?: Record<string, string | number | null | undefined>) =>
      (en[text] ?? text).replace(/\{(\w+)\}/g, (_m, key: string) => String(params?.[key] ?? ''));
    expect(shortDate('2020-06-08T10:00:00Z', t)).toBe('8 Jun 2020');
    expect(xenDate(new Date().toISOString(), t, 'en-GB')).toMatch(/^Today at \d{2}:\d{2}$/);
    expect(likeSummary(['ana'], 1, t)).toBe('ana likes this.');
    expect(likeSummary(['ana', 'bea', 'carla'], 5, t)).toBe('ana, bea and carla and 2 more like this.');
  });
});
