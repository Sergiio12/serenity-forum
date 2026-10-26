import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { LeaderboardComponent } from './leaderboard.component';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { CategoryGroup, MemberCard, MonthlyHighlight } from '../../core/models/api.models';

const buildCard = (position: number, over: Partial<MemberCard> = {}): MemberCard => ({
  username: 'miembro' + position,
  role: 'MEMBER',
  title: 'Veterano',
  trophyPoints: 100 - position * 10,
  postCount: 50 - position,
  likesReceived: 10,
  staff: false,
  online: false,
  createdAt: '2024-02-01T10:00:00Z',
  banned: false,
  ...over,
});

describe('LeaderboardComponent — clasificación por puntos', () => {
  let fixture: ComponentFixture<LeaderboardComponent>;
  let listFails: boolean;
  let rankCalls: string[];
  let membersCalls: Array<{ page: number; size: number; sort: string }>;
  let highlightCalls: number[];
  let highlightScopes: Array<string | undefined>;
  let highlightResult: MonthlyHighlight[];
  let categoryResult: CategoryGroup[];
  let me: MemberCard | null;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [LeaderboardComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { user: () => me, isAuthenticated: () => me !== null } },
        {
          provide: ForumApi,
          useValue: {
            categories: () => of(categoryResult),
            members: (page: number, size: number, sort: string) => {
              membersCalls.push({ page, size, sort });
              return listFails
                ? throwError(() => new Error('500'))
                : of({ items: [1, 2, 3, 4, 5].map(buildCard), page, size, totalElements: 5, totalPages: 1 });
            },
            memberRank: (username: string) => {
              rankCalls.push(username);
              return of({ position: 7, totalMembers: 42, points: 31, title: 'Habitual', nextTitle: 'Veterano', pointsToNext: 9 });
            },
            memberHighlights: (limit: number, category?: string) => {
              highlightCalls.push(limit);
              highlightScopes.push(category);
              return of(highlightResult);
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(LeaderboardComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    listFails = false;
    rankCalls = [];
    membersCalls = [];
    highlightCalls = [];
    highlightScopes = [];
    highlightResult = [];
    categoryResult = [];
    me = null;
  });

  it('pide el top por puntos y pante tres al podio y al resto a la tabla', () => {
    const component = setup();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(membersCalls).toEqual([{ page: 0, size: 25, sort: 'points' }]);
    expect(highlightCalls).toEqual([3]);
    expect(highlightScopes).toEqual([undefined]);
    expect(component.podium().map((member) => member.username)).toEqual(['miembro1', 'miembro2', 'miembro3']);
    expect(component.rest().map((member) => member.username)).toEqual(['miembro4', 'miembro5']);
    expect(el.querySelectorAll('.podium-card')).toHaveLength(3);
    expect(el.querySelectorAll('.podium-card')[0].classList.contains('gold')).toBe(true);
  });

  it('muestra el reconocimiento del mes sin mezclarlo con el ranking vitalicio', () => {
    highlightResult = [{
      period: '2026-10',
      member: buildCard(0, { username: 'ayuda_serena' }),
      posts: 8,
      reactions: 5,
      score: 29,
    }];
    const component = setup();
    fixture.detectChanges();

    expect(component.periodLabel('2026-10')).toContain('2026');
    expect(component.highlights()[0].member.username).toBe('ayuda_serena');
    expect(fixture.nativeElement.querySelectorAll('.highlight-card')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('8');
  });

  it('permite cambiar el ámbito de los destacados a un foro hijo', () => {
    categoryResult = [{
      slug: 'comunidad',
      name: 'Comunidad',
      description: null,
      forums: [{
        slug: 'desahogo',
        name: 'Desahogo',
        description: null,
        threadsCount: 0,
        messagesCount: 0,
        latestPost: null,
      }],
    }];
    const component = setup();

    component.selectHighlightForum('desahogo');

    expect(highlightScopes).toEqual([undefined, 'desahogo']);
    expect(component.highlightForumLabel()).toBe('Desahogo');
  });

  it('con sesión pide tu posición y la enseña; sin sesión no llama ni pinta', () => {
    me = buildCard(0, { username: 'sergio' });
    const component = setup();
    fixture.detectChanges();

    expect(rankCalls).toEqual(['sergio']);
    expect(component.myPositionLabel()).toBe('#7');
    expect(fixture.nativeElement.textContent).toContain('#7');

    TestBed.resetTestingModule();
    me = null;
    rankCalls = [];
    setup();
    expect(rankCalls).toEqual([]); // visitante: nunca pide la posición propia
  });

  it('resalta la fila propia del lector en la tabla', () => {
    me = buildCard(0, { username: 'miembro4' });
    setup();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const mine = el.querySelectorAll('.rank-row.mine');
    expect(mine).toHaveLength(1);
    expect(mine[0].textContent).toContain('miembro4');
    expect(mine[0].getAttribute('aria-current')).toBe('true');
    expect(el.querySelectorAll('.podium-card.mine')).toHaveLength(0);
  });

  it('las filas y el podio llevan el tinte de su rango y «mi puesto» enlaza al directorio de mis pares', () => {
    me = buildCard(0, { username: 'miembro4' });
    setup();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    // «Veterano» no es un peldaño de la escalera: cae al tinte del primero y se muestra tal cual.
    expect(el.querySelector('.podium-card')!.classList).toContain('tint-rank--new');
    expect(el.querySelector('.rank-row app-rank-badge')).not.toBeNull();
    expect(el.querySelector('.my-rank')!.textContent).toContain('Habitual');
    expect(el.querySelector<HTMLAnchorElement>('.my-peers')!.getAttribute('href')).toBe('/miembros?rango=new');

    TestBed.resetTestingModule();
    me = buildCard(0, { username: 'EquipoSerenidad', role: 'STAFF', staff: true });
    setup();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('.my-peers')!.getAttribute('href'))
      .toBe('/miembros?rango=team');
  });

  it('el fallo de la lista entra en su estado y Reintentar recarga', () => {
    listFails = true;
    const component = setup();
    fixture.detectChanges();

    expect(component.failed()).toBe(true);
    listFails = false;
    component.load();
    expect(component.failed()).toBe(false);
    expect(component.podium()).toHaveLength(3);
  });
});
