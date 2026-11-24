import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';

import { MemberCard, Page, Post, ThreadDetail } from '../../core/models/api.models';
import { ThreadComponent } from './thread.component';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';
import { NotificationStreamService } from '../../core/notification-stream.service';
import { ActionLayoutService } from '../../shared/responsive-actions/action-layout.service';

/** Thread map answered to the `/summary` request the first post triggers. */
const MAP_SUMMARY = {
  replies: 2, participants: 1, views: 0, reactions: 0,
  createdAt: '2026-09-01T10:00:00Z', lastPostAt: '2026-09-02T10:00:00Z', topPosters: [], popularPosts: [],
};

const AUTHOR: MemberCard = {
  username: 'nube_tinta',
  role: 'MEMBER',
  title: 'Voz amable',
  trophyPoints: 12,
  postCount: 34,
  likesReceived: 5,
  staff: false,
  online: false,
  createdAt: '2026-01-01T00:00:00Z',
  banned: false,
};

const OTHER: MemberCard = { ...AUTHOR, username: 'piano_y_lluvia' };

function post(id: number, author: MemberCard, extra: Partial<Post> = {}): Post {
  return {
    id,
    content: 'Mensaje ' + id,
    createdAt: '2026-09-01T10:00:00Z',
    author,
    authorSignature: null,
    reactionScore: 0,
    myReaction: null,
    reactions: [],
    pinned: false,
    editCount: 0,
    editReason: null,
    ignoredByViewer: false,
    ...extra,
  };
}

function detail(items: Post[], over: Partial<ThreadDetail> = {}): ThreadDetail {
  const posts: Page<Post> = { items, page: 0, size: 15, totalElements: items.length, totalPages: 1 };
  return {
    id: 7,
    title: 'Cómo gestiono la ansiedad antes de dormir',
    sticky: false,
    locked: false,
    viewCount: 40,
    replyCount: items.length - 1,
    createdAt: '2026-09-01T09:00:00Z',
    author: AUTHOR,
    categorySlug: 'apoyo',
    categoryName: 'Apoyo mutuo',
    watching: false,
    deleted: false,
    poll: null,
    bookmarked: false,
    bestAnswerPostId: null,
    prefix: null,
    tags: [],
    posts,
    ...over,
  };
}

describe('ThreadComponent — refresco en vivo, borrado en sitio y solución', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ThreadComponent>;
  let liveEvents: Subject<'notification' | 'refresh'>;
  let toasts: string[];
  let confirmAnswer: boolean;
  let confirmMessages: string[];
  let permissions: Set<string>;
  const expanded = signal(false);

  beforeEach(() => {
    expanded.set(false);
    permissions = new Set();
    liveEvents = new Subject();
    toasts = [];
    confirmAnswer = true;
    confirmMessages = [];
    window.scrollTo = jest.fn();
    TestBed.configureTestingModule({
      imports: [ThreadComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: '7' })),
            snapshot: { paramMap: convertToParamMap({ id: '7' }), queryParamMap: convertToParamMap({}) },
          },
        },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: () => true, isStaff: () => false,
            canModerateContent: () => permissions.has('moderation.posts'),
            can: (key: string) => permissions.has(key), isAdmin: () => false, user: () => AUTHOR },
        },
        {
          provide: FeedbackService,
          useValue: {
            error: (message: string) => toasts.push('error: ' + message),
            info: (message: string) => toasts.push('info: ' + message),
          },
        },
        {
          provide: ConfirmService,
          useValue: {
            confirm: (request: { message: string }) => {
              confirmMessages.push(request.message);
              return Promise.resolve(confirmAnswer);
            },
          },
        },
        { provide: NotificationStreamService, useValue: { events: liveEvents } },
        { provide: ActionLayoutService, useValue: { expanded, onBeforeChange: () => () => undefined } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const create = (thread: ThreadDetail): ThreadComponent => {
    fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();
    http.expectOne('/api/threads/7?page=0&size=15').flush(thread);
    http.expectOne('/api/threads/7/similar?limit=5').flush([]);
    fixture.detectChanges();
    http.match((req) => req.url.endsWith('/summary')).forEach((req) => req.flush(MAP_SUMMARY));
    http.match((req) => req.url === '/api/categories').forEach((req) => req.flush([]));
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  const threePosts = () => [post(1, AUTHOR), post(2, OTHER), post(3, AUTHOR)];

  it('una notificación en vivo comprueba el hilo al instante y enciende el aviso si hay más respuestas', () => {
    const component = create(detail(threePosts()));

    liveEvents.next('notification');
    const check = http.expectOne('/api/threads/7?page=0&size=1');
    check.flush({ ...detail(threePosts()), posts: { items: [], page: 0, size: 1, totalElements: 4, totalPages: 4 } });

    expect(component.newReplies()).toBe(true);
    // with the banner up, further pushes do not hammer the server
    liveEvents.next('notification');
    http.expectNone('/api/threads/7?page=0&size=1');
  });

  it('un push que no trae nada nuevo deja el aviso apagado; un «refresh» no consulta', () => {
    const component = create(detail(threePosts()));

    liveEvents.next('refresh');
    http.expectNone('/api/threads/7?page=0&size=1');

    liveEvents.next('notification');
    http.expectOne('/api/threads/7?page=0&size=1')
        .flush({ ...detail(threePosts()), posts: { items: [], page: 0, size: 1, totalElements: 3, totalPages: 3 } });
    expect(component.newReplies()).toBe(false);
  });

  it('borrar una respuesta la quita de la página sin salir del hilo y descuenta el contador', async () => {
    const component = create(detail(threePosts()));
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await component.removePost(component.thread()!.posts.items[1]);
    http.expectOne({ method: 'DELETE', url: '/api/posts/2' }).flush(null);

    expect(confirmMessages[0]).toContain('dejará de verse');
    expect(component.thread()!.posts.items.map((item) => item.id)).toEqual([1, 3]);
    expect(component.thread()!.posts.totalElements).toBe(2);
    expect(component.thread()!.replyCount).toBe(1);
    expect(navigate).not.toHaveBeenCalled();
    expect(toasts).toContain('info: Mensaje eliminado.');
  });

  it('borrar el único mensaje avisa de que se va el hilo y vuelve al foro', async () => {
    const component = create(detail([post(1, AUTHOR)]));
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await component.removePost(component.thread()!.posts.items[0]);
    http.expectOne({ method: 'DELETE', url: '/api/posts/1' }).flush(null);

    expect(confirmMessages[0]).toContain('hilo completo');
    expect(navigate).toHaveBeenCalledWith(['/c', 'apoyo']);
  });

  it('cancelar el borrado no toca el servidor', async () => {
    confirmAnswer = false;
    const component = create(detail(threePosts()));

    await component.removePost(component.thread()!.posts.items[1]);
    http.expectNone({ method: 'DELETE', url: '/api/posts/2' });
    expect(component.thread()!.posts.items.length).toBe(3);
  });

  it('un error del servidor al borrar muestra su detalle', async () => {
    const component = create(detail(threePosts()));

    await component.removePost(component.thread()!.posts.items[1]);
    http.expectOne({ method: 'DELETE', url: '/api/posts/2' })
        .flush({ detail: 'Solo el autor o el equipo pueden borrarlo.' }, { status: 403, statusText: 'Forbidden' });

    expect(toasts).toContain('error: Solo el autor o el equipo pueden borrarlo.');
    expect(component.thread()!.posts.items.length).toBe(3);
  });

  it('la solución: nunca el mensaje de apertura, sí una respuesta aunque otra vaya fijada delante', () => {
    const pinnedReply = post(9, OTHER, { pinned: true });
    const component = create(detail([pinnedReply, post(1, AUTHOR), post(2, OTHER)]));

    expect(component.canSolve(pinnedReply)).toBe(true);
    expect(component.canSolve(component.thread()!.posts.items[1])).toBe(false);
    expect(component.canSolve(component.thread()!.posts.items[2])).toBe(true);
  });

  it('la solución: un mensaje retenido en cuarentena no puede serlo', () => {
    const held = post(2, OTHER, { quarantined: true });
    const component = create(detail([post(1, AUTHOR), held]));

    expect(component.canSolve(held)).toBe(false);
  });

  it('en ancho muestra una sola acción por mensaje y solo la solución elegida permite quitarla', () => {
    expanded.set(true);
    permissions.add('moderation.posts');
    create(detail(threePosts(), { bestAnswerPostId: 2 }));
    const root = fixture.nativeElement as HTMLElement;
    const posts = Array.from(root.querySelectorAll('.post'));
    expect(root.querySelector('.actions-trigger')).toBeNull();
    expect(root.querySelectorAll('[data-action="clear-solution"]')).toHaveLength(1);
    expect(posts[1].querySelector('[data-action="clear-solution"]')).not.toBeNull();
    expect(root.querySelector('[data-action="warn"]')).toBeNull(); // permisos de contenido no conceden avisos
    for (const element of posts) {
      const keys = Array.from(element.querySelectorAll<HTMLElement>('.actions-direct [data-action]'))
        .map((action) => action.dataset['action']);
      expect(new Set(keys).size).toBe(keys.length);
      expect(element.querySelector('.actions-direct [role="menuitem"]')).toBeNull();
    }
  });

  it('un delegado de avisos puede advertir a otros autores, no a sí mismo ni moderar contenido', () => {
    expanded.set(true);
    permissions.add('moderation.warnings');
    create(detail([post(1, AUTHOR), post(2, OTHER)]));
    const posts = (fixture.nativeElement as HTMLElement).querySelectorAll('.post');
    expect(posts[0].querySelector('[data-action="warn"]')).toBeNull();
    expect(posts[1].querySelector('[data-action="warn"]')).not.toBeNull();
    expect(posts[1].querySelector('[data-action="pin"]')).toBeNull();
    expect(posts[1].querySelector('[data-action="delete"]')).toBeNull();
  });
});

describe('ThreadComponent — hilo pendiente de revisión', () => {
  it('sustituye el compositor por la nota de revisión, en primera persona para el autor', () => {
    window.scrollTo = jest.fn();
    TestBed.configureTestingModule({
      imports: [ThreadComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: '7' })),
            snapshot: { paramMap: convertToParamMap({ id: '7' }), queryParamMap: convertToParamMap({}) },
          },
        },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: () => true, isStaff: () => false, canModerateContent: () => false, can: () => false, isAdmin: () => false, user: () => AUTHOR },
        },
        { provide: NotificationStreamService, useValue: { events: new Subject() } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();
    http.expectOne('/api/threads/7?page=0&size=15')
        .flush(detail([post(1, AUTHOR, { quarantined: true })], { awaitingReview: true }));
    http.expectOne('/api/threads/7/similar?limit=5').flush([]);
    fixture.detectChanges();
    http.match((req) => req.url.endsWith('/summary')).forEach((req) => req.flush(MAP_SUMMARY));
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Tu hilo está en revisión del equipo');
    expect((fixture.nativeElement as HTMLElement).querySelector('#reply-composer')).toBeNull();
    http.verify();
  });
});

describe('ThreadComponent — menú «…» con teclado', () => {
  it('abre con el foco dentro, las flechas recorren las acciones y al cerrar el foco vuelve al botón', async () => {
    window.scrollTo = jest.fn();
    TestBed.configureTestingModule({
      imports: [ThreadComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: '7' })),
            snapshot: { paramMap: convertToParamMap({ id: '7' }), queryParamMap: convertToParamMap({}) },
          },
        },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: () => true, isStaff: () => false, canModerateContent: () => false, can: () => false, isAdmin: () => false, user: () => AUTHOR },
        },
        { provide: NotificationStreamService, useValue: { events: new Subject() } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail([post(1, AUTHOR), post(2, OTHER)]));
    http.expectOne('/api/threads/7/similar?limit=5').flush([]);
    fixture.detectChanges();
    http.match((req) => req.url.endsWith('/summary')).forEach((req) => req.flush(MAP_SUMMARY));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    const trigger = root.querySelector<HTMLButtonElement>('.menu-anchor > button')!;
    trigger.focus();
    trigger.click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const menu = root.querySelector<HTMLElement>('.post-menu')!;
    const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    expect(items.length).toBeGreaterThan(1);
    expect(document.activeElement).toBe(items[0]);

    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(items[1]);
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(document.activeElement).toBe(items[items.length - 1]);
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(items[0]);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('.post-menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    http.verify();
  });
});
