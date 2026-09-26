import { ComponentFixture, TestBed, fakeAsync, tick, discardPeriodicTasks } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { OnlineComponent, REFRESH_EVERY_MS } from './online.component';
import { PresenceService } from '../../core/presence.service';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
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
  mutedUntil: null,
  lastSeenAt: new Date(Date.now() - 5 * 60_000).toISOString(),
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
  let me: { username: string } | null;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [OnlineComponent],
      providers: [
        provideRouter([]),
        // Las tarjetas-hover de miembro inyectan MemberCardService → ForumApi:
        // sin llamadas de red en esta vista, un stub vacío basta.
        { provide: ForumApi, useValue: {} },
        { provide: AuthStore, useValue: { user: () => me, isAuthenticated: () => me !== null } },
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
    me = null;
  });

  it('carga el resumen y separa equipo y comunidad', () => {
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(onlineCalls).toEqual([100]);
    expect(component.staffOnline().map((member) => member.username)).toEqual(['Eva']);
    expect(component.membersOnline().map((member) => member.username)).toEqual(['sergio', 'Alba']);
    expect(el.textContent).toContain('Equipo en línea');
    expect(el.textContent).toContain('Comunidad');
    expect(el.textContent).toContain('sergio');
    // Cada ficha dice cuándo se vio al miembro por última vez.
    expect(el.querySelectorAll('.tile-seen').length).toBe(3);
    expect(el.querySelector('.tile-seen')!.textContent).toContain('hace 5 min');
    expect(el.querySelector('.updated')!.textContent).toContain('Actualizado');
  });

  it('sin resumen cargado las columnas quedan vacías, no rotas', () => {
    const component = setup();
    // Aún sin dato del servidor: los computeds devuelven listas vacías.
    component.summary.set(null);
    expect(component.staffOnline()).toEqual([]);
    expect(component.membersOnline()).toEqual([]);
    expect(component.notListed()).toBe(0);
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

    expect(onlineCalls).toEqual([100, 100]);
    expect(component.failed()).toBe(false);
    expect(component.membersOnline()).toHaveLength(2);
  });

  it('marca al lector con «tú» y no avisa cuando aparece en la lista', () => {
    me = { username: 'sergio' };
    setup();
    const el: HTMLElement = fixture.nativeElement;

    const mine = el.querySelector('.online-tile.me')!;
    expect(mine.textContent).toContain('sergio');
    expect(mine.querySelector('.you')!.textContent).toBe('tú');
    expect(el.querySelectorAll('.online-tile.me').length).toBe(1);
    expect(el.querySelector('.notice-inline')).toBeNull();
  });

  it('explica al lector con sesión por qué no se ve en la lista', () => {
    me = { username: 'oculta' };
    setup();
    const el: HTMLElement = fixture.nativeElement;

    const notice = el.querySelector('.notice-inline')!;
    expect(notice).not.toBeNull();
    expect(notice.textContent).toContain('No apareces en la lista');
    const link = notice.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/ajustes?tab=privacidad');
    expect(el.querySelector('.online-tile.me')).toBeNull();
  });

  it('un visitante sin sesión no recibe el aviso', () => {
    setup();
    expect(fixture.nativeElement.querySelector('.notice-inline')).toBeNull();
  });

  it('dice cuántos miembros conectados no caben en la página', () => {
    response = { ...buildSummary(), total: 140 };
    const component = setup();

    expect(component.notListed()).toBe(137);
    expect(fixture.nativeElement.querySelector('.not-listed')!.textContent).toContain('137 miembros más');
  });

  it('se actualiza sola cada minuto y un fallo conserva la última lista', fakeAsync(() => {
    const component = setup();
    expect(onlineCalls).toEqual([100]);

    response = { ...buildSummary(), total: 4, members: [...buildSummary().members, { card: buildCard('Noa'), staff: false }] };
    tick(REFRESH_EVERY_MS);
    fixture.detectChanges();
    expect(onlineCalls).toEqual([100, 100]);
    expect(component.membersOnline().map((member) => member.username)).toEqual(['sergio', 'Alba', 'Noa']);
    expect(component.failed()).toBe(false);

    response = { fail: true };
    tick(REFRESH_EVERY_MS);
    fixture.detectChanges();
    expect(onlineCalls).toEqual([100, 100, 100]);
    // La lista de antes sigue en pantalla: sin estado de error ni parpadeo.
    expect(component.failed()).toBe(false);
    expect(component.membersOnline()).toHaveLength(3);
    expect(component.refreshing()).toBe(false);

    fixture.destroy();
    tick(REFRESH_EVERY_MS);
    expect(onlineCalls).toHaveLength(3);
    discardPeriodicTasks();
  }));

  it('el botón Actualizar pide la lista otra vez sin pasar por el esqueleto', () => {
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    (el.querySelector('.head-actions button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(onlineCalls).toEqual([100, 100]);
    expect(component.loading()).toBe(false);
    expect(el.querySelector('.skeleton-block')).toBeNull();
  });
});
