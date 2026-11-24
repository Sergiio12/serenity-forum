import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { SearchComponent } from './search.component';
import { ForumApi } from '../../core/forum-api.service';
import { CategoryGroup, MemberCard, Page, SearchFilters, SearchResults, Tag, ThreadListItem } from '../../core/models/api.models';
import { ParamMap } from '@angular/router';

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

const buildThread = (): ThreadListItem => ({
  id: 55,
  title: 'No consigo dormir: cuento mi rutina',
  sticky: false,
  locked: false,
  replyCount: 6,
  viewCount: 88,
  createdAt: '2026-09-10T21:00:00Z',
  lastPostAt: '2026-09-14T22:00:00Z',
  solved: false,
  author: buildCard(),
  categorySlug: 'desahogo',
  categoryName: 'Desahogo',
  prefix: null,
  tags: [],
});

const buildResults = (over: Partial<SearchResults> = {}): SearchResults => ({
  query: 'sueño',
  threads: { items: [buildThread()], page: 0, size: 5, totalElements: 1, totalPages: 1 } as Page<ThreadListItem>,
  posts: {
    items: [{
      post: {
        id: 301,
        content: '…yo duermo con la tele encendida…',
        createdAt: '2026-09-14T10:00:00Z',
        author: buildCard(),
        authorSignature: null,
        reactionScore: 0,
        myReaction: null,
        reactions: [],
        pinned: false,
        editCount: 0,
        editReason: null,
        ignoredByViewer: false,
      },
      threadId: 55,
      threadTitle: 'No consigo dormir: cuento mi rutina',
      categorySlug: 'desahogo',
      categoryName: 'Desahogo',
    }],
    page: 0,
    size: 5,
    totalElements: 1,
    totalPages: 1,
  },
  members: { items: [buildCard()], page: 0, size: 5, totalElements: 1, totalPages: 1 } as Page<MemberCard>,
  ...over,
});

const emptyResults = (): SearchResults => ({
  query: 'nada',
  threads: { items: [], page: 0, size: 5, totalElements: 0, totalPages: 0 },
  posts: { items: [], page: 0, size: 5, totalElements: 0, totalPages: 0 },
  members: { items: [], page: 0, size: 5, totalElements: 0, totalPages: 0 },
});

describe('SearchComponent — búsqueda global', () => {
  let fixture: ComponentFixture<SearchComponent>;
  let params$: BehaviorSubject<ParamMap>;
  let searchResponse: SearchResults | { fail: true };
  let searchCalls: string[];
  let filterCalls: SearchFilters[];
  let authorCalls: string[];
  let scopedCalls: string[][];
  let cloudCalls: number;

  const setup = () => {
    params$ = new BehaviorSubject<ParamMap>(convertToParamMap({}));
    TestBed.configureTestingModule({
      imports: [SearchComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: params$.asObservable() } },
        {
          provide: ForumApi,
          useValue: {
            tagCloud: () => {
              cloudCalls += 1;
              return of([{ slug: 'ansiedad', title: 'ansiedad' } as Tag]);
            },
            categories: () => of([{
              slug: 'bienestar',
              name: 'Bienestar',
              description: null,
              forums: [{ slug: 'desahogo', name: 'Desahogo' }, { slug: 'habitos', name: 'Hábitos' }],
            } as CategoryGroup]),
            search: (query: string, filters: SearchFilters = {}) => {
              searchCalls.push(query);
              filterCalls.push(filters);
              return 'fail' in searchResponse
                ? throwError(() => new Error('500'))
                : of(searchResponse);
            },
            searchByAuthor: (username: string) => {
              authorCalls.push(username);
              return 'fail' in searchResponse
                ? throwError(() => new Error('500'))
                : of(searchResponse);
            },
            searchInAuthor: (query: string, username: string) => {
              scopedCalls.push([query, username]);
              return 'fail' in searchResponse
                ? throwError(() => new Error('500'))
                : of(searchResponse);
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    searchResponse = buildResults();
    searchCalls = [];
    filterCalls = [];
    authorCalls = [];
    scopedCalls = [];
    cloudCalls = 0;
  });

  it('la búsqueda usa el envío nativo y no busca al soltar Enter tras componer', () => {
    const component = setup();
    component.query.set('calma'); fixture.detectChanges();
    const field = fixture.nativeElement.querySelector('.search-box input') as HTMLInputElement;
    const form = field.closest('form')!;
    expect(form.querySelector('button[type="submit"]')).not.toBeNull();
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    expect(searchCalls).toEqual([]);
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(searchCalls).toEqual(['calma']);
  });

  it('el mensaje sensible o de un ignorado se cubre en los resultados y el enlace abre el mensaje', () => {
    const base = buildResults();
    const sensitive = { ...base.posts.items[0], post: { ...base.posts.items[0].post, sensitiveContent: true, publicKey: 'k-301' } };
    const ignored = {
      ...base.posts.items[0],
      threadId: 56,
      post: { ...base.posts.items[0].post, id: 302, ignoredByViewer: true, content: 'ruido ignorado' },
    };
    searchResponse = { ...base, posts: { ...base.posts, items: [sensitive, ignored], totalElements: 2 } };
    setup();
    params$.next(convertToParamMap({ q: 'sueño' }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).not.toContain('tele encendida');
    expect(el.textContent).not.toContain('ruido ignorado');
    expect(el.querySelector('.excerpt.cover.sensitive')).not.toBeNull();
    expect(el.querySelector('.result-row.collapsed .excerpt.cover')!.textContent).toContain('Estás ignorando a');
    const rows = Array.from(el.querySelectorAll<HTMLElement>('.result-row'));
    const link = rows.find((row) => row.querySelector('.excerpt.cover.sensitive'))!.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/t/55#post-k-301');

    el.querySelector<HTMLButtonElement>('.excerpt.cover.sensitive button')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('tele encendida');
  });

  it('busca con ?q= y pinta las tres columnas del informe xenforo', () => {
    setup();
    params$.next(convertToParamMap({ q: 'sueño' }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(searchCalls).toEqual(['sueño']);
    expect(cloudCalls).toBe(1);
    expect(el.querySelector('.card-header h2')!.textContent).toContain('Hilos (1)');
    expect(el.textContent).toContain('Mensajes (1)');
    expect(el.textContent).toContain('Miembros (1)');
    expect(el.querySelector('.result-row a')!.textContent).toContain('No consigo dormir');
  });

  it('resalta las palabras buscadas en títulos y extractos, y el extracto lleva autor y fecha', () => {
    setup();
    params$.next(convertToParamMap({ q: 'dormir tele' }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const marks = Array.from(el.querySelectorAll('.result-row mark')).map((m) => m.textContent);
    expect(marks).toContain('dormir');
    expect(marks).toContain('tele');
    expect(el.querySelector('.result-row .result-meta')!.textContent).toContain(buildCard().username);
    // Nada del contenido se cuela como HTML: el marcado sale escapado.
    expect(el.querySelector('.result-row .excerpt b')).toBeNull();
  });

  it('con ?author= busca por autor, cambia el titular y oculta Miembros', () => {
    setup();
    params$.next(convertToParamMap({ author: 'nube_tinta' }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(authorCalls).toEqual(['nube_tinta']);
    expect(searchCalls).toEqual([]);
    expect(el.querySelector('h1')!.textContent).toContain('Contenido de nube_tinta');
    expect(el.textContent).not.toContain('Miembros (');
  });

  it('con ?q= y ?author= juntos busca la clave SOLO dentro del miembro', () => {
    setup();
    params$.next(convertToParamMap({ q: 'sueño', author: 'nube_tinta' }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(scopedCalls).toEqual([['sueño', 'nube_tinta']]);
    expect(searchCalls).toEqual([]);
    expect(authorCalls).toEqual([]);
    expect(el.querySelector('h1')!.textContent).toContain('Contenido de nube_tinta');
    expect(el.querySelector('.page-head .subtitle')!.textContent).toContain('que mencionan «sueño»');

    // la vía de escape: volver al contenido completo del miembro
    const taste = Array.from(el.querySelectorAll<HTMLAnchorElement>('.page-head .subtitle a'))
      .find((a) => a.textContent!.includes('Ver todo su contenido'));
    expect(taste).toBeTruthy();
    expect(taste!.getAttribute('href')).toContain('author=nube_tinta');
    expect(taste!.getAttribute('href')).not.toContain('q=');
  });

  it('escribir una clave dentro del contenido de un miembro lanza la búsqueda acotada', () => {
    setup();
    params$.next(convertToParamMap({ author: 'nube_tinta' }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(authorCalls).toEqual(['nube_tinta']);

    fixture.componentInstance.query.set('fresa');
    Array.from(el.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent!.includes('Buscar'))!.click();
    fixture.detectChanges();

    expect(scopedCalls).toEqual([['fresa', 'nube_tinta']]);
    expect(el.querySelector('.page-head .subtitle')!.textContent).toContain('que mencionan «fresa»');
  });

  it('los filtros de la URL viajan a la API y el subtítulo los describe', () => {
    setup();
    params$.next(convertToParamMap({ q: 'sueño', category: 'habitos', since: 'week', order: 'replies' }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(filterCalls).toEqual([{ category: 'habitos', since: 'week', order: 'replies' }]);
    expect(el.querySelector('.page-head .subtitle')!.textContent).toContain('de «Hábitos», última semana');
    // Con un foro elegido la sección de miembros no tiene sentido y no se pinta.
    expect(el.textContent).toContain('Hilos (1)');
    expect(el.textContent).toContain('Mensajes (1)');
    expect(el.textContent).not.toContain('Miembros (');
    const forum = el.querySelector<HTMLSelectElement>('select[aria-label="Filtrar por foro"]')!;
    expect(forum.value).toBe('habitos');
    expect(el.querySelector('.reset-filters')).not.toBeNull();
  });

  it('un valor desconocido en la URL se ignora en vez de enviarse', () => {
    setup();
    params$.next(convertToParamMap({ q: 'sueño', since: 'decade', order: 'random', in: 'everything' }));
    fixture.detectChanges();

    expect(filterCalls).toEqual([{}]);
    expect(fixture.componentInstance.filtering()).toBe(false);
  });

  it('cambiar un filtro repite la búsqueda, lo refleja en la URL y «Quitar filtros» vuelve a la búsqueda simple', () => {
    const component = setup();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    params$.next(convertToParamMap({ q: 'sueño' }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Miembros (1)');

    Array.from(el.querySelectorAll<HTMLButtonElement>('.segmented button'))
      .find((b) => b.textContent!.includes('Solo títulos'))!.click();
    fixture.detectChanges();

    expect(filterCalls).toEqual([{}, { in: 'titles' }]);
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({
      queryParams: { q: 'sueño', category: null, since: null, in: 'titles', order: null },
      replaceUrl: true,
    }));
    // Solo títulos: ni mensajes ni miembros en pantalla.
    expect(el.textContent).toContain('Hilos (1)');
    expect(el.textContent).not.toContain('Mensajes (');
    expect(el.textContent).not.toContain('Miembros (');

    // La URL devuelve la misma búsqueda: no se repite la llamada.
    params$.next(convertToParamMap({ q: 'sueño', in: 'titles' }));
    fixture.detectChanges();
    expect(searchCalls).toHaveLength(2);

    component.clearFilters();
    fixture.detectChanges();
    expect(filterCalls[2]).toEqual({});
    expect(el.textContent).toContain('Miembros (1)');
    expect(el.querySelector('.reset-filters')).toBeNull();
  });

  it('términos de una letra no disparan ninguna llamada', () => {
    setup();
    params$.next(convertToParamMap({ q: 'a' }));
    fixture.detectChanges();

    expect(searchCalls).toEqual([]);
    expect(fixture.componentInstance.searched()).toBe(false);
  });

  it('un fallo cae en el estado de error y Reintentar repite la misma búsqueda', () => {
    searchResponse = { fail: true };
    setup();
    params$.next(convertToParamMap({ q: 'sueño' }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.empty-state')!.textContent).toContain('No pudimos completar la búsqueda');

    searchResponse = buildResults();
    Array.from(el.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent!.includes('Reintentar'))!.click();
    fixture.detectChanges();

    expect(searchCalls).toEqual(['sueño', 'sueño']);
    expect(el.querySelector('.empty-state')).toBeNull();
    expect(el.textContent).toContain('Hilos (1)');
  });

  it('sin resultados propone etiquetas populares del cloud', () => {
    searchResponse = emptyResults();
    setup();
    params$.next(convertToParamMap({ q: 'nada' }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.empty-state')!.textContent).toContain('Sin resultados');
    expect(el.querySelector('.tag-suggestions')!.textContent).toContain('ansiedad');
  });

  it('el envío manual recorta espacios y respeta el mínimo de dos letras', () => {
    const component = setup();
    params$.next(convertToParamMap({}));
    fixture.detectChanges();

    component.query.set('  idea  ');
    component.submit();
    expect(searchCalls).toEqual(['idea']);

    component.query.set(' h ');
    component.submit();
    expect(searchCalls).toEqual(['idea']); // sin nueva llamada: una sola letra
  });
});
