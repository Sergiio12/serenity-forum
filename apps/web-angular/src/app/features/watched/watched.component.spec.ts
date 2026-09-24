import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { MemberCard, WatchedThread } from '../../core/models/api.models';
import { WatchedComponent } from './watched.component';

const AUTHOR: MemberCard = {
  username: 'nube_tinta',
  role: 'MEMBER',
  title: '',
  trophyPoints: 0,
  postCount: 0,
  likesReceived: 0,
  staff: false,
  online: false,
  createdAt: '2026-01-01T00:00:00Z',
  banned: false,
  mutedUntil: null,
  lastSeenAt: null,
};

function entry(id: number, title: string): WatchedThread {
  return {
    thread: {
      id,
      title,
      sticky: false,
      locked: false,
      replyCount: 0,
      viewCount: 0,
      createdAt: '2026-09-01T10:00:00Z',
      lastPostAt: '2026-09-10T10:00:00Z',
      solved: false,
      author: AUTHOR,
      categorySlug: 'apoyo',
      categoryName: 'Apoyo mutuo',
      prefix: null,
      tags: [],
    },
    hasNewActivity: false,
    watchingSince: '2026-09-01T10:30:00Z',
  };
}

describe('WatchedComponent unwatch', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WatchedComponent, HttpClientTestingModule],
      providers: [provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const create = (): WatchedComponent => {
    const fixture = TestBed.createComponent(WatchedComponent);
    fixture.detectChanges();
    http.expectOne('/api/watched?page=0&size=15').flush({
      items: [entry(1, 'Primer hilo'), entry(2, 'Segundo hilo')],
      page: 0,
      size: 15,
      totalElements: 2,
      totalPages: 1,
    });
    http.expectOne('/api/tags/watched').flush([
      { slug: 'ansiedad', title: 'ansiedad', useCount: 3, since: '2026-09-01T10:00:00Z' },
      { slug: 'sueno', title: 'sueño', useCount: 1, since: '2026-09-02T10:00:00Z' },
    ]);
    return fixture.componentInstance;
  };

  it('lists the watched tags and drops one at once when unwatched, restoring it on failure', () => {
    const component = create();
    expect(component.tags()!.map((tag) => tag.slug)).toEqual(['ansiedad', 'sueno']);

    component.unwatchTag(component.tags()![0]);
    expect(component.tags()!.map((tag) => tag.slug)).toEqual(['sueno']);
    http.expectOne({ method: 'DELETE', url: '/api/tags/ansiedad/watch' }).flush({ watching: false, watchers: 0 });

    component.unwatchTag(component.tags()![0]);
    expect(component.tags()).toEqual([]);
    http.expectOne({ method: 'DELETE', url: '/api/tags/sueno/watch' })
      .flush({ title: 'fallo' }, { status: 500, statusText: 'Server Error' });
    expect(component.tags()!.map((tag) => tag.slug)).toEqual(['sueno']);
  });

  it('drops the thread from the list as soon as unwatch is requested', () => {
    const component = create();
    const first = component.watched().items[0];
    component.unwatch(first);

    expect(component.watched().items.map((item) => item.thread.id)).toEqual([2]);
    expect(component.watched().totalElements).toBe(1);

    http.expectOne('/api/threads/1/watch').flush({ watching: false });
    expect(component.watched().items.map((item) => item.thread.id)).toEqual([2]);
  });

  it('restores the thread at its original position when the request fails', () => {
    const component = create();
    const first = component.watched().items[0];
    component.unwatch(first);

    http.expectOne('/api/threads/1/watch').flush('fallo', { status: 500, statusText: 'Server Error' });

    expect(component.watched().items.map((item) => item.thread.id)).toEqual([1, 2]);
    expect(component.watched().totalElements).toBe(2);
  });

  it('re-appends a restored thread after other rows were removed meanwhile', () => {
    const component = create();
    const [first, second] = component.watched().items;

    component.unwatch(first);
    component.unwatch(second);
    http.expectOne('/api/threads/2/watch').flush({ watching: false });
    http.expectOne('/api/threads/1/watch').flush('fallo', { status: 500, statusText: 'Server Error' });

    expect(component.watched().items.map((item) => item.thread.id)).toEqual([1]);
    expect(component.watched().totalElements).toBe(1);
  });

  it('pages the list and steps back to the real last page when asked past it', () => {
    const fixture = TestBed.createComponent(WatchedComponent);
    fixture.detectChanges();
    http.expectOne('/api/tags/watched').flush([]);
    window.scrollTo = jest.fn();
    http.expectOne('/api/watched?page=0&size=15').flush({
      items: [entry(1, 'Primer hilo')], page: 0, size: 15, totalElements: 16, totalPages: 2,
    });
    const component = fixture.componentInstance;
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.pagination-bar')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('16 hilos vigilados');

    component.goToPage(4);
    http.expectOne('/api/watched?page=4&size=15').flush({ items: [], page: 4, size: 15, totalElements: 16, totalPages: 2 });
    http.expectOne('/api/watched?page=1&size=15').flush({
      items: [entry(16, 'El decimosexto')], page: 1, size: 15, totalElements: 16, totalPages: 2,
    });
    expect(component.currentPage()).toBe(1);
    expect(component.watched().items.map((item) => item.thread.id)).toEqual([16]);
  });

  it('the NEW badge and the last-activity time jump to the newest message', () => {
    const fixture = TestBed.createComponent(WatchedComponent);
    fixture.detectChanges();
    http.expectOne('/api/tags/watched').flush([]);
    const fresh = entry(1, 'Con novedades');
    fresh.hasNewActivity = true;
    fresh.thread = { ...fresh.thread, publicKey: 'k1', replyCount: 4, lastPostAuthorUsername: 'piano_y_lluvia', lastPostKey: 'p4' };
    const quiet = entry(2, 'Sin respuestas');
    http.expectOne('/api/watched?page=0&size=15')
      .flush({ items: [fresh, quiet], page: 0, size: 15, totalElements: 2, totalPages: 1 });
    fixture.detectChanges();

    const rows = Array.from(fixture.nativeElement.querySelectorAll('.watch-row')) as HTMLElement[];
    expect(rows[0].classList.contains('unread')).toBe(true);
    const badge = rows[0].querySelector('a.new-badge') as HTMLAnchorElement;
    expect(badge.textContent).toBe('NUEVO');
    expect(badge.getAttribute('href')).toBe('/t/k1#post-p4');
    expect(rows[0].textContent).toContain('4 respuestas');
    expect(rows[0].textContent).toContain('último de piano_y_lluvia');
    expect((rows[0].querySelector('a.last-when') as HTMLAnchorElement).title).toBe('Ir a lo nuevo');

    expect(rows[1].querySelector('.new-badge')).toBeNull();
    expect(rows[1].textContent).toContain('0 respuestas');
    expect(rows[1].querySelector('a.last-when')).toBeNull();
  });

  it('flags a failed load and recovers when retrying', () => {
    const fixture = TestBed.createComponent(WatchedComponent);
    fixture.detectChanges();
    http.expectOne('/api/tags/watched').flush([]);
    http.expectOne('/api/watched?page=0&size=15').flush('fallo', { status: 500, statusText: 'Server Error' });

    const component = fixture.componentInstance;
    expect(component.failed()).toBe(true);
    expect(component.loading()).toBe(false);

    component.load();
    expect(component.failed()).toBe(false);
    expect(component.loading()).toBe(true);

    http.expectOne('/api/watched?page=0&size=15')
      .flush({ items: [entry(7, 'Hilo recuperado')], page: 0, size: 15, totalElements: 1, totalPages: 1 });
    expect(component.failed()).toBe(false);
    expect(component.loading()).toBe(false);
    expect(component.watched().items.map((item) => item.thread.id)).toEqual([7]);
  });
});
