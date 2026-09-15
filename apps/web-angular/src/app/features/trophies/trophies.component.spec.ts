import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { TrophiesComponent } from './trophies.component';
import { ForumApi } from '../../core/forum-api.service';
import { Trophy } from '../../core/models/api.models';

const buildTrophy = (code: string, metric: Trophy['metric'] = 'POSTS'): Trophy => ({
  code,
  title: 'Trofeo ' + code,
  description: 'Descripción de ' + code,
  points: 5,
  metric,
  threshold: 10,
});

describe('TrophiesComponent — catálogo de trofeos', () => {
  let fixture: ComponentFixture<TrophiesComponent>;
  let response: Trophy[] | { fail: true };
  let loads: number;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [TrophiesComponent],
      providers: [
        provideRouter([]),
        {
          provide: ForumApi,
          useValue: {
            trophies: () => {
              loads += 1;
              return 'fail' in response
                ? throwError(() => new Error('500'))
                : of(response);
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(TrophiesComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    response = [buildTrophy('primer_hilo'), buildTrophy('bien_recibido', 'LIKES_RECEIVED')];
    loads = 0;
  });

  it('pinta el catálogo con puntos y umbral de cada trofeo', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).toContain('Trofeo primer_hilo');
    expect(el.textContent).toContain('Trofeo bien_recibido');
    expect(el.textContent).toContain('Escalera de títulos'); // fija el lenguaje de rangos
  });

  it('explica la métrica en lenguaje llano', () => {
    const component = setup();
    expect(component.metricLabel('POSTS')).toBe('mensajes publicados');
    expect(component.metricLabel('LIKES_RECEIVED')).toBe('me gusta recibidos');
  });

  it('el fallo entra en su estado y Reintentar recarga el catálogo', () => {
    response = { fail: true };
    const component = setup();
    fixture.detectChanges();

    expect(component.failed()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar los trofeos');

    response = [buildTrophy('recuperado')];
    fixture.nativeElement.querySelector<HTMLButtonElement>('.empty-state button')!.click();

    expect(loads).toBe(2);
    expect(component.failed()).toBe(false);
    expect(component.trophies()[0].code).toBe('recuperado');
  });
});
