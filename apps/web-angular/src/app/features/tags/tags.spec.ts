import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { MemberCard, Page, Tag, ThreadListItem } from '../../core/models/api.models';
import { ForumApi } from '../../core/forum-api.service';
import { TagService } from '../../core/tag.service';
import { TagThreadsComponent } from './tag-threads.component';
import { TagsCloudComponent } from './tags-cloud.component';

const AUTHOR: MemberCard = {
  username: 'nube_tinta',
  role: 'MEMBER',
  title: '',
  trophyPoints: 0,
  postCount: 0,
  likesReceived: 0,
  staff: false,
  online: false,
  createdAt: '2020-01-01T00:00:00Z',
  banned: false,
  mutedUntil: null,
  lastSeenAt: null,
};

function thread(id: number, title: string): ThreadListItem {
  return {
    id,
    title,
    sticky: false,
    locked: false,
    replyCount: 2,
    viewCount: 9,
    createdAt: '2026-09-01T10:00:00Z',
    lastPostAt: '2026-09-12T18:00:00Z',
    solved: false,
    author: AUTHOR,
    categorySlug: 'desahogo',
    categoryName: 'Desahogo',
    prefix: null,
    tags: [],
  };
}

function page(items: ThreadListItem[], pageNo = 0, totalPages = 1): Page<ThreadListItem> {
  return { items, page: pageNo, size: 15, totalElements: items.length, totalPages };
}

describe('TagThreadsComponent', () => {
  let fixture: ComponentFixture<TagThreadsComponent>;
  let routeParams: BehaviorSubject<ParamMap>;
  let slugLookups: string[];
  let listCalls: Array<{ slug: string; page: number }>;
  let threadsFail: boolean;
  let tagFails: boolean;

  const gamingTag: Tag = { slug: 'gamificar', title: '#gamificar', useCount: 7 };

  const boot = (): void => {
    fixture = TestBed.createComponent(TagThreadsComponent);
    fixture.detectChanges();
  };

  beforeEach(() => {
    slugLookups = [];
    listCalls = [];
    threadsFail = false;
    tagFails = false;
    routeParams = new BehaviorSubject<ParamMap>(convertToParamMap({ slug: 'gamificar' }));

    const api = {
      tagBySlug: (slug: string) => {
        slugLookups.push(slug);
        return tagFails ? throwError(() => new Error('404')) : of(gamingTag);
      },
      threadsByTag: (slug: string, p = 0, _size = 15) => {
        listCalls.push({ slug, page: p });
        return threadsFail
          ? throwError(() => new Error('500'))
          : of(page([thread(1, 'Cómo animarme sin premios'), thread(2, 'Pequeños retos diarios')], p));
      },
    };

    TestBed.configureTestingModule({
      imports: [TagThreadsComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: routeParams.asObservable() } },
        { provide: ForumApi, useValue: api },
        { provide: TagService, useValue: { cloud: () => of([]) } },
      ],
    }).compileComponents();
    jest.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('carga la etiqueta y pinta el listado con su cabecera', () => {
    boot();
    expect(slugLookups).toEqual(['gamificar']);
    expect(listCalls).toEqual([{ slug: 'gamificar', page: 0 }]);

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('h1')!.textContent).toContain('#gamificar');
    expect(el.querySelector('.subtitle')!.textContent).toContain('2 hilos llevan esta etiqueta.');
    const links = el.querySelectorAll<HTMLAnchorElement>('.thread-list .row-title a');
    expect(links.length).toBe(2);
    expect(links[0].textContent).toContain('Cómo animarme sin premios');
    expect(el.querySelector('.loading')).toBeNull();
    expect(fixture.componentInstance.failed()).toBe(false);
  });

  it('cambiar de slug en la ruta recarga etiqueta y listado desde página 0', () => {
    boot();
    routeParams.next(convertToParamMap({ slug: 'ansiedad' }));
    fixture.detectChanges();

    expect(slugLookups).toEqual(['gamificar', 'ansiedad']);
    expect(listCalls[listCalls.length - 1]).toEqual({ slug: 'ansiedad', page: 0 });
  });

  it('si la etiqueta no existe, la cabecera usa el slug como título', () => {
    tagFails = true;
    boot();
    const el: HTMLElement = fixture.nativeElement;
    expect(fixture.componentInstance.tag()).toBeNull();
    expect(el.querySelector('h1')!.textContent).toContain('#gamificar');
    // el listado sigue intentándose: el fallo de la etiqueta no tumba la página
    expect(listCalls.length).toBe(1);
  });

  it('un fallo del listado muestra el error y Reintentar repite la petición', () => {
    threadsFail = true;
    boot();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(fixture.componentInstance.failed()).toBe(true);
    expect(el.querySelector('.empty-state')!.textContent).toContain('No pudimos cargar los hilos de esta etiqueta');
    expect(listCalls.length).toBe(1);

    threadsFail = false;
    el.querySelector<HTMLButtonElement>('.empty-state button')!.click();
    fixture.detectChanges();

    expect(listCalls.length).toBe(2);
    expect(listCalls[1]).toEqual({ slug: 'gamificar', page: 0 });
    expect(el.querySelector('.thread-list')).not.toBeNull();
  });

  it('pagina con el mismo slug y conserva la página actual para el reintento', () => {
    boot();
    fixture.componentInstance.goToPage(1);
    fixture.detectChanges();

    expect(listCalls[listCalls.length - 1]).toEqual({ slug: 'gamificar', page: 1 });
    expect(fixture.componentInstance.currentPage()).toBe(1);
    expect(window.scrollTo).toHaveBeenCalled();
  });

  it('sin hilos muestra el estado vacío con enlace a la nube', () => {
    TestBed.resetTestingModule();
    const apiEmpty = {
      tagBySlug: () => of(gamingTag),
      threadsByTag: () => of(page([])),
    };
    TestBed.configureTestingModule({
      imports: [TagThreadsComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ slug: 'gamificar' })) } },
        { provide: ForumApi, useValue: apiEmpty },
        { provide: TagService, useValue: { cloud: () => of([]) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TagThreadsComponent);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Nadie ha usado esta etiqueta todavía');
    expect(el.querySelector<HTMLAnchorElement>('.empty-state a')!.textContent).toContain('Explora otras etiquetas');
  });
});

describe('TagsCloudComponent', () => {
  let fixture: ComponentFixture<TagsCloudComponent>;
  let cloudLimits: number[];
  let cloudFails: boolean;

  const tags: Tag[] = [
    { slug: 'ansiedad', title: '#ansiedad', useCount: 10 },
    { slug: 'suenos', title: '#sueños-lúcidos', useCount: 4 },
  ];

  beforeEach(() => {
    cloudLimits = [];
    cloudFails = false;
    const tagService = {
      cloud: (limit: number) => {
        cloudLimits.push(limit);
        return cloudFails ? throwError(() => new Error('boom')) : of(tags);
      },
    };
    TestBed.configureTestingModule({
      imports: [TagsCloudComponent],
      providers: [provideRouter([]), { provide: TagService, useValue: tagService }],
    }).compileComponents();
    fixture = TestBed.createComponent(TagsCloudComponent);
  });

  it('pide la nube con 60 etiquetas y las pinta con su recuento', () => {
    fixture.detectChanges();
    expect(cloudLimits).toEqual([60]);

    const el: HTMLElement = fixture.nativeElement;
    const cloud = el.querySelectorAll<HTMLAnchorElement>('.cloud-tag');
    expect(cloud.length).toBe(2);
    expect(cloud[0].textContent).toContain('#ansiedad');
    expect(cloud[0].querySelector('.cloud-count')!.textContent!.trim()).toBe('10');
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it('la escala de cada etiqueta se calcula sobre el máximo de uso', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(component.maxUse(tags)).toBe(10);
    expect(component.scaleOf(tags[0], 10)).toBeCloseTo(0.85 + 0.65 * 1, 5);
    expect(component.scaleOf(tags[1], 10)).toBeCloseTo(0.85 + 0.65 * 0.4, 5);
    // nube de una sola etiqueta: tamaño base sin crecimiento
    expect(component.scaleOf(tags[0], 1)).toBe(1);
    expect(component.maxUse([])).toBe(1);
  });

  it('si la nube no carga, la página no cuelga el spinner y muestra su estado vacío', () => {
    cloudFails = true;
    fixture.detectChanges();

    expect(fixture.componentInstance.loading()).toBe(false);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.skeleton-block')).toBeNull();
    expect(el.textContent).toContain('Todavía no hay etiquetas');
  });
});
