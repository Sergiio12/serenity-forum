import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { HomeComponent } from './home.component';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmOptions, ConfirmService } from '../../core/confirm.service';
import { MoodApi } from '../../core/mood-api.service';
import { TagService } from '../../core/tag.service';
import { throwError } from 'rxjs';
import {
  Category,
  CategoryGroup,
  MemberCard,
  MoodSummary,
  SiteStats,
  Tag,
  ThreadListItem,
} from '../../core/models/api.models';

const buildForum = (over: Partial<Category> = {}): Category => ({
  slug: 'desahogo',
  name: 'Desahogo',
  description: 'Cuéntanos qué te pasa.',
  threadsCount: 3,
  messagesCount: 12,
  unread: false,
  latestPost: {
    threadId: 44,
    threadKey: '44444444-4444-4444-4444-444444444444',
    threadTitle: 'No puedo dormir',
    postId: 910,
    postKey: '99999999-1111-0000-0000-000000000910',
    authorUsername: 'nube_tinta',
    at: '2026-09-14T20:00:00Z',
  },
  ...over,
});

const buildGroups = (forumOver: Partial<Category> = {}): CategoryGroup[] => [
  {
    slug: 'apoyo',
    name: 'Apoyo y convivencia',
    description: 'Foros de acompañamiento.',
    forums: [buildForum(forumOver)],
  },
];

const buildStats = (): SiteStats => ({
  members: 41,
  threads: 12,
  messages: 101,
  latestMemberUsername: 'nueva_alma',
});

const buildCard = (over: Partial<MemberCard> = {}): MemberCard => ({
  username: 'sergio',
  role: 'MEMBER',
  title: 'Miembro',
  trophyPoints: 10,
  postCount: 5,
  likesReceived: 2,
  staff: false,
  online: true,
  createdAt: '2026-01-01T10:00:00Z',
  banned: false,
  ...over,
});

const buildTrending = (): ThreadListItem[] => [
  {
    id: 88,
    title: 'Técnicas para la primera cita con la psicóloga',
    sticky: false,
    locked: false,
    replyCount: 9,
    viewCount: 120,
    createdAt: '2026-09-10T08:00:00Z',
    lastPostAt: '2026-09-14T21:00:00Z',
    solved: false,
    author: buildCard({ username: 'apuntes_y_cafe' }),
    categorySlug: 'ansiedad',
    categoryName: 'Ansiedad',
    prefix: null,
    tags: [],
  },
];

const buildMood = (): MoodSummary => ({
  today: { date: '2026-09-15', mood: 4, note: 'día tranquilo' },
  streak: 3,
  longest: 5,
  recent: [
    { date: '2026-09-14', mood: 3, note: null },
    { date: '2026-09-15', mood: 4, note: 'día tranquilo' },
  ],
});

describe('HomeComponent — portada del foro', () => {
  let fixture: ComponentFixture<HomeComponent>;
  let authed: boolean;
  let groupsResponse: CategoryGroup[];
  let onlineMembers: MemberCard[];
  let onlineTotal: number | null;
  let moodSummary: MoodSummary | null;
  let readMarkedSlugs: string[];
  let allReadCalls: number;
  let categoryLoads: number;
  let moodSaves: Array<{ mood: number; note: string }>;
  let moodLoads: number;
  let moodForgets: number;
  let moodClears: number;
  let confirmAnswer: boolean;
  let confirmPrompts: ConfirmOptions[];
  let categoriesFail: boolean;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { isAuthenticated: () => authed, isPaused: () => false } },
        {
          provide: ForumApi,
          useValue: {
            categories: () => {
              categoryLoads += 1;
              return categoriesFail ? throwError(() => new Error('500')) : of(groupsResponse);
            },
            stats: () => of(buildStats()),
            presenceOnline: () =>
              of({
                members: onlineMembers.map((card) => ({ card, staff: card.staff })),
                total: onlineTotal ?? onlineMembers.length,
                staff: onlineMembers.filter((card) => card.staff).length,
              }),
            trending: () => of(buildTrending()),
            birthdays: () => of([]),
            markForumRead: (slug: string) => {
              readMarkedSlugs.push(slug);
              return of(undefined);
            },
            markAllForumsRead: () => {
              allReadCalls += 1;
              return of({ boards: 1 });
            },
          },
        },
        {
          provide: MoodApi,
          useValue: {
            moodSummary: () => {
              moodLoads += 1;
              return of(moodSummary);
            },
            forgetMoodToday: () => {
              moodForgets += 1;
              return of({
                today: null,
                streak: 0,
                longest: 5,
                recent: [{ date: '2026-09-14', mood: 3, note: null }],
              } as MoodSummary);
            },
            clearMoodJournal: () => {
              moodClears += 1;
              return of(undefined);
            },
            saveMood: (mood: number, note: string) => {
              moodSaves.push({ mood, note });
              return of({
                today: { date: '2026-09-15', mood, note: note || null },
                streak: 3,
                longest: 5,
                recent: [],
              } as MoodSummary);
            },
          },
        },
        {
          provide: TagService,
          useValue: { cloud: () => of([{ slug: 'ansiedad', title: 'ansiedad' } as Tag]) },
        },
        {
          provide: ConfirmService,
          useValue: {
            confirm: (options: ConfirmOptions) => {
              confirmPrompts.push(options);
              return Promise.resolve(confirmAnswer);
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    authed = false;
    categoriesFail = false;
    groupsResponse = buildGroups();
    onlineMembers = [];
    onlineTotal = null;
    moodSummary = null;
    readMarkedSlugs = [];
    allReadCalls = 0;
    categoryLoads = 0;
    moodSaves = [];
    moodLoads = 0;
    moodForgets = 0;
    moodClears = 0;
    confirmAnswer = true;
    confirmPrompts = [];
  });

  it('dibuja los foros de cada categoría con contadores y último mensaje', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.loading')).toBeNull();
    expect(el.querySelector('.group-header h2')!.textContent).toContain('Apoyo y convivencia');
    expect(el.querySelector('.board-name')!.textContent).toContain('Desahogo');

    const stats = Array.from(el.querySelectorAll('.board-stats .stat strong')).map((n) =>
      n.textContent!.trim(),
    );
    expect(stats).toEqual(['3', '12']);

    expect(el.querySelector('.latest-title')!.textContent).toContain('No puedo dormir');
    expect(el.querySelector('.stats-latest')!.textContent).toContain('nueva_alma');
    expect(el.querySelectorAll('.trending-list li').length).toBe(1);
  });

  it('el último mensaje de un foro abre el hilo en ese mensaje, y sin mensaje visible abre el hilo', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector<HTMLAnchorElement>('.latest-title')!.getAttribute('href')).toBe(
      '/t/44444444-4444-4444-4444-444444444444#post-99999999-1111-0000-0000-000000000910',
    );
    expect(el.querySelector<HTMLAnchorElement>('.latest-title')!.title).toBe('No puedo dormir');
    expect(el.querySelector('.board-latest .username-link')!.textContent!.trim()).toBe(
      'nube_tinta',
    );

    groupsResponse = buildGroups({
      latestPost: {
        threadId: 45,
        threadKey: '45454545-4545-4545-4545-454545454545',
        threadTitle: 'Apertura retenida',
        postId: null,
        postKey: null,
        authorUsername: 'nueva_alma',
        at: '2026-09-14T21:00:00Z',
      },
    });
    TestBed.resetTestingModule();
    setup();
    const again: HTMLElement = fixture.nativeElement;
    expect(again.querySelector<HTMLAnchorElement>('.latest-title')!.getAttribute('href')).toBe(
      '/t/45454545-4545-4545-4545-454545454545',
    );
  });

  it('pliega y despliega una categoría, reflejando aria-expanded', () => {
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;
    const header = el.querySelector<HTMLElement>('.group-header')!;

    expect(header.getAttribute('aria-expanded')).toBe('true');
    header.click();
    fixture.detectChanges();

    expect(component.collapsed()['apoyo']).toBe(true);
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('.board-row')).toBeNull();

    header.click();
    fixture.detectChanges();
    expect(el.querySelector('.board-row')).not.toBeNull();
  });

  it('permite plegar y desplegar una categoría con la barra espaciadora', () => {
    const component = setup();
    const header = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.group-header')!;
    const pressSpace = () => header.dispatchEvent(new KeyboardEvent('keydown', {
      key: ' ', bubbles: true, cancelable: true,
    }));

    pressSpace();
    fixture.detectChanges();
    expect(component.collapsed()['apoyo']).toBe(true);
    expect(header.getAttribute('aria-expanded')).toBe('false');

    pressSpace();
    fixture.detectChanges();
    expect(component.collapsed()['apoyo']).toBe(false);
    expect(header.getAttribute('aria-expanded')).toBe('true');
  });

  it('da nombre a cada nivel de ánimo y refleja la selección sin depender del color', () => {
    authed = true;
    groupsResponse = buildGroups({ unread: true, newThreads: 1 });
    const component = setup();
    const el = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('.mood-btn'));

    expect(el.querySelector('.notice-actions.has-mark-read')).not.toBeNull();
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      '1: Muy bajo', '2: Bajo', '3: Normal', '4: Bien', '5: Genial',
    ]);
    buttons[3].click();
    fixture.detectChanges();
    expect(component.pickedMood()).toBe(4);
    expect(buttons[3].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[2].getAttribute('aria-pressed')).toBe('false');
  });

  it('marcar leído global es una sola llamada y recarga el estado', () => {
    authed = true;
    groupsResponse = [
      ...buildGroups({ unread: true, newThreads: 2 }),
      { slug: 'comunidad', name: 'Comunidad', description: null, forums: [] },
    ];
    setup();
    const el: HTMLElement = fixture.nativeElement;

    const markButton = Array.from(
      el.querySelectorAll<HTMLButtonElement>('.notice-actions button'),
    ).find((b) => b.textContent!.includes('Marcar leído'));
    expect(markButton).toBeTruthy();

    // El servidor deja de reportar novedades tras el marcado.
    groupsResponse = buildGroups({ unread: false });
    markButton!.click();
    fixture.detectChanges();

    expect(allReadCalls).toBe(1);
    expect(readMarkedSlugs).toEqual([]);
    expect(categoryLoads).toBe(2);
    expect(
      Array.from(el.querySelectorAll<HTMLButtonElement>('.notice-actions button')).some((b) =>
        b.textContent!.includes('Marcar leído'),
      ),
    ).toBe(false);
  });

  it('cada fila con novedades permite marcar solo ese foro, sin recargar el árbol', () => {
    authed = true;
    groupsResponse = buildGroups({ unread: true, newThreads: 2 });
    setup();
    const el: HTMLElement = fixture.nativeElement;

    const rowButton = el.querySelector<HTMLButtonElement>('.board-row .btn-mark-read')!;
    expect(rowButton).toBeTruthy();
    expect(rowButton.getAttribute('aria-label')).toBe('Marcar Desahogo como leído');

    rowButton.click();
    fixture.detectChanges();

    // gesto individual: una columna marcada, árbol intacto y sin recarga
    expect(readMarkedSlugs).toEqual(['desahogo']);
    expect(categoryLoads).toBe(1);
    expect(el.querySelector('.board-row')!.classList.contains('unread')).toBe(false);
    expect(el.querySelector('.board-row .btn-mark-read')).toBeNull();
    expect(el.querySelector('.board-row .new-count')).toBeNull();
  });

  it('la fila no ofrece el gesto individual a visitantes', () => {
    authed = false;
    groupsResponse = buildGroups({ unread: true, newThreads: 2 });
    setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.board-row .btn-mark-read')).toBeNull();
  });

  it('separa el equipo conectado del resto de miembros en línea', () => {
    onlineMembers = [
      buildCard({ username: 'Eva', staff: true, role: 'STAFF' }),
      buildCard({ username: 'admin', staff: true, role: 'ADMIN' }),
      buildCard({ username: 'sergio' }),
    ];
    setup();
    const el: HTMLElement = fixture.nativeElement;

    const team = Array.from(el.querySelectorAll('.team-row .team-name')).map((n) =>
      n.textContent!.trim(),
    );
    expect(team).toEqual(['Eva', 'admin']);
    expect(el.querySelector('.online-widget .count')!.textContent).toContain('1 miembro conectado');
  });

  it('el contador del widget cuenta lo que el servidor contó, no solo los avatares listados', () => {
    onlineMembers = [
      buildCard({ username: 'Eva', staff: true, role: 'STAFF' }),
      buildCard({ username: 'sergio' }),
    ];
    // 80 en línea según el servidor, dos listados: 79 de la comunidad.
    onlineTotal = 80;
    setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.online-widget .count')!.textContent).toContain(
      '79 miembros conectados',
    );
    expect(el.querySelectorAll('.online-avatar').length).toBe(1);
  });

  it('un fallo del índice lleva a su estado de error y Reintentar recupera', () => {
    categoriesFail = true;
    setup();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(fixture.componentInstance.failed()).toBe(true);
    expect(el.querySelector('.loading')).toBeNull();
    expect(el.querySelector('.empty-state')!.textContent).toContain(
      'No pudimos cargar el índice del foro',
    );
    expect(el.querySelector('.board-row')).toBeNull();

    categoriesFail = false;
    fixture.nativeElement.querySelector<HTMLButtonElement>('.empty-state button')!.click();
    fixture.detectChanges();

    expect(categoryLoads).toBe(2);
    expect(fixture.componentInstance.failed()).toBe(false);
    expect(el.querySelector('.board-row')).not.toBeNull();
  });

  it('no carga ni muestra el diario de ánimo a visitantes', () => {
    setup();
    expect(moodLoads).toBe(0);
    expect(fixture.nativeElement.querySelector('.mood-widget')).toBeNull();
  });

  it('rellena el check-in de hoy y permite actualizarlo', () => {
    authed = true;
    moodSummary = buildMood();
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(moodLoads).toBe(1);
    expect(component.pickedMood()).toBe(4);
    expect(component.moodNote()).toBe('día tranquilo');
    expect(el.querySelector('.mood-streak')!.textContent).toContain('3 días');
    expect(el.querySelector<HTMLButtonElement>('.mood-save')!.textContent).toContain('Actualizar');

    component.pickedMood.set(2);
    component.moodNote.set('  semana rara  ');
    component.saveMood();
    fixture.detectChanges();

    expect(moodSaves).toEqual([{ mood: 2, note: 'semana rara' }]);
    expect(component.pickedMood()).toBe(2);
  });

  it('el diario se puede desescribir: hoy sin confirmación, todo con ella (S-99)', async () => {
    authed = true;
    moodSummary = buildMood();
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    // Today's entry can be removed on the spot: the widget returns to «how are you today?».
    el.querySelector<HTMLButtonElement>('.mood-forget:not(.danger)')!.click();
    fixture.detectChanges();
    expect(moodForgets).toBe(1);
    expect(component.pickedMood()).toBeNull();
    expect(component.mood()!.today).toBeNull();
    expect(el.querySelector('.mood-forget:not(.danger)')).toBeNull();

    // The whole journal asks first; «no» leaves everything in place.
    confirmAnswer = false;
    await component.clearMoodJournal();
    expect(confirmPrompts.length).toBe(1);
    expect(confirmPrompts[0].danger).toBe(true);
    expect(moodClears).toBe(0);

    confirmAnswer = true;
    await component.clearMoodJournal();
    fixture.detectChanges();
    expect(moodClears).toBe(1);
    expect(component.mood()).toEqual({ today: null, streak: 0, longest: 0, recent: [] });
    expect(el.querySelector('.mood-manage')).toBeNull();
  });
});
