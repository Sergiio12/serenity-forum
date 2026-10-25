import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MEMBER_TITLES, ladderProgress, titleStep } from './member-titles';

describe('member-titles — la escalera de rangos, igual que en la API', () => {
  it('copia paso a paso MemberTitle.java: mismo orden, mismos puntos, mismos títulos, mismos slugs', () => {
    const source = readFileSync(join(__dirname, '../../../../api-java/src/main/java/com/serenity/forum/trophy/MemberTitle.java'), 'utf8');
    const steps = Array.from(source.matchAll(/^\s+[A-Z_]+\((\d+), "([^"]+)", "([^"]+)"\)/gm))
      .map((match) => ({ points: Number(match[1]), title: match[2], slug: match[3] }));
    expect(steps.length).toBeGreaterThanOrEqual(6);
    expect(MEMBER_TITLES.map((step) => ({ points: step.points, title: step.title, slug: step.slug }))).toEqual(steps);
    // El modificador CSS de la placa deriva del slug: una sola fuente de nombres.
    MEMBER_TITLES.forEach((step) => expect(step.css).toBe('rank--' + step.slug));
  });

  it('resuelve el rango por puntos como la API y dice cuánto falta para el siguiente', () => {
    expect(ladderProgress(0)).toMatchObject({ current: { title: 'Nuevo miembro' }, next: { title: 'Miembro activo' }, remaining: 15, percent: 0 });
    expect(ladderProgress(10)).toMatchObject({ current: { title: 'Nuevo miembro' }, remaining: 5, percent: 67 });
    expect(ladderProgress(15)).toMatchObject({ current: { title: 'Miembro activo' }, next: { title: 'Miembro conocido' }, remaining: 30, percent: 0 });
    expect(ladderProgress(149)).toMatchObject({ current: { title: 'Veterano del foro' }, remaining: 1 });
    expect(ladderProgress(250)).toEqual({ current: MEMBER_TITLES[5], next: null, remaining: 0, percent: 100 });
    expect(ladderProgress(9999).next).toBeNull();
    expect(ladderProgress(-3).current.title).toBe('Nuevo miembro');
  });

  it('un título desconocido conserva su texto y toma el aspecto del primer peldaño en vez de romper la placa', () => {
    expect(titleStep('Leyenda del foro').icon).toBe('crown');
    expect(titleStep('Algo raro')).toMatchObject({ css: 'rank--new', label: 'Algo raro', title: 'Algo raro' });
    expect(titleStep(null).title).toBe('Nuevo miembro');
    expect(titleStep('  ').label).toBe('Nuevo miembro');
  });
});
