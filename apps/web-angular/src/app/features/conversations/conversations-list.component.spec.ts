import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ConversationsListComponent } from './conversations-list.component';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ConversationSummary, MemberCard, Page } from '../../core/models/api.models';

const buildCard = (over: Partial<MemberCard> = {}): MemberCard => ({
  username: 'sergio',
  role: 'MEMBER',
  title: 'Miembro',
  trophyPoints: 10,
  postCount: 5,
  likesReceived: 2,
  staff: false,
  online: false,
  createdAt: '2026-01-01T10:00:00Z',
  banned: false,
  ...over,
});

const buildConversation = (id: number, over: Partial<ConversationSummary> = {}): ConversationSummary => ({
  id,
  title: 'Plan de ánimo ' + id,
  createdBy: buildCard({ username: 'Eva', title: 'Equipo', staff: true, role: 'STAFF' }),
  participants: [buildCard({ username: 'Eva' }), buildCard({ username: 'sergio' })],
  lastMessage: { authorUsername: 'Eva', excerpt: 'mañana revisamos el plan', at: '2026-09-14T20:00:00Z' },
  unread: 2,
  createdAt: '2026-09-12T09:00:00Z',
  ...over,
});

describe('ConversationsListComponent — bandeja de entrada', () => {
  let fixture: ComponentFixture<ConversationsListComponent>;
  let response: ConversationSummary[] | { fail: true };
  let loads: number;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [ConversationsListComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { user: () => buildCard() } },
        {
          provide: ForumApi,
          useValue: {
            conversations: () => {
              loads += 1;
              return 'fail' in response
                ? throwError(() => new Error('500'))
                : of({ items: response, page: 0, size: 20, totalElements: response.length, totalPages: 1 } as Page<ConversationSummary>);
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(ConversationsListComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    response = [buildConversation(1), buildConversation(2, { unread: 0, lastMessage: null })];
    loads = 0;
  });

  it('pinta las filas con no leídos resaltados y previsualización', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;
    const rows = Array.from(el.querySelectorAll('.conversation-row'));

    expect(rows).toHaveLength(2);
    expect(rows[0].classList.contains('unread')).toBe(true);
    expect(rows[1].classList.contains('unread')).toBe(false);
    expect(rows[0].textContent).toContain('Eva: mañana revisamos el plan');
  });

  it('los participantes de la fila excluyen a la persona que lee', () => {
    const component = setup();
    const conversation = buildConversation(9, {
      participants: [buildCard({ username: 'Eva' }), buildCard({ username: 'sergio' }), buildCard({ username: 'Alba' })],
    });

    expect(component.othersOf(conversation).map((member) => member.username)).toEqual(['Eva', 'Alba']);
  });

  it('una conversación vacía ofrece el texto de reserva', () => {
    const component = setup();
    expect(component.previewOf(buildConversation(3, { lastMessage: null }))).toBe('Sin mensajes todavía.');
    expect(component.previewOf(buildConversation(4))).toContain('Eva:');
  });

  it('la bandeja vacía invita a buscar compañía', () => {
    response = [];
    setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.empty-state')!.textContent).toContain('Aún no tienes conversaciones');
    expect(el.querySelector('.conversation-row')).toBeNull();
  });

  it('el fallo cae en estado de error y Reintentar recarga', () => {
    response = { fail: true };
    const component = setup();
    fixture.detectChanges();

    expect(component.failed()).toBe(true);
    expect(fixture.nativeElement.querySelector('.empty-state')!.textContent)
      .toContain('No pudimos cargar tus conversaciones');

    response = [buildConversation(5)];
    fixture.nativeElement.querySelector<HTMLButtonElement>('.empty-state button')!.click();
    fixture.detectChanges();

    expect(loads).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('.conversation-row')).toHaveLength(1);
  });
});
