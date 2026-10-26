import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { TrophiesComponent } from './trophies.component';
import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { MemberTitleStep, Trophy, UserTrophy } from '../../core/models/api.models';

const buildTrophy = (code: string, metric: Trophy['metric'] = 'POSTS', threshold = 10): Trophy => ({
  code,
  title: 'Trofeo ' + code,
  description: 'Descripción de ' + code,
  points: 5,
  metric,
  threshold,
});

const LADDER: MemberTitleStep[] = [
  { title: 'Nuevo miembro', requiredPoints: 0, slug: 'new' },
  { title: 'Miembro activo', requiredPoints: 15, slug: 'active' },
  { title: 'Miembro conocido', requiredPoints: 45, slug: 'known' },
];

describe('TrophiesComponent — catálogo de trofeos', () => {
  let fixture: ComponentFixture<TrophiesComponent>;
  let response: Trophy[] | { fail: true };
  let ladder: MemberTitleStep[] | { fail: true };
  let loads: number;
  let me: string | null;
  let mine: UserTrophy[];
  let profileCalls: string[];

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [TrophiesComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { user: () => (me ? { username: me } : null), isAuthenticated: () => me !== null } },
        {
          provide: ForumApi,
          useValue: {
            trophies: () => {
              loads += 1;
              return 'fail' in response
                ? throwError(() => new Error('500'))
                : of(response);
            },
            memberTitles: () => ('fail' in ladder ? throwError(() => new Error('500')) : of(ladder)),
            member: (username: string) => {
              profileCalls.push(username);
              return of({ trophies: mine });
            },
            memberRank: () => of({ position: 3, totalMembers: 9, points: 20, title: 'Miembro activo', nextTitle: 'Miembro conocido', pointsToNext: 25 }),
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
    ladder = LADDER;
    loads = 0;
    me = null;
    mine = [];
    profileCalls = [];
  });

  it('pinta el catálogo agrupado por familia y la escalera que publica el servidor', () => {
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).toContain('Trofeo primer_hilo');
    expect(el.textContent).toContain('Trofeo bien_recibido');
    expect(component.groups().map((group) => group.key)).toEqual(['POSTS', 'LIKES_RECEIVED']);
    expect(el.textContent).toContain('Por participar');
    expect(el.textContent).toContain('Por ayudar');
    expect(el.textContent).toContain('Escalera de títulos');
    const chips = Array.from(el.querySelectorAll('.rank-chip')).map((chip) => chip.textContent!.replace(/\s+/g, ' ').trim());
    expect(chips).toEqual(['Nuevo miembro · 0', 'Miembro activo · 15', 'Miembro conocido · 45']);
    // Cada peldaño lleva al directorio acotado a ese rango, con el tinte de su placa.
    const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('.rank-chip a'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/miembros?rango=new', '/miembros?rango=active', '/miembros?rango=known',
    ]);
    expect(links[1].getAttribute('aria-label')).toBe('Miembros con el título Miembro activo');
    expect(el.querySelectorAll('.rank-chip')[2].classList).toContain('tint-rank--known');
  });

  it('un visitante no pide su perfil ni ve progreso propio', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;
    expect(profileCalls).toEqual([]);
    expect(el.querySelector('.my-standing')).toBeNull();
    expect(el.querySelector('.trophy-row.earned')).toBeNull();
    expect(el.querySelector('.rank-chip.current')).toBeNull();
  });

  it('con sesión marca los trofeos conseguidos, la fecha y el peldaño actual de la escalera', () => {
    me = 'piano_y_lluvia';
    mine = [{ code: 'primer_hilo', title: 'Trofeo primer_hilo', points: 5, awardedAt: new Date(Date.now() - 86_400_000).toISOString() }];
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(profileCalls).toEqual(['piano_y_lluvia']);
    expect(component.earnedCount()).toBe(1);
    expect(el.textContent).toContain('1 de 2 trofeos');
    expect(el.textContent).toContain('Te faltan 25 puntos para Miembro conocido');
    const earnedRows = Array.from(el.querySelectorAll('.trophy-row.earned'));
    expect(earnedRows).toHaveLength(1);
    expect(earnedRows[0].textContent).toContain('Trofeo primer_hilo');
    expect(earnedRows[0].textContent).toContain('Conseguido');
    // 20 puntos: «Nuevo miembro» y «Miembro activo» alcanzados, «Miembro activo» es el actual
    const reached = Array.from(el.querySelectorAll('.rank-chip.reached')).map((chip) => chip.textContent!.trim());
    expect(reached.map((text) => text.split(' ·')[0])).toEqual(['Nuevo miembro', 'Miembro activo']);
    expect(el.querySelector('.rank-chip.current')!.textContent).toContain('Miembro activo');
    expect(el.querySelector('.rank-chip[aria-current="true"]')!.textContent).toContain('Miembro activo');
  });

  it('explica la métrica en lenguaje llano', () => {
    const component = setup();
    expect(component.metricLabel('POSTS')).toBe('mensajes publicados');
    expect(component.metricLabel('LIKES_RECEIVED')).toBe('me gusta recibidos');
  });

  it('el fallo entra en su estado y Reintentar recarga el catálogo; sin escalera no hay tira', () => {
    response = { fail: true };
    ladder = { fail: true };
    const component = setup();
    fixture.detectChanges();

    expect(component.failed()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar los trofeos');
    expect(fixture.nativeElement.textContent).not.toContain('Escalera de títulos');

    response = [buildTrophy('recuperado')];
    ladder = LADDER;
    fixture.nativeElement.querySelector<HTMLButtonElement>('.empty-state button')!.click();
    fixture.detectChanges();

    expect(loads).toBe(2);
    expect(component.failed()).toBe(false);
    expect(component.trophies()[0].code).toBe('recuperado');
    expect(fixture.nativeElement.textContent).toContain('Escalera de títulos');
  });
});
