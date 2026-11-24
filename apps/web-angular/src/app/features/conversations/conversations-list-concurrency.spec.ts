import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';

import { ConversationsListComponent } from './conversations-list.component';
import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { ConversationSummary, MemberCard, Page } from '../../core/models/api.models';

const member: MemberCard = {
  username: 'sergio', role: 'MEMBER', title: 'Miembro', trophyPoints: 0, postCount: 0,
  likesReceived: 0, staff: false, online: false, createdAt: '2026-01-01T00:00:00Z', banned: false,
};
const row = (id: number): ConversationSummary => ({
  id, title: `Conversación ${id}`, createdBy: member, participants: [member], lastMessage: null,
  unread: 1, createdAt: '2026-01-01T00:00:00Z',
});
const page = (number: number, totalPages: number, items: ConversationSummary[] = [row(number + 1)]): Page<ConversationSummary> => ({
  items, page: number, size: 20, totalElements: items.length, totalPages,
});

describe('Bandeja de entrada — carga concurrente', () => {
  let fixture: ComponentFixture<ConversationsListComponent>;
  let component: ConversationsListComponent;
  let requests: Array<{ number: number; response: Subject<Page<ConversationSummary>> }>;

  beforeEach(() => {
    requests = [];
    window.scrollTo = jest.fn();
    TestBed.configureTestingModule({
      imports: [ConversationsListComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { user: () => member } },
        { provide: ForumApi, useValue: { conversations: (number: number) => {
          const response = new Subject<Page<ConversationSummary>>();
          requests.push({ number, response });
          return response;
        } } },
      ],
    });
    fixture = TestBed.createComponent(ConversationsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('cancela páginas anteriores y no sustituye la última con una respuesta tardía', () => {
    requests[0].response.next(page(0, 3));
    component.goToPage(1);
    component.goToPage(2);
    expect(requests[1].response.observed).toBe(false);
    requests[2].response.next(page(2, 3));
    requests[1].response.next(page(1, 3));
    fixture.detectChanges();
    expect(component.currentPage()).toBe(2);
    expect(component.conversations()[0].title).toBe('Conversación 3');
    expect(fixture.nativeElement.querySelector('.subtitle').textContent).toContain('en esta página');
  });

  it('reintenta la página fallida sin volver a la primera', () => {
    requests[0].response.next(page(0, 3));
    component.goToPage(2);
    requests[1].response.error({ status: 503 });
    fixture.detectChanges();
    expect(component.failed()).toBe(true);
    expect(fixture.nativeElement.querySelector('.subtitle').textContent).not.toContain('mensajes nuevos');
    fixture.nativeElement.querySelector('app-load-error button').click();
    expect(requests[2].number).toBe(2);
    requests[2].response.next(page(2, 3));
    expect(component.failed()).toBe(false);
    expect(component.conversations()[0].id).toBe(3);
  });

  it('si la última página desaparece, vuelve a la última existente en vez de mostrar una bandeja vacía', () => {
    requests[0].response.next(page(0, 3));
    component.goToPage(2);
    requests[1].response.next(page(2, 2, []));
    expect(component.currentPage()).toBe(1);
    expect(requests[2].number).toBe(1);
    requests[2].response.next(page(1, 2));
    expect(component.conversations()[0].id).toBe(2);
    expect(component.loading()).toBe(false);
  });

  it('deja de escuchar al salir de la bandeja', () => {
    expect(requests[0].response.observed).toBe(true);
    fixture.destroy();
    expect(requests[0].response.observed).toBe(false);
  });
});
