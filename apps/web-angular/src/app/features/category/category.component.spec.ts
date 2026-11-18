import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { CategoryComponent } from './category.component';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import {
  CategoryGroup,
  MemberCard,
  Page,
  ThreadListItem,
  ThreadPrefix,
} from '../../core/models/api.models';

const buildCard = (over: Partial<MemberCard> = {}): MemberCard => ({
  username: 'nube_tinta',
  role: 'MEMBER',
  title: 'Veterana',
  trophyPoints: 40,
  postCount: 21,
  likesReceived: 12,
  staff: false,
  online: false,
  createdAt: '2024-02-01T10:00:00Z',
  banned: false,
  ...over,
});

const buildThread = (id: number, over: Partial<ThreadListItem> = {}): ThreadListItem => ({
  id,
  publicKey: '11111111-2222-3333-4444-00000000000' + id,
  title: 'Hilo de prueba ' + id,
  sticky: false,
  locked: false,
  replyCount: 4,
  viewCount: 60,
  createdAt: '2026-09-10T21:00:00Z',
  lastPostAt: '2026-09-14T22:00:00Z',
  solved: false,
  author: buildCard(),
  categorySlug: 'desahogo',
  categoryName: 'Desahogo',
  prefix: null,
  tags: [],
  ...over,
});

const buildBoard = (): CategoryGroup => ({
  slug: 'desahogo',
  name: 'Desahogo',
  description: 'Cuéntanos qué te pasa.',
  forums: [{
    slug: 'desahogo',
    name: 'Desahogo',
    description: 'Cuéntanos qué te pasa.',
    threadsCount: 8,
    messagesCount: 120,
    latestPost: null,
    unread: false,
  }],
});

const buildThreads = (): Page<ThreadListItem> => ({
  items: [
    buildThread(1, {
      sticky: true, lastPostAuthorUsername: 'piano_y_lluvia', lastPostKey: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      excerpt: 'Hola a todos: esta es mi primera semana sin cafe por las tardes…',
    }),
    buildThread(2, { lastPostAuthorUsername: null, lastPostKey: null, excerpt: null }),
  ],
  page: 0,
  size: 15,
  totalElements: 2,
  totalPages: 1,
});

type ThreadsOfCall = { slug: string; page: number; size: number; sort: string; prefix?: string };

describe('CategoryComponent — tablón de categoría', () => {
  let fixture: ComponentFixture<CategoryComponent>;
  let authed: boolean;
  let threadsOfCalls: ThreadsOfCall[];
  let visitCalls: string[];
  let threadsFail: boolean;
  let boardMissing: boolean;
  let categoryCalls: number;
  let threadsResponse: (page: number) => Page<ThreadListItem>;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [CategoryComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ slug: 'desahogo' })) },
        },
        { provide: AuthStore, useValue: { isAuthenticated: () => authed, user: () => authed ? { id: 1, username: 'nube_tinta' } : null,
          isStaff: () => false, canModerateContent: () => false } },
        {
          provide: ForumApi,
          useValue: {
            prefixes: () => of([{ key: 'diario', title: 'Diario', cssClass: 'prefix-diario' } as ThreadPrefix]),
            category: () => {
              categoryCalls += 1;
              return boardMissing
                ? throwError(() => ({ status: 404, error: { detail: 'Foro no encontrado: desahogo' } }))
                : of(buildBoard());
            },
            threadsOf: (slug: string, page: number, size: number, sort: string, prefix?: string) => {
              threadsOfCalls.push({ slug, page, size, sort, prefix });
              if (threadsFail) {
                return throwError(() => new Error('500'));
              }
              if (boardMissing) {
                return throwError(() => ({ status: 404, error: { detail: 'Foro no encontrado: desahogo' } }));
              }
              return of(threadsResponse(page));
            },
            visitForum: (slug: string) => visitCalls.push(slug),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(CategoryComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    authed = false;
    threadsOfCalls = [];
    visitCalls = [];
    threadsFail = false;
    boardMissing = false;
    categoryCalls = 0;
    threadsResponse = () => buildThreads();
    window.scrollTo = jest.fn();
  });

  it('carga el tablón con orden por actividad y prepara el título de la pestaña', () => {
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(threadsOfCalls).toEqual([{ slug: 'desahogo', page: 0, size: 15, sort: 'last', prefix: undefined }]);
    expect(TestBed.inject(Title).getTitle()).toBe('Desahogo — Serenity');
    expect(component.board()!.threadsCount).toBe(8);
    expect(el.textContent).toContain('Hilo de prueba 1');
  });

  it('ofrece Nuevo hilo también al visitante, con destino protegido por el guardia de sesión', () => {
    setup();
    const link = fixture.nativeElement.querySelector<HTMLAnchorElement>('a[href="/c/desahogo/nuevo"]');
    expect(link?.textContent).toContain('Nuevo hilo');
    expect(link?.querySelector('app-icon')).not.toBeNull();
  });

  it('enlaza los hilos con su clave pública, no con el id numérico', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;
    const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('a[href^="/t/"]'));
    expect(links.length).toBeGreaterThan(1);
    for (const link of links) {
      expect(link.getAttribute('href')).toMatch(/^\/t\/[0-9a-f-]{36}(#post-[0-9a-f-]{36})?$/);
    }
  });

  it('la columna «último mensaje» nombra a quien lo escribió y abre el hilo en ese mensaje', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;
    const columns = Array.from(el.querySelectorAll<HTMLElement>('.thread-last'));
    expect(columns).toHaveLength(2);

    // first row: the last word came from another member, not from the opener
    const withAuthor = columns[0];
    expect(withAuthor.querySelector('.username-link')!.textContent!.trim()).toBe('piano_y_lluvia');
    expect(withAuthor.querySelector('.username-link')!.getAttribute('href')).toBe('/miembros/piano_y_lluvia');
    expect(withAuthor.querySelector('.last-when')!.getAttribute('href'))
      .toBe('/t/11111111-2222-3333-4444-000000000001#post-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');

    // second row: nothing visible yet (an opening still held), the plain label stays
    expect(columns[1].querySelector('a')).toBeNull();
    expect(columns[1].textContent).toContain('último mensaje');
  });

  it('cada hilo enseña las primeras palabras de su mensaje inicial cuando la API las da', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;
    const excerpts = Array.from(el.querySelectorAll<HTMLElement>('.thread-row .thread-excerpt'));
    // Only the first thread has a previewable opening; the held one shows no preview at all.
    expect(excerpts).toHaveLength(1);
    expect(excerpts[0].textContent!.trim()).toBe('Hola a todos: esta es mi primera semana sin cafe por las tardes…');
  });

  it('marca el tablón como leído solo con sesión iniciada', () => {
    setup();
    expect(visitCalls).toEqual([]);

    TestBed.resetTestingModule();
    authed = true;
    setup();
    expect(visitCalls).toEqual(['desahogo']);
  });

  it('cambiar el orden o el prefijo vuelve a la página 0', () => {
    const component = setup();
    component.setSort('replies');
    expect(threadsOfCalls.at(-1)).toEqual({ slug: 'desahogo', page: 0, size: 15, sort: 'replies', prefix: undefined });

    component.setPrefixFilter('diario');
    expect(threadsOfCalls.at(-1)).toEqual({ slug: 'desahogo', page: 0, size: 15, sort: 'replies', prefix: 'diario' });

    component.setPrefixFilter('');
    expect(threadsOfCalls.at(-1)!.prefix).toBeUndefined(); // filtro vacío = todos
  });

  it('un fallo cae en estado de error y Reintentar repite la última consulta', () => {
    threadsFail = true;
    setup();
    expect(fixture.componentInstance.failed()).toBe(true);

    threadsFail = false;
    fixture.componentInstance.retry();
    expect(threadsOfCalls.length).toBe(2);
    expect(threadsOfCalls.at(-1)!.slug).toBe('desahogo');
    expect(fixture.componentInstance.failed()).toBe(false);
    expect(fixture.componentInstance.threads().items.length).toBe(2);
  });

  it('un slug que no existe muestra «foro no existe» con vuelta a la portada, no un tablón vacío', () => {
    boardMissing = true;
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(component.notFound()).toBe(true);
    expect(component.failed()).toBe(false);
    expect(el.textContent).toContain('Este foro no existe');
    expect(el.querySelector('a[href="/"]')).not.toBeNull();
    expect(el.querySelector('.thread-row')).toBeNull();
    expect(el.textContent).not.toContain('Aún no hay hilos aquí');
    expect(TestBed.inject(Title).getTitle()).toBe('Foro no encontrado — Serenity');
  });

  it('una página más allá de la última vuelve a la última real en vez de anunciar un foro vacío', () => {
    threadsResponse = (page) => (page >= 3
      ? { items: [], page, size: 15, totalElements: 31, totalPages: 3 }
      : { ...buildThreads(), page, totalElements: 31, totalPages: 3 });
    const component = setup();
    component.goToPage(7);

    expect(threadsOfCalls.map((call) => call.page)).toEqual([0, 7, 2]);
    expect(component.currentPage()).toBe(2);
    expect(component.threads().items).toHaveLength(2);
    expect(component.loading()).toBe(false);
  });

  it('la ficha del foro se pide una vez: paginar y ordenar solo vuelven a pedir los hilos', () => {
    const component = setup();
    component.goToPage(1);
    component.setSort('views');
    component.setPrefixFilter('diario');

    expect(categoryCalls).toBe(1);
    expect(threadsOfCalls).toHaveLength(4);
    expect(component.board()!.name).toBe('Desahogo');
  });
});
