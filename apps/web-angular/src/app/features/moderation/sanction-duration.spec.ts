import { DURATION_PRESETS, durationSeconds, durationText, longDateTime } from './sanction-duration';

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
});
