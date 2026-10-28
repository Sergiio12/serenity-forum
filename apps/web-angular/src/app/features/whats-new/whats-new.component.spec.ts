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

const buildItem = (id: number, title: string, post: Partial<Post> = {}, over: Partial<FeedItem> = {}): FeedItem => ({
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
    ...post,
  } as Post,
  threadId: 30 + id,
  threadTitle: title,
  categorySlug: 'desahogo',
  categoryName: 'Desahogo',
  ...over,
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
    expect(rows[0].querySelector('.feed-title')!.textContent).toContain('No puedo dormir');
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

  it('distingue quien abrió el hilo de quien respondió y enlaza al mensaje concreto', () => {
    response = buildFeed([
      buildItem(1, 'Hilo recién abierto', { publicKey: 'k-1' }, { threadKey: 't-1', openingPost: true }),
      buildItem(2, 'Hilo con respuesta', { publicKey: 'k-2' }, { threadKey: 't-2', openingPost: false }),
    ]);
    setup();
    const rows = Array.from(fixture.nativeElement.querySelectorAll<HTMLElement>('.feed-row'));

    expect(rows[0].textContent).toContain('abrió el hilo');
    expect(rows[0].textContent).not.toContain('respondió en');
    expect(rows[1].textContent).toContain('respondió en');
    const links = rows.map((row) => row.querySelectorAll('a')[1].getAttribute('href'));
    expect(links).toEqual(['/t/t-1#post-k-1', '/t/t-2#post-k-2']);
  });

  it('el extracto se muestra en texto plano, sin los marcadores del formato', () => {
    response = buildFeed([buildItem(1, 'Con formato', { content: 'algo **fuerte** y `código`\n> cita ajena' })]);
    setup();

    const excerpt = fixture.nativeElement.querySelector('.excerpt')!.textContent!.trim();
    expect(excerpt).toBe('algo fuerte y código');
  });

  it('un mensaje sensible queda cubierto hasta que el lector pide verlo', () => {
    response = buildFeed([buildItem(1, 'Difícil', { content: 'detalle que no debe asomar', sensitiveContent: true })]);
    setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).not.toContain('detalle que no debe asomar');
    const cover = el.querySelector('.excerpt.cover.sensitive')!;
    expect(cover.textContent).toContain('pueden encontrar difícil');

    cover.querySelector<HTMLButtonElement>('button')!.click();
    fixture.detectChanges();

    expect(el.querySelector('.excerpt.cover')).toBeNull();
    expect(el.textContent).toContain('detalle que no debe asomar');
  });

  it('un mensaje de un miembro ignorado queda plegado, también si además es sensible', () => {
    response = buildFeed([buildItem(1, 'Ruido', {
      content: 'texto del ignorado', ignoredByViewer: true, sensitiveContent: true,
    })]);
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.feed-row.collapsed')).not.toBeNull();
    expect(el.querySelector('.excerpt.cover.ignored')!.textContent).toContain('Estás ignorando a autor1');
    expect(el.textContent).not.toContain('texto del ignorado');

    component.reveal(component.feed().items[0]);
    fixture.detectChanges();

    // One reveal lifts both covers: the reader already chose to look.
    expect(el.querySelector('.excerpt.cover')).toBeNull();
    expect(el.textContent).toContain('texto del ignorado');
  });

  it('un feed vacío muestra el estado de foro tranquilo', () => {
    response = buildFeed([]);
    setup();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.empty-state')!.textContent)
      .toContain('Todavía tranquilo por aquí');
  });
});
