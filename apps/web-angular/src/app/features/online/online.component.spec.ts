import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { OnlineComponent } from './online.component';
import { PresenceService } from '../../core/presence.service';
import { ForumApi } from '../../core/forum-api.service';
import { MemberCard, PresenceSummary } from '../../core/models/api.models';

const buildCard = (username: string, staff = false): MemberCard => ({
  username,
  role: staff ? 'STAFF' : 'MEMBER',
  title: staff ? 'Equipo' : 'Miembro',
  trophyPoints: 20,
  postCount: 8,
  likesReceived: 3,
  staff,
  online: true,
  createdAt: '2025-05-01T10:00:00Z',
  banned: false,
});

const buildSummary = (): PresenceSummary => ({
  members: [
    { card: buildCard('Eva', true), staff: true },
    { card: buildCard('sergio'), staff: false },
    { card: buildCard('Alba'), staff: false },
  ],
  total: 3,
  staff: 1,
});

describe('OnlineComponent — quién está conectado', () => {
  let fixture: ComponentFixture<OnlineComponent>;
  let response: PresenceSummary | { fail: true };
  let onlineCalls: number[];

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [OnlineComponent],
      providers: [
        provideRouter([]),
        // Las tarjetas-hover de miembro inyectan MemberCardService → ForumApi:
        // sin llamadas de red en esta vista, un stub vacío basta.
        { provide: ForumApi, useValue: {} },
        {
          provide: PresenceService,
          useValue: {
            online: (limit: number) => {
              onlineCalls.push(limit);
              return 'fail' in response ? throwError(() => new Error('500')) : of(response);
            },
            staffOf: (summary: PresenceSummary) => summary.members.filter((entry) => entry.staff).map((entry) => entry.card),
            membersOf: (summary: PresenceSummary) => summary.members.filter((entry) => !entry.staff).map((entry) => entry.card),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(OnlineComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    response = buildSummary();
    onlineCalls = [];
  });

  it('carga el resumen y separa equipo y comunidad', () => {
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(onlineCalls).toEqual([120]);
    expect(component.staffOnline().map((member) => member.username)).toEqual(['Eva']);
    expect(component.membersOnline().map((member) => member.username)).toEqual(['sergio', 'Alba']);
    expect(el.textContent).toContain('Equipo en línea');
    expect(el.textContent).toContain('Comunidad');
    expect(el.textContent).toContain('sergio');
  });

  it('sin resumen cargado las columnas quedan vacías, no rotas', () => {
    const component = setup();
    // Aún sin dato del servidor: los computeds devuelven listas vacías.
    component.summary.set(null);
    expect(component.staffOnline()).toEqual([]);
    expect(component.membersOnline()).toEqual([]);
  });

  it('el fallo entra en su estado y Reintentar recarga', () => {
    response = { fail: true };
    const component = setup();
    fixture.detectChanges();

    expect(component.failed()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar quién está conectado');

    response = buildSummary();
    component.load();
    fixture.detectChanges();

    expect(onlineCalls).toEqual([120, 120]);
    expect(component.failed()).toBe(false);
    expect(component.membersOnline()).toHaveLength(2);
  });
});
