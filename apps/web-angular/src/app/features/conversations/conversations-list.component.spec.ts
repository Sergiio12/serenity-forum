import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ConversationsListComponent } from './conversations-list.component';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ConversationSummary, MemberCard, Page } from '../../core/models/api.models';
import { I18nService } from '../../core/i18n/i18n.service';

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
  let pageCalls: Array<{ page: number; size: number }>;
  let totalPages: number;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [ConversationsListComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { user: () => buildCard() } },
        {
          provide: ForumApi,
          useValue: {
            conversations: (page = 0, size = 20) => {
              loads += 1;
              pageCalls.push({ page, size });
              return 'fail' in response
                ? throwError(() => new Error('500'))
                : of({ items: response, page, size, totalElements: response.length, totalPages } as Page<ConversationSummary>);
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
    pageCalls = [];
    totalPages = 1;
    window.scrollTo = jest.fn();
  });

  it('pinta las filas con no leídos resaltados y previsualización', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;
    const rows = Array.from(el.querySelectorAll('.conversation-row'));

    expect(rows).toHaveLength(2);
    expect(rows[0].classList.contains('unread')).toBe(true);
    expect(rows[1].classList.contains('unread')).toBe(false);
    expect(rows[0].textContent).toContain('mañana revisamos el plan');
    expect(rows[0].querySelector('.with')!.textContent!.trim()).toBe('Eva'); // con quién, sin la persona que lee
    expect(rows[0].getAttribute('aria-label')).toBeNull(); // el enlace también anuncia participantes y extracto
    expect(rows[0].querySelector('.unread-badge .visually-hidden')!.textContent).toContain('2 mensajes sin leer');
    expect(el.querySelector('.page-head .subtitle')!.textContent).toContain('Una conversación con mensajes nuevos');
    expect(el.querySelector('app-pagination')).toBeNull(); // una sola página: sin paginador
  });

  it('en inglés la bandeja traduce el subtítulo, la fila sin mensajes y el prefijo «Tú:» (B-44)', async () => {
    setup();
    const i18n = TestBed.inject(I18nService);
    await i18n.set('en');
    try {
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.page-head .subtitle')!.textContent).toContain('One conversation with new messages.');
      expect(el.textContent).toContain('No messages yet.');
      expect(el.querySelector('.unread-badge .visually-hidden')!.textContent).toContain('2 unread messages');
      expect(fixture.componentInstance.previewOf(buildConversation(5, {
        lastMessage: { authorUsername: 'sergio', excerpt: 'vale, gracias', at: '2026-10-01T10:00:00Z' },
      }))).toBe('You: vale, gracias');
    } finally {
      i18n.set('es');
    }
  });

  it('una bandeja larga pagina de 20 en 20 y volver a pedir sube al principio', () => {
    totalPages = 3;
    const component = setup();
    expect(pageCalls).toEqual([{ page: 0, size: 20 }]);
    expect(fixture.nativeElement.querySelector('app-pagination')).not.toBeNull();

    component.goToPage(2);
    expect(pageCalls.at(-1)).toEqual({ page: 2, size: 20 });
    expect(window.scrollTo).toHaveBeenCalled();
  });

  it('los participantes de la fila excluyen a la persona que lee', () => {
    const component = setup();
    const conversation = buildConversation(9, {
      participants: [buildCard({ username: 'Eva' }), buildCard({ username: 'sergio' }), buildCard({ username: 'Alba' })],
    });

    expect(component.othersOf(conversation).map((member) => member.username)).toEqual(['Eva', 'Alba']);
  });

  it('resume los avatares de un grupo sin perder los nombres de sus participantes', () => {
    response = [buildConversation(7, {
      participants: [buildCard({ username: 'sergio' }), buildCard({ username: 'Eva' }),
        buildCard({ username: 'Alba' }), buildCard({ username: 'Luis' })],
    })];
    setup();
    const row = fixture.nativeElement.querySelector('.conversation-row') as HTMLElement;

    expect(row.querySelectorAll('.conversation-avatars app-avatar')).toHaveLength(2);
    expect(row.querySelector('.avatar-more')!.textContent).toContain('+1');
    expect(row.querySelector('.with')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('Eva, Alba, Luis');
  });

  it('una conversación vacía ofrece el texto de reserva', () => {
    const component = setup();
    expect(component.previewOf(buildConversation(3, { lastMessage: null }))).toBe('Sin mensajes todavía.');
  });

  it('el extracto sigue la convención de bandeja: sin prefijo a solas, «Tú:» si es mío, autor en grupo', () => {
    const component = setup();
    const at = '2026-09-14T20:00:00Z';
    expect(component.previewOf(buildConversation(4))).toBe('mañana revisamos el plan');
    expect(component.previewOf(buildConversation(5, {
      lastMessage: { authorUsername: 'sergio', excerpt: 'vale, gracias', at },
    }))).toBe('Tú: vale, gracias');
    expect(component.previewOf(buildConversation(6, {
      participants: [buildCard({ username: 'Eva' }), buildCard({ username: 'Luis' }), buildCard({ username: 'sergio' })],
    }))).toBe('Eva: mañana revisamos el plan');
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
