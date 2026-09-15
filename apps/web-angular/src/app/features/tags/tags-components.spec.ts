import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { TagThreadsComponent } from './tag-threads.component';
import { TagsCloudComponent } from './tags-cloud.component';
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
  let threadsFails: boolean;
  let tagCalls: string[];
  let threadCalls: Array<{ slug: string; page: number }>;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [TagThreadsComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ slug: 'ansiedad' })) } },
        {
          provide: ForumApi,
          useValue: {
            tagBySlug: (slug: string) => {
              tagCalls.push(slug);
              return tagFails ? throwError(() => new Error('404')) : of({ slug, title: 'ansiedad', useCount: 33 } as Tag);
            },
            threadsByTag: (slug: string, page: number) => {
              threadCalls.push({ slug, page });
              return threadsFails
                ? throwError(() => new Error('500'))
                : of({ items: [buildThread(1)], page, size: 15, totalElements: 1, totalPages: 1 } as Page<ThreadListItem>);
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
    threadsFails = false;
    tagCalls = [];
    threadCalls = [];
  });

  it('resuelve la etiqueta y sus hilos desde el slug de la ruta', () => {
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(tagCalls).toEqual(['ansiedad']);
    expect(threadCalls).toEqual([{ slug: 'ansiedad', page: 0 }]);
    expect(component.tag()?.title).toBe('ansiedad');
    expect(el.textContent).toContain('Hilo etiquetado 1');
  });

  it('que la nube falle no impide ver los hilos de la etiqueta', () => {
    tagFails = true;
    const component = setup();

    expect(component.tag()).toBeNull();
    expect(component.page()!.totalElements).toBe(1);
    expect(component.failed()).toBe(false);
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

  const setup = (tags: Tag[]) => {
    TestBed.configureTestingModule({
      imports: [TagsCloudComponent],
      providers: [
        provideRouter([]),
        { provide: TagService, useValue: { cloud: () => of(tags) } },
      ],
    });
    const fixture = TestBed.createComponent(TagsCloudComponent);
    fixture.detectChanges();
    component = fixture.componentInstance;
  };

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
