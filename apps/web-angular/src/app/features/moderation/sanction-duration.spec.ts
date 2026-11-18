import {
  DURATION_PRESETS, banProgress, durationSeconds, durationText, liveSeconds, longDateTime, originalDuration, remainingLabel,
} from './sanction-duration';

describe('sanction-duration', () => {
  it('suma días, horas, minutos y segundos', () => {
    expect(durationSeconds({ days: 1, hours: 2, minutes: 3, seconds: 4 })).toBe(86_400 + 7_200 + 180 + 4);
  });

  it('una duración vacía no es cero: es «sin duración», para que no pase por permanente sin querer', () => {
    expect(durationSeconds({ days: 0, hours: 0, minutes: 0, seconds: 0 })).toBeNull();
  });

  it('cada atajo del diálogo vale lo que dice su etiqueta', () => {
    const byLabel = Object.fromEntries(DURATION_PRESETS.map((preset) => [preset.label, durationSeconds(preset)]));
    expect(byLabel).toEqual({ '1 h': 3_600, '24 h': 86_400, '7 días': 7 * 86_400, '30 días': 30 * 86_400 });
  });

  it('la cuenta atrás muestra todas las unidades que tiene y ninguna de más', () => {
    expect(durationText(2 * 86_400 + 5 * 3_600 + 12 * 60 + 43)).toBe('2d 5h 12m 43s');
    expect(durationText(3_600 + 1)).toBe('1h 0m 1s');
    expect(durationText(59)).toBe('59s');
    expect(durationText(0)).toBe('0s');
    expect(durationText(-5)).toBe('0s');
  });

  it('una fecha ausente se pinta como raya, no como «Invalid Date»', () => {
    expect(longDateTime(null)).toBe('—');
    expect(longDateTime('2026-10-10T09:05:07Z')).toMatch(/2026/);
  });

  describe('ventana de una sanción', () => {
    const now = new Date('2026-09-15T12:00:00Z').getTime();
    const temporal = {
      createdAt: '2026-09-15T06:00:00Z', expiresAt: '2026-09-15T18:00:00Z', remainingSeconds: 21_600, liftedAt: null,
    };

    it('cuenta el tiempo vivo contra el reloj que se le pasa', () => {
      expect(liveSeconds(temporal, now)).toBe(21_600);
      expect(liveSeconds(temporal, now + 3_600_000)).toBe(18_000);
      const expiry = new Date(temporal.expiresAt).getTime();
      expect(liveSeconds(temporal, expiry - 1)).toBe(1);
      expect(liveSeconds(temporal, expiry)).toBe(0);
      expect(liveSeconds({ ...temporal, liftedAt: '2026-09-15T07:00:00Z' }, now)).toBe(0);
      expect(liveSeconds({ ...temporal, expiresAt: null, remainingSeconds: -1 }, now)).toBe(-1);
      expect(liveSeconds({ ...temporal, expiresAt: null, remainingSeconds: -1, liftedAt: '2026-09-15T07:00:00Z' }, now))
        .toBe(0);
    });

    it('la etiqueta de la tabla es compacta y habla del estado cuando toca', () => {
      expect(remainingLabel(temporal, now)).toBe('6h 0m');
      expect(remainingLabel({ ...temporal, expiresAt: '2026-09-18T07:30:00Z' }, now)).toBe('2d 19h');
      expect(remainingLabel({ ...temporal, expiresAt: '2026-09-15T12:04:10Z' }, now)).toBe('4m 10s');
      expect(remainingLabel({ ...temporal, liftedAt: '2026-09-15T07:00:00Z' }, now)).toBe('Levantada');
      expect(remainingLabel(temporal, new Date(temporal.expiresAt).getTime())).toBe('Expirada');
      const swept = { ...temporal, remainingSeconds: 0, liftedAt: '2026-09-15T18:01:00Z',
        liftedByUsername: null, liftNote: 'Sanción expirada' };
      expect(remainingLabel(swept, now)).toBe('Expirada');
      expect(remainingLabel({ ...swept, liftedByUsername: 'Eva' }, now)).toBe('Levantada');
      expect(remainingLabel({ ...temporal, expiresAt: null, remainingSeconds: -1 }, now)).toBe('Permanente');
      expect(remainingLabel({ ...temporal, expiresAt: null, remainingSeconds: -1, liftedAt: '2026-09-15T07:00:00Z' }, now))
        .toBe('Levantada');
    });

    it('la duración original y la parte cumplida salen de las fechas, no del contador', () => {
      expect(originalDuration(temporal)).toBe('12h 0m 0s');
      expect(originalDuration({ ...temporal, expiresAt: null, remainingSeconds: -1 })).toBe('Permanente');
      expect(banProgress(temporal, now)).toBe(50);
      expect(banProgress(temporal, now - 100 * 3_600_000)).toBe(0);
      expect(banProgress(temporal, now + 100 * 3_600_000)).toBe(100);
      expect(banProgress({ ...temporal, expiresAt: null, remainingSeconds: -1 }, now)).toBe(100);
    });
  });
});
