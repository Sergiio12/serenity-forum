import { MINIMUM_AGE, latestAllowedBirthDate } from './age-policy';

describe('age policy', () => {
  it('la edad mínima es la que aplica la API', () => {
    expect(MINIMUM_AGE).toBe(16);
  });

  it('la última fecha de nacimiento admitida es hoy menos la edad mínima, en calendario local', () => {
    expect(latestAllowedBirthDate(new Date(2026, 9, 10))).toBe('2010-10-10');
    expect(latestAllowedBirthDate(new Date(2026, 0, 5))).toBe('2010-01-05');
    expect(latestAllowedBirthDate(new Date(2026, 9, 10), 18)).toBe('2008-10-10');
  });

  it('el 29 de febrero cae en el 1 de marzo cuando el año destino no es bisiesto', () => {
    expect(latestAllowedBirthDate(new Date(2024, 1, 29), 1)).toBe('2023-03-01');
  });
});
