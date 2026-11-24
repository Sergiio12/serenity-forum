import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Event as RouterEvent, NavigationEnd, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';

import { FeedbackService } from '../../core/feedback.service';
import { MemberCard, Page, Post, ThreadDetail } from '../../core/models/api.models';
import { ThreadComponent } from './thread.component';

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
  mutedUntil: null,
  lastSeenAt: null,
};

function post(id: number, content: string, extra: Partial<Post> = {}): Post {
  return {
    id,
    content,
    createdAt: '2026-09-01T10:00:00Z',
    author: AUTHOR,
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

function detail(): ThreadDetail {
  const posts: Page<Post> = {
    items: [post(5, 'Primera línea.', { quarantined: false }), post(6, 'Respuesta amable.')],
    page: 0,
    size: 15,
    totalElements: 2,
    totalPages: 1,
  };
  return {
    id: 7,
    title: 'Cómo gestiono la ansiedad antes de dormir',
    sticky: false,
    locked: false,
    viewCount: 40,
    replyCount: 2,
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
  };
}

describe('ThreadComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ThreadComponent>;

  /** Route stub: `/t/7` plus whatever query string a case needs. */
  const route = { snapshot: { paramMap: convertToParamMap({ id: '7' }), queryParamMap: convertToParamMap({}), fragment: null as string | null } };

  beforeEach(async () => {
    route.snapshot.queryParamMap = convertToParamMap({});
    route.snapshot.fragment = null;
    window.location.hash = '';
    await TestBed.configureTestingModule({
      imports: [ThreadComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: {
          paramMap: of(convertToParamMap({ id: '7' })),
          snapshot: route.snapshot,
        } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    window.location.hash = '';
  });

  it('un 503 del hilo muestra «No pudimos cargar el hilo» con «Reintentar»; un 404, «Hilo no encontrado» sin aviso (U-72)', () => {
    const errors: string[] = [];
    jest.spyOn(TestBed.inject(FeedbackService), 'error').mockImplementation((message: string) => { errors.push(message); });
    fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();
    http.expectOne('/api/threads/7?page=0&size=15').flush('caído', { status: 503, statusText: 'Service Unavailable' });
    http.match((req) => req.url.includes('/similar')).forEach((req) => req.flush([]));
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;
    expect(component.failed()).toBe(true);
    expect(el.querySelector('app-load-error h1')?.textContent).toContain('No pudimos cargar el hilo');
    expect(el.textContent).not.toContain('Hilo no encontrado');
    expect(errors).toEqual(['No pudimos cargar el hilo.']);

    (el.querySelector('app-load-error button') as HTMLButtonElement).click();
    fixture.detectChanges();
    http.expectOne('/api/threads/7?page=0&size=15').flush('no existe', { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(component.failed()).toBe(false);
    expect(el.querySelector('app-load-error')).toBeNull();
    expect(el.textContent).toContain('Hilo no encontrado');
    expect(errors).toHaveLength(1);
    http.match(() => true).forEach((req) => req.flush([]));
  });

  const create = (): ThreadComponent => {
    fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail());
    http.expectOne('/api/threads/7/similar?limit=5').flush([]);
    fixture.detectChanges();
    http.match((req) => req.url.endsWith('/summary')).forEach((req) => req.flush(MAP_SUMMARY));
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('renders the title and the loaded messages', () => {
    create();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent)
      .toContain('Cómo gestiono la ansiedad antes de dormir');
    expect(page.textContent).toContain('Primera línea.');
    expect(page.textContent).toContain('Respuesta amable.');
  });

  it('sharePost copies a permalink that names the page and the #post-N anchor', async () => {
    const component = create();
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, 'clipboard', { value: { writeText }, configurable: true });

    const target = component.thread()!.posts.items[0];
    component.sharePost(target);
    await Promise.resolve();

    expect(writeText).toHaveBeenCalledWith(
      window.location.origin + window.location.pathname + '?page=0#post-5');
  });

  it('quotePost fills the reply box with the quoted message and the mention', () => {
    const component = create();
    const target = component.thread()!.posts.items[0];

    component.quotePost(target);

    expect(component.replyBox())
      .toBe('> @nube_tinta escribió:\n> Primera línea.\n\n');
  });

  it('quotePost drops the quotes inside the quoted message and appends after a draft', () => {
    const component = create();
    const target = {
      ...component.thread()!.posts.items[0],
      content: '> @otra escribió:\n> algo antiguo\n\nMi respuesta real.\n\n\nSegunda idea.',
    };
    component.replyBox.set('Ya iba escribiendo esto.  ');

    component.quotePost(target);

    expect(component.replyBox()).toBe(
      'Ya iba escribiendo esto.\n\n> @nube_tinta escribió:\n> Mi respuesta real.\n> \n> Segunda idea.\n\n');
  });

  it('toggleWatch updates the state optimistically and confirms the response', () => {
    const component = create();
    component.toggleWatch();
    expect(component.thread()!.watching).toBe(true);

    http.expectOne('/api/threads/7/watch').flush({ watching: true });
    expect(component.thread()!.watching).toBe(true);
  });

  it('toggleWatch rolls back when the request fails', () => {
    const component = create();
    component.toggleWatch();
    expect(component.thread()!.watching).toBe(true);

    http.expectOne('/api/threads/7/watch').flush('fallo', { status: 500, statusText: 'Server Error' });
    expect(component.thread()!.watching).toBe(false);
  });

  it('opens the page named by ?page= instead of the first one', () => {
    route.snapshot.queryParamMap = convertToParamMap({ page: '2' });
    fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();

    http.expectOne('/api/threads/7?page=2&size=15').flush(detail());
    http.expectOne('/api/threads/7/similar?limit=5').flush([]);
    fixture.detectChanges();
    http.match((req) => req.url.endsWith('/summary')).forEach((req) => req.flush(MAP_SUMMARY));
    expect(fixture.componentInstance.currentPage()).toBe(2);
  });

  it('an anchor without a page asks the server where the message is and opens that page', () => {
    window.location.hash = '#post-abc-key';
    fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();

    // the thread is not requested until the page is known
    http.expectNone('/api/threads/7?page=0&size=15');
    http.expectOne('/api/posts/abc-key/location?size=15').flush({
      threadId: 7, threadKey: null, postId: 40, postKey: 'abc-key',
      page: 3, pageSize: 15, position: 47, quarantined: false,
    });
    http.expectOne('/api/threads/7?page=3&size=15').flush(detail());
    http.expectOne('/api/threads/7/similar?limit=5').flush([]);
    fixture.detectChanges();
    http.match((req) => req.url.endsWith('/summary')).forEach((req) => req.flush(MAP_SUMMARY));
    expect(fixture.componentInstance.currentPage()).toBe(3);
  });

  it('a link to a message that cannot be located still opens the thread from the start', () => {
    window.location.hash = '#post-gone';
    fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();

    http.expectOne('/api/posts/gone/location?size=15')
      .flush({ title: 'No encontrado' }, { status: 404, statusText: 'Not Found' });
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail());
    http.expectOne('/api/threads/7/similar?limit=5').flush([]);
    fixture.detectChanges();
    http.match((req) => req.url.endsWith('/summary')).forEach((req) => req.flush(MAP_SUMMARY));
    expect(fixture.componentInstance.currentPage()).toBe(0);
    expect(fixture.componentInstance.thread()?.id).toBe(7);
  });

  it('a permalink with both page and anchor trusts the page and skips the lookup', () => {
    route.snapshot.queryParamMap = convertToParamMap({ page: '1' });
    window.location.hash = '#post-5';
    fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();

    http.expectNone((request) => request.url.includes('/location'));
    http.expectOne('/api/threads/7?page=1&size=15').flush(detail());
    http.expectOne('/api/threads/7/similar?limit=5').flush([]);
    fixture.detectChanges();
    http.match((req) => req.url.endsWith('/summary')).forEach((req) => req.flush(MAP_SUMMARY));
    expect(fixture.componentInstance.currentPage()).toBe(1);
  });

  it('a notification for another page of this same thread opens the newer target and cancels an older lookup', () => {
    const events = new Subject<RouterEvent>();
    jest.spyOn(TestBed.inject(Router), 'events', 'get').mockReturnValue(events);
    const component = create();

    route.snapshot.fragment = 'post-older';
    events.next(new NavigationEnd(1, '/t/7#post-older', '/t/7#post-older'));
    const older = http.expectOne('/api/posts/older/location?size=15');
    route.snapshot.fragment = 'post-newer';
    events.next(new NavigationEnd(2, '/t/7#post-newer', '/t/7#post-newer'));
    expect(older.cancelled).toBe(true);
    http.expectOne('/api/posts/newer/location?size=15').flush({ page: 2 });
    http.expectOne('/api/threads/7?page=2&size=15').flush(detail());
    expect(component.currentPage()).toBe(2);
  });

  it('reopens the same notification and resolves numeric push anchors to the rendered public key', () => {
    const events = new Subject<RouterEvent>();
    jest.spyOn(TestBed.inject(Router), 'events', 'get').mockReturnValue(events);
    const component = create();
    const thread = component.thread()!;
    component.thread.set({ ...thread, posts: { ...thread.posts, items: [
      post(5, 'Primera línea.', { publicKey: 'clave-cinco' }), thread.posts.items[1],
    ] } });
    fixture.detectChanges();
    const target = document.getElementById('post-clave-cinco')!;
    target.scrollIntoView = jest.fn();
    jest.useFakeTimers();
    route.snapshot.fragment = 'post-5';
    events.next(new NavigationEnd(1, '/t/7#post-5', '/t/7#post-5'));
    jest.advanceTimersByTime(200);
    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
    events.next(new NavigationEnd(2, '/t/7#post-5', '/t/7#post-5'));
    jest.advanceTimersByTime(200);
    expect(target.scrollIntoView).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });

  it('jumpToPost scrolls to a message of this page, or loads the page that holds it first', () => {
    const component = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    jest.useFakeTimers();
    const onPage = document.getElementById('post-6')!;
    onPage.scrollIntoView = jest.fn();

    // On this page: the anchor goes to the address bar and the message is scrolled to.
    component.jumpToPost('6');
    http.expectNone('/api/posts/6/location');
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ fragment: 'post-6', replaceUrl: true }));
    jest.advanceTimersByTime(200);
    expect(onPage.scrollIntoView).toHaveBeenCalled();
    expect(onPage.classList.contains('post-highlight')).toBe(true);

    // Elsewhere: the API says which page, the page is loaded and the address names both.
    component.jumpToPost('k-99');
    http.expectOne('/api/posts/k-99/location?size=15').flush({ page: 3 });
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
      fragment: 'post-k-99', queryParams: { page: 3 }, replaceUrl: true,
    }));
    http.expectOne('/api/threads/7?page=3&size=15').flush(detail());
    expect(component.currentPage()).toBe(3);
    jest.useRealTimers();
  });

  it('goToPage writes the page in the address bar without an anchor and without history', () => {
    const component = create();
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    component.goToPage(2);
    http.expectOne('/api/threads/7?page=2&size=15').flush(detail());
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({
      queryParams: { page: 2 }, replaceUrl: true,
    }));

    component.goToPage(0);
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail());
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { page: null } }));
  });

  it('opens a thread linked by its public key: the reference goes to the API untouched', () => {
    const key = '0f7ab577-ddab-4642-850e-4f4c950ec56e';
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ThreadComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: {
          paramMap: of(convertToParamMap({ id: key })),
          snapshot: { paramMap: convertToParamMap({ id: key }), queryParamMap: convertToParamMap({}) },
        } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    localStorage.setItem('serenity.draft.reply.7', 'Borrador guardado por id numérico');
    fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();

    http.expectOne(`/api/threads/${key}?page=0&size=15`).flush(detail());
    http.expectOne(`/api/threads/${key}/similar?limit=5`).flush([]);
    fixture.detectChanges();
    http.match((req) => req.url.endsWith('/summary')).forEach((req) => req.flush(MAP_SUMMARY));
    fixture.detectChanges();

    const component = fixture.componentInstance;
    expect(component.thread()?.id).toBe(7);
    // The draft is still found: it is keyed by the numeric id the API returned.
    expect(component.replyBox()).toBe('Borrador guardado por id numérico');
    localStorage.removeItem('serenity.draft.reply.7');
  });

  it('restores a saved reply draft when loading the thread', () => {
    localStorage.setItem('serenity.draft.reply.7', 'Borrador a medio escribir');
    const component = create();

    expect(component.replyBox()).toBe('Borrador a medio escribir');
    localStorage.removeItem('serenity.draft.reply.7');
  });
});
