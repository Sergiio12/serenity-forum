import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { MemberCard, Page, Post, ThreadDetail } from '../../core/models/api.models';
import { ThreadComponent } from './thread.component';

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

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ThreadComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: {
          paramMap: of(convertToParamMap({ id: '7' })),
          snapshot: { paramMap: convertToParamMap({ id: '7' }) },
        } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const create = (): ThreadComponent => {
    fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail());
    http.expectOne('/api/threads/7/similar?limit=5').flush([]);
    http.expectOne('/api/prefixes').flush([]);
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

  it('sharePost copies a permalink with the #post-N anchor', async () => {
    const component = create();
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, 'clipboard', { value: { writeText }, configurable: true });

    const target = component.thread()!.posts.items[0];
    component.sharePost(target);
    await Promise.resolve();

    expect(writeText).toHaveBeenCalledWith(window.location.origin + window.location.pathname + '#post-5');
  });

  it('quotePost fills the reply box with the quoted message and the mention', () => {
    const component = create();
    const target = component.thread()!.posts.items[0];

    component.quotePost(target);

    expect(component.replyBox())
      .toBe('> @nube_tinta escribió:\n> Primera línea.\n\n');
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

  it('restores a saved reply draft when loading the thread', () => {
    localStorage.setItem('serenity.draft.reply.7', 'Borrador a medio escribir');
    const component = create();

    expect(component.replyBox()).toBe('Borrador a medio escribir');
    localStorage.removeItem('serenity.draft.reply.7');
  });
});
