import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { BookmarksComponent } from './bookmarks.component';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { Bookmark, MemberCard, ThreadListItem } from '../../core/models/api.models';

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

const buildThread = (id: number, title: string): ThreadListItem => ({
  id,
  title,
  sticky: false,
  locked: false,
  replyCount: 3,
  viewCount: 40,
  createdAt: '2026-09-10T21:00:00Z',
  lastPostAt: '2026-09-14T22:00:00Z',
  solved: false,
  author: buildCard(),
  categorySlug: 'desahogo',
  categoryName: 'Desahogo',
  prefix: null,
  tags: [],
});

const buildBookmark = (id: number, title: string): Bookmark => ({
  savedAt: '2026-09-13T10:00:00Z',
  thread: buildThread(id, title),
});

describe('BookmarksComponent — marcadores guardados', () => {
  let fixture: ComponentFixture<BookmarksComponent>;
  let listResponse: Bookmark[] | { fail: true };
  let toggleCalls: number[];
  let toggleFails: boolean;
  let toasts: string[];

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [BookmarksComponent],
      providers: [
        provideRouter([]),
        {
          provide: ForumApi,
          useValue: {
            bookmarks: () => 'fail' in listResponse
              ? throwError(() => new Error('500'))
              : of({ items: listResponse, page: 0, size: 20, totalElements: listResponse.length, totalPages: 1 }),
            toggleBookmark: (threadId: number) => {
              toggleCalls.push(threadId);
              return toggleFails ? throwError(() => new Error('500')) : of({ bookmarked: false });
            },
          },
        },
        { provide: FeedbackService, useValue: { error: (message: string) => toasts.push('error: ' + message) } },
      ],
    });
    fixture = TestBed.createComponent(BookmarksComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    listResponse = [buildBookmark(7, 'Técnicas para dormir'), buildBookmark(11, 'Mi diario de hábitos')];
    toggleCalls = [];
    toggleFails = false;
    toasts = [];
  });

  it('pinta la lista de hilos guardados', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).toContain('Técnicas para dormir');
    expect(el.textContent).toContain('Mi diario de hábitos');
  });

  it('quitar un marcador saca la fila en caliente sin recargar', () => {
    const component = setup();
    component.remove(buildBookmark(7, 'Técnicas para dormir'));
    fixture.detectChanges();

    expect(toggleCalls).toEqual([7]);
    expect(component.bookmarks().map((entry) => entry.thread.id)).toEqual([11]);
    expect(fixture.nativeElement.textContent).not.toContain('Técnicas para dormir');
  });

  it('un fallo al quitar mantiene la fila y avisa', () => {
    toggleFails = true;
    const component = setup();
    component.remove(buildBookmark(7, 'Técnicas para dormir'));

    expect(component.bookmarks()).toHaveLength(2);
    expect(toasts).toEqual(['error: No se pudo quitar el marcador.']);
  });

  it('el fallo de carga entra en estado de error y Reintentar funciona', () => {
    listResponse = { fail: true };
    const component = setup();
    fixture.detectChanges();

    expect(component.failed()).toBe(true);
    listResponse = [buildBookmark(9, 'Hilo recuperado')];
    component.reload();
    fixture.detectChanges();

    expect(component.failed()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Hilo recuperado');
  });
});
