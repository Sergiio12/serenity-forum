import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { TagThreadsComponent } from './tag-threads.component';
import { TagsCloudComponent } from './tags-cloud.component';
import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { TagService } from '../../core/tag.service';
import { MemberCard, Page, Tag, ThreadListItem } from '../../core/models/api.models';

const buildCard = (): MemberCard => ({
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
});

const buildThread = (id: number): ThreadListItem => ({
  id,
  title: 'Hilo etiquetado ' + id,
  sticky: false,
  locked: false,
  replyCount: 1,
  viewCount: 10,
  createdAt: '2026-09-10T21:00:00Z',
  lastPostAt: '2026-09-14T22:00:00Z',
  solved: false,
  author: buildCard(),
  categorySlug: 'ansiedad',
  categoryName: 'Ansiedad',
  prefix: null,
  tags: [],
});

describe('TagThreadsComponent — hilos de una etiqueta', () => {
  let fixture: ComponentFixture<TagThreadsComponent>;
  let tagFails: boolean;
  let authenticated = true;
  let watchFails = false;
  let tagError: unknown;
  let threadsFails: boolean;
  let threadsError: unknown;
  let threadsPage: (page: number) => Page<ThreadListItem>;
  let tagCalls: string[];
  let threadCalls: Array<{ slug: string; page: number }>;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [TagThreadsComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ slug: 'ansiedad' })) } },
        { provide: AuthStore, useValue: { isAuthenticated: () => authenticated } },
        {
          provide: ForumApi,
          useValue: {
            tagWatchState: () => of({ watching: false, watchers: 2 }),
            watchTag: () => (watchFails
              ? throwError(() => new Error('500')) : of({ watching: true, watchers: 3 })),
            unwatchTag: () => of({ watching: false, watchers: 2 }),
            tagBySlug: (slug: string) => {
              tagCalls.push(slug);
              return tagFails ? throwError(() => tagError) : of({ slug, title: 'ansiedad', useCount: 33 } as Tag);
            },
            threadsByTag: (slug: string, page: number) => {
              threadCalls.push({ slug, page });
              return threadsFails ? throwError(() => threadsError) : of(threadsPage(page));
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(TagThreadsComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    tagFails = false;
    tagError = new Error('500');
    threadsFails = false;
    threadsError = new Error('500');
    threadsPage = (page) => ({ items: [buildThread(1)], page, size: 15, totalElements: 1, totalPages: 1 } as Page<ThreadListItem>);
    tagCalls = [];
    threadCalls = [];
    window.scrollTo = jest.fn();
  });

  it('resuelve la etiqueta y sus hilos desde el slug de la ruta', () => {
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(tagCalls).toEqual(['ansiedad']);
    expect(threadCalls).toEqual([{ slug: 'ansiedad', page: 0 }]);
    expect(component.tag()?.title).toBe('ansiedad');
    expect(el.textContent).toContain('Hilo etiquetado 1');
    expect(el.querySelector('.subtitle')!.textContent).toContain('1 hilo lleva esta etiqueta.');
  });

  it('que la nube falle no impide ver los hilos de la etiqueta', () => {
    tagFails = true;
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(component.tag()).toBeNull();
    expect(component.page()!.totalElements).toBe(1);
    expect(component.failed()).toBe(false);
    // sin título de etiqueta, la cabecera cae elegantemente al "#slug"
    expect(el.querySelector('h1')!.textContent).toContain('#ansiedad');
  });

  it('una etiqueta inexistente (404) muestra su estado con vuelta a la nube, no «nadie la ha usado»', () => {
    tagFails = true;
    tagError = { status: 404, error: { detail: 'Etiqueta no encontrada: ansiedad' } };
    threadsFails = true;
    threadsError = tagError;
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(component.notFound()).toBe(true);
    expect(component.failed()).toBe(false);
    expect(el.textContent).toContain('Esta etiqueta no existe');
    expect(el.textContent).not.toContain('Nadie ha usado esta etiqueta');
    expect(el.querySelector('a[href="/etiquetas"]')).not.toBeNull();
  });

  it('una página más allá de la última vuelve a la última real', () => {
    threadsPage = (page) => (page >= 2
      ? { items: [], page, size: 15, totalElements: 20, totalPages: 2 }
      : { items: [buildThread(1)], page, size: 15, totalElements: 20, totalPages: 2 });
    const component = setup();
    component.goToPage(9);

    expect(threadCalls.map((call) => call.page)).toEqual([0, 9, 1]);
    expect(component.currentPage()).toBe(1);
    expect(component.page()!.items).toHaveLength(1);
    expect(tagCalls).toEqual(['ansiedad']); // la ficha no se vuelve a pedir al paginar
  });

  it('cambiar de slug en la ruta recarga etiqueta e hilos desde la página 0', () => {
    const routeParams = new BehaviorSubject<ParamMap>(convertToParamMap({ slug: 'ansiedad' }));
    TestBed.configureTestingModule({
      imports: [TagThreadsComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: routeParams.asObservable() } },
        { provide: AuthStore, useValue: { isAuthenticated: () => authenticated } },
        {
          provide: ForumApi,
          useValue: {
            tagWatchState: () => of({ watching: false, watchers: 0 }),
            tagBySlug: (slug: string) => {
              tagCalls.push(slug);
              return of({ slug, title: slug, useCount: 3 } as Tag);
            },
            threadsByTag: (slug: string, page: number) => {
              threadCalls.push({ slug, page });
              return of({ items: [buildThread(1)], page, size: 15, totalElements: 1, totalPages: 1 } as Page<ThreadListItem>);
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(TagThreadsComponent);
    fixture.detectChanges();

    routeParams.next(convertToParamMap({ slug: 'dormir' }));
    fixture.detectChanges();

    expect(tagCalls).toEqual(['ansiedad', 'dormir']);
    expect(threadCalls.at(-1)).toEqual({ slug: 'dormir', page: 0 });
  });

  it('sin hilos muestra el estado vacío con enlace de vuelta a la nube', () => {
    TestBed.configureTestingModule({
      imports: [TagThreadsComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ slug: 'ansiedad' })) } },
        { provide: AuthStore, useValue: { isAuthenticated: () => authenticated } },
        {
          provide: ForumApi,
          useValue: {
            tagWatchState: () => of({ watching: false, watchers: 0 }),
            tagBySlug: (slug: string) => of({ slug, title: slug, useCount: 0 } as Tag),
            threadsByTag: (_slug: string, page: number) =>
              of({ items: [], page, size: 15, totalElements: 0, totalPages: 0 } as Page<ThreadListItem>),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(TagThreadsComponent);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Nadie ha usado esta etiqueta todavía');
    expect(el.querySelector<HTMLAnchorElement>('.empty-state a')!.textContent).toContain('Explora otras etiquetas');
  });

  it('el botón «Vigilar etiqueta» cambia al instante, cuenta a quien vigila y vuelve atrás si el API falla', () => {
    authenticated = true;
    watchFails = false;
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.subtitle')!.textContent).toContain('2 personas la vigilan.');

    const button = el.querySelector<HTMLButtonElement>('.watch-btn')!;
    expect(button.textContent).toContain('Vigilar etiqueta');
    button.click();
    fixture.detectChanges();
    expect(component.watch()).toEqual({ watching: true, watchers: 3 });
    expect(el.querySelector('.watch-btn')!.textContent).toContain('Vigilando');

    // Unwatch goes back to the previous count.
    component.toggleWatch();
    expect(component.watch()).toEqual({ watching: false, watchers: 2 });

    // A refused watch restores the previous state.
    watchFails = true;
    component.toggleWatch();
    expect(component.watch()).toEqual({ watching: false, watchers: 2 });
  });

  it('un visitante que pulsa «Vigilar etiqueta» va al inicio de sesión con vuelta', () => {
    authenticated = false;
    const component = setup();
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    component.toggleWatch();

    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: router.url } });
    expect(component.watch()).toEqual({ watching: false, watchers: 2 });
    authenticated = true;
  });

  it('el fallo de hilos entra en su estado y paginar repite la consulta', () => {
    threadsFails = true;
    const component = setup();
    fixture.detectChanges();

    expect(component.failed()).toBe(true);
    threadsFails = false;
    component.goToPage(1);

    expect(threadCalls.at(-1)).toEqual({ slug: 'ansiedad', page: 1 });
    expect(component.failed()).toBe(false);
    expect(component.currentPage()).toBe(1);
  });
});

describe('TagsCloudComponent — nube de etiquetas', () => {
  let component: TagsCloudComponent;

  const setup = (tags: Tag[], fails = false, limits: number[] = []) => {
    TestBed.configureTestingModule({
      imports: [TagsCloudComponent],
      providers: [
        provideRouter([]),
        {
          provide: TagService,
          useValue: {
            cloud: (limit: number) => {
              limits.push(limit);
              return fails ? throwError(() => new Error('boom')) : of(tags);
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(TagsCloudComponent);
    fixture.detectChanges();
    component = fixture.componentInstance;
    return fixture;
  };

  it('pide 60 etiquetas y las pinta con su recuento junto al título', () => {
    const limits: number[] = [];
    const tags: Tag[] = [{ slug: 'ansiedad', title: 'ansiedad', useCount: 10 }];
    const fixture2 = setup(tags, false, limits);

    expect(limits).toEqual([60]);
    const el: HTMLElement = fixture2.nativeElement;
    const link = el.querySelector<HTMLAnchorElement>('.cloud-tag')!;
    expect(link.textContent).toContain('ansiedad');
    expect(link.querySelector('.cloud-count')!.textContent!.trim()).toBe('10');
    expect(component.loading()).toBe(false);
  });

  it('si la nube no carga, entra en estado de error con Reintentar, no en «todavía no hay etiquetas»', () => {
    const fixture2 = setup([], true);

    expect(component.loading()).toBe(false);
    expect(component.failed()).toBe(true);
    const el: HTMLElement = fixture2.nativeElement;
    expect(el.querySelector('.skeleton-block')).toBeNull();
    expect(el.textContent).toContain('No pudimos cargar las etiquetas');
    expect(el.textContent).not.toContain('Todavía no hay etiquetas');
    expect(el.querySelector('button')!.textContent).toContain('Reintentar');
  });

  it('sin etiquetas de verdad (respuesta vacía) sí muestra el estado vacío', () => {
    const fixture2 = setup([]);
    expect(component.failed()).toBe(false);
    expect((fixture2.nativeElement as HTMLElement).textContent).toContain('Todavía no hay etiquetas');
  });

  it('maxUse no baja de uno para que nunca divida por cero', () => {
    setup([]);
    expect(component.maxUse([])).toBe(1);
  });

  it('la escala marca al más usado con el tope 1.5rem y al resto proporcional', () => {
    const tags = [
      { slug: 'ansiedad', title: 'ansiedad', useCount: 10 },
      { slug: 'dormir', title: 'dormir', useCount: 5 },
    ];
    setup(tags);

    expect(component.scaleOf(tags[0], 10)).toBeCloseTo(1.5, 3);
    expect(component.scaleOf(tags[1], 10)).toBeCloseTo(1.175, 3);
    expect(component.scaleOf(tags[0], 1)).toBe(1); // nube de un solo uso: sin inflar
  });
});
