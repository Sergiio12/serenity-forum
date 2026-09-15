import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { WhatsNewComponent } from './whats-new.component';
import { ForumApi } from '../../core/forum-api.service';
import { FeedItem, MemberCard, Page, Post } from '../../core/models/api.models';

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

const buildItem = (id: number, title: string): FeedItem => ({
  post: {
    id,
    content: '…un extracto del mensaje ' + id,
    createdAt: '2026-09-14T10:00:00Z',
    author: buildCard({ username: 'autor' + id }),
    authorSignature: null,
    reactionScore: 4,
    myReaction: null,
    reactions: [],
    pinned: false,
    editCount: 0,
    editReason: null,
    ignoredByViewer: false,
  } as Post,
  threadId: 30 + id,
  threadTitle: title,
  categorySlug: 'desahogo',
  categoryName: 'Desahogo',
});

const buildFeed = (items: FeedItem[], page = 0, totalPages = 1): Page<FeedItem> => ({
  items,
  page,
  size: 15,
  totalElements: items.length,
  totalPages,
});

describe('WhatsNewComponent — qué hay de nuevo', () => {
  let fixture: ComponentFixture<WhatsNewComponent>;
  let response: Page<FeedItem> | { fail: true };
  let calls: number[];

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [WhatsNewComponent],
      providers: [
        provideRouter([]),
        {
          provide: ForumApi,
          useValue: {
            whatsNew: (page: number) => {
              calls.push(page);
              return 'fail' in response ? throwError(() => new Error('500')) : of(response);
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(WhatsNewComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    response = buildFeed([buildItem(1, 'No puedo dormir'), buildItem(2, 'Otra semana más')], 0, 2);
    calls = [];
  });

  it('arranca en la primera página y pinta las filas del feed', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(calls).toEqual([0]);
    const rows = Array.from(el.querySelectorAll('.feed-row'));
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('No puedo dormir');
    expect(rows[0].textContent).toContain('respondió en');
    expect(rows[0].textContent).toContain('autor1');
    expect(el.querySelector('.card-header .muted')!.textContent).toContain('2 mensajes');
  });

  it('cambiar de página pide el índice nuevo y recuerda el actual', () => {
    const component = setup();
    component.goToPage(1);

    expect(calls).toEqual([0, 1]);
    expect(component.currentPage()).toBe(1);
  });

  it('el fallo entra en estado de error y Reintentar repite la MISMA página', () => {
    response = { fail: true };
    const component = setup();
    component.currentPage.set(1); // venía de la página 2 cuando se rompió
    component.load(1);
    fixture.detectChanges();

    expect(component.failed()).toBe(true);
    expect(fixture.nativeElement.querySelector('.empty-state')!.textContent)
      .toContain('No pudimos cargar las novedades');

    response = buildFeed([buildItem(3, 'Todo mejor otra vez')]);
    fixture.nativeElement.querySelector<HTMLButtonElement>('.empty-state button')!.click();

    expect(calls.at(-1)).toBe(1); // Reintentar no devuelve a la página 0
    expect(component.failed()).toBe(false);
  });

  it('un feed vacío muestra el estado de foro tranquilo', () => {
    response = buildFeed([]);
    setup();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.empty-state')!.textContent)
      .toContain('Todavía tranquilo por aquí');
  });
});
