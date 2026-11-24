import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { ConversationDetailComponent } from './conversation-detail.component';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ConversationDetail, ConversationMessage, MemberCard } from '../../core/models/api.models';
import { NotificationStore } from '../../core/notification-store';
import { NotificationStreamService } from '../../core/notification-stream.service';

const buildCard = (over: Partial<MemberCard> = {}): MemberCard => ({
  username: 'sergio',
  role: 'MEMBER',
  title: 'Miembro',
  trophyPoints: 10,
  postCount: 5,
  likesReceived: 2,
  staff: false,
  online: true,
  createdAt: '2026-01-01T10:00:00Z',
  banned: false,
  ...over,
});

const buildMessage = (id: number, author: string, body: string): ConversationMessage => ({
  id,
  author: buildCard({ username: author }),
  body,
  createdAt: '2026-09-14T10:00:00Z',
});

const buildConversation = (over: Partial<ConversationDetail> = {}): ConversationDetail => ({
  id: 7,
  title: 'Plan de ánimo para el mes',
  createdBy: buildCard({ username: 'Eva' }),
  participants: [buildCard({ username: 'Eva' }), buildCard({ username: 'sergio' })],
  messages: [buildMessage(1, 'Eva', 'Hola, ¿qué tal?'), buildMessage(2, 'sergio', 'Mejor, gracias.')],
  messageCount: 2,
  createdAt: '2026-09-14T09:00:00Z',
  ...over,
});

describe('ConversationDetailComponent — lectura y respuesta', () => {
  let fixture: ComponentFixture<ConversationDetailComponent>;
  let conversationResponse: ConversationDetail | { error: true };
  let conversationCalls: number;
  let readCalls: number[];
  let badgeRefreshes: number;
  let replyCalls: Array<{ id: number; body: string }>;
  let leaveCalls: number[];
  let confirmAnswer: boolean;
  let confirmTitles: string[];
  let toasts: string[];
  let replyFails: boolean;
  let routeRef: string;
  let conversationRefs: Array<number | string>;
  let liveEvents: Subject<'notification' | 'refresh'>;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [ConversationDetailComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ id: routeRef })) },
        },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: () => true, user: () => buildCard(), sessionEpoch: () => 0, token: () => 'test-session' },
        },
        {
          provide: ForumApi,
          useValue: {
            conversation: (ref: number | string) => {
              conversationCalls += 1;
              conversationRefs.push(ref);
              return conversationResponse === (undefined as never) || (conversationResponse as { error?: boolean }).error
                ? throwError(() => ({ status: 404 }))
                : of(conversationResponse);
            },
            markConversationRead: (id: number) => {
              readCalls.push(id);
              return of(undefined);
            },
            replyConversation: (id: number, body: string) => {
              replyCalls.push({ id, body });
              return replyFails
                ? throwError(() => new Error('500'))
                : of(buildMessage(3, 'sergio', body));
            },
            leaveConversation: (id: number) => {
              leaveCalls.push(id);
              return of(undefined);
            },
          },
        },
        {
          provide: ConfirmService,
          useValue: {
            confirm: async (options: { title: string }) => {
              confirmTitles.push(options.title);
              return confirmAnswer;
            },
            current: () => null,
            settle: () => undefined,
          },
        },
        {
          provide: FeedbackService,
          useValue: {
            error: (message: string) => toasts.push('error: ' + message),
            info: (message: string) => toasts.push('info: ' + message),
            success: (message: string) => toasts.push('success: ' + message),
          },
        },
        { provide: NotificationStreamService, useValue: { events: liveEvents } },
        { provide: NotificationStore, useValue: { refreshConversations: () => { badgeRefreshes += 1; } } },
      ],
    });
    fixture = TestBed.createComponent(ConversationDetailComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    conversationResponse = buildConversation();
    conversationCalls = 0;
    readCalls = [];
    badgeRefreshes = 0;
    replyCalls = [];
    leaveCalls = [];
    confirmAnswer = true;
    confirmTitles = [];
    toasts = [];
    replyFails = false;
    routeRef = '7';
    conversationRefs = [];
    liveEvents = new Subject();
  });

  it('pinta título y mensajes y marca la conversación como leída', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.conversation-head h1')!.textContent).toContain('Plan de ánimo para el mes');
    expect(el.querySelectorAll('.bubble-row').length).toBe(2);
    expect(readCalls).toEqual([7]);
    expect(badgeRefreshes).toBe(1); // la insignia «Mensajes» baja al abrir, sin esperar al sondeo
    expect(el.querySelector('.older-note')).toBeNull(); // la historia entera está en pantalla
  });

  it('pinta los mensajes con el formato del editor, escapando el HTML ajeno', () => {
    conversationResponse = buildConversation({
      messages: [buildMessage(1, 'Eva', 'Un **abrazo** y <b>nada</b> de HTML crudo')],
      messageCount: 1,
    });
    setup();
    const body = (fixture.nativeElement as HTMLElement).querySelector('.bubble .body')!;

    expect(body.querySelector('strong')!.textContent).toBe('abrazo');
    expect(body.querySelector('b')).toBeNull();
    expect(body.textContent).toContain('<b>nada</b>');
  });

  it('una historia recortada dice cuántos mensajes más antiguos no se muestran', () => {
    conversationResponse = buildConversation({ messageCount: 240 });
    const component = setup();

    expect(component.hiddenOlder).toBe(238);
    expect((fixture.nativeElement as HTMLElement).querySelector('.older-note')!.textContent)
      .toContain('Se muestran los 2 mensajes más recientes de 240');
  });

  it('un aviso en vivo trae los mensajes nuevos sin recargar; sin novedades no toca nada', () => {
    const component = setup();
    const shown = component.conversation();

    liveEvents.next('refresh'); // no es un aviso: se ignora
    expect(conversationCalls).toBe(1);

    liveEvents.next('notification'); // misma longitud: la vista no cambia de objeto
    expect(conversationCalls).toBe(2);
    expect(component.conversation()).toBe(shown);
    expect(readCalls).toEqual([7]);

    conversationResponse = buildConversation({
      messages: [...buildConversation().messages, buildMessage(3, 'Eva', '¿Sigues ahí?')],
      messageCount: 3,
    });
    liveEvents.next('notification');
    fixture.detectChanges();
    expect(component.conversation()!.messages).toHaveLength(3);
    expect(readCalls).toEqual([7, 7]); // lo nuevo queda leído al verse
    expect(badgeRefreshes).toBe(2);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.bubble-row')).toHaveLength(3);
  });

  it('un mensaje por encima del límite no se envía y el contador lo dice', () => {
    const component = setup();
    component.replyBody.set('a'.repeat(5001));
    fixture.detectChanges();

    expect(component.overLimit).toBe(true);
    component.send();
    expect(replyCalls).toEqual([]);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.composer-foot .hint')!.textContent).toContain('demasiado largo');
    expect(el.querySelector<HTMLButtonElement>('.composer-foot .btn-primary')!.disabled).toBe(true);
  });

  it('abre la conversación enlazada por su clave pública y marca leída por su id numérico', () => {
    routeRef = '3c2c1b7e-5a1d-4b8f-9d2e-0a1b2c3d4e5f';
    const component = setup();

    expect(component.notFound()).toBe(false);
    expect(conversationRefs).toEqual(['3c2c1b7e-5a1d-4b8f-9d2e-0a1b2c3d4e5f']);
    expect(readCalls).toEqual([7]);
  });

  it('muestra el estado de no encontrada cuando la API responde 404', () => {
    conversationResponse = { error: true };
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(component.notFound()).toBe(true);
    expect(el.querySelector('.empty-state')!.textContent).toContain('Conversación no encontrada');
    // The page keeps its place in the site: breadcrumb back to the inbox.
    expect(el.querySelector('app-breadcrumbs a[href="/mensajes"]')).not.toBeNull();
  });

  it('quien abandonó la conversación lee la historia pero ya no puede responder', () => {
    conversationResponse = buildConversation({ participants: [buildCard({ username: 'Eva' })] });
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(component.hasLeft).toBe(true);
    expect(el.querySelector('.composer')).toBeNull();
    expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent!.includes('Abandonar'))).toBe(false);
  });

  it('envía añadiendo el mensaje confirmado sin recargar la conversación', () => {
    const component = setup();
    component.replyBody.set('   Me apunto al plan.   ');
    component.send();
    fixture.detectChanges();

    expect(replyCalls).toEqual([{ id: 7, body: 'Me apunto al plan.' }]);
    expect(component.conversation()!.messages.length).toBe(3);
    expect(component.conversation()!.messageCount).toBe(3);
    expect(component.conversation()!.messages[2].author.username).toBe('sergio');
    expect(component.replyBody()).toBe('');
    expect(component.sending()).toBe(false);
    expect(conversationCalls).toBe(1);
  });

  it('no dispara la petición con el redactor vacío', () => {
    const component = setup();
    component.replyBody.set('   ');
    component.send();
    expect(replyCalls).toEqual([]);
  });

  it('confirma el abandono y recarga con el espectador fuera de participantes', async () => {
    const component = setup();

    // Al confirmar, el servidor ya devuelve la conversación sin sergio.
    conversationResponse = buildConversation({ participants: [buildCard({ username: 'Eva' })] });
    await component.leave();

    expect(confirmTitles).toEqual(['Abandonar conversación']);
    expect(leaveCalls).toEqual([7]);
    expect(conversationCalls).toBe(2);
    expect(component.hasLeft).toBe(true);
    expect(toasts).toEqual(['info: Has abandonado la conversación: ya no recibirás sus mensajes.']);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.composer')).toBeNull();
  });

  it('cancelar el abandono no toca el servidor', async () => {
    confirmAnswer = false;
    const component = setup();
    await component.leave();

    expect(leaveCalls).toEqual([]);
    expect(conversationCalls).toBe(1);
  });

  it('un fallo al enviar deja el texto intacto, desbloquea y avisa del error', () => {
    const component = setup();
    replyFails = true;
    component.replyBody.set('mensaje que no llega');
    component.send();
    fixture.detectChanges();

    expect(replyCalls).toEqual([{ id: 7, body: 'mensaje que no llega' }]);
    expect(component.sending()).toBe(false);
    expect(component.replyBody()).toBe('mensaje que no llega');
    expect(component.conversation()!.messages.length).toBe(2);
    expect(toasts).toEqual(['error: No se pudo enviar el mensaje. Comprueba tu sesión y vuelve a intentarlo.']);
  });
});
