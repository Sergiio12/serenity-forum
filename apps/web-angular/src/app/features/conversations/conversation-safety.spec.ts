import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of } from 'rxjs';

import { ConversationDetailComponent } from './conversation-detail.component';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ConversationDetail, ConversationHistory, ConversationMessage, MemberCard } from '../../core/models/api.models';
import { NotificationStore } from '../../core/notification-store';
import { NotificationStreamService } from '../../core/notification-stream.service';

const card = (username: string): MemberCard => ({
  username, role: 'MEMBER', title: 'Miembro', trophyPoints: 0, postCount: 0, likesReceived: 0,
  staff: false, online: false, createdAt: '2026-01-01T10:00:00Z', banned: false,
});
const message = (id: number, body = `Mensaje ${id}`): ConversationMessage => ({
  id, body, author: card('Eva'), createdAt: '2026-09-14T10:00:00Z',
});
const conversation = (id: number, messages: ConversationMessage[] = [message(1), message(2)], count = messages.length): ConversationDetail => ({
  id, publicKey: `clave-${id}`, title: `Conversación ${id}`, createdBy: card('Eva'),
  participants: [card('Eva'), card('sergio')], messages, messageCount: count, createdAt: '2026-09-14T09:00:00Z',
});

describe('Conversaciones privadas — navegación y peticiones concurrentes', () => {
  let fixture: ComponentFixture<ConversationDetailComponent>;
  let component: ConversationDetailComponent;
  let params: BehaviorSubject<ParamMap>;
  let events: Subject<'notification' | 'refresh'>;
  let loads: Array<{ ref: number | string; response: Subject<ConversationDetail> }>;
  let older: Array<{ id: number | string; before: number; response: Subject<ConversationHistory> }>;
  let replies: Array<{ id: number; body: string; response: Subject<ConversationMessage> }>;
  let leaves: Array<{ id: number; response: Subject<void> }>;
  let reads: number[];
  let toasts: string[];
  let confirm: ConfirmService;
  let epoch: WritableSignal<number>;
  let token: WritableSignal<string | null>;

  beforeEach(() => {
    epoch = signal(0);
    token = signal<string | null>('test-session');
    params = new BehaviorSubject(convertToParamMap({ id: 'clave-1' }));
    events = new Subject();
    loads = []; older = []; replies = []; leaves = []; reads = []; toasts = [];
    TestBed.configureTestingModule({
      imports: [ConversationDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params.asObservable() } },
        { provide: AuthStore, useValue: { user: () => card('sergio'), sessionEpoch: epoch, token } },
        {
          provide: ForumApi,
          useValue: {
            conversation: (ref: number | string) => {
              const response = new Subject<ConversationDetail>();
              loads.push({ ref, response });
              return response;
            },
            olderConversationMessages: (id: number | string, before: number) => {
              const response = new Subject<ConversationHistory>();
              older.push({ id, before, response });
              return response;
            },
            replyConversation: (id: number, body: string) => {
              const response = new Subject<ConversationMessage>();
              replies.push({ id, body, response });
              return response;
            },
            leaveConversation: (id: number) => {
              const response = new Subject<void>();
              leaves.push({ id, response });
              return response;
            },
            markConversationRead: (id: number) => { reads.push(id); return of(undefined); },
          },
        },
        { provide: NotificationStreamService, useValue: { events } },
        { provide: NotificationStore, useValue: { refreshConversations: () => undefined } },
        {
          provide: FeedbackService,
          useValue: {
            error: (text: string) => toasts.push(`error: ${text}`),
            success: (text: string) => toasts.push(`success: ${text}`),
            info: (text: string) => toasts.push(`info: ${text}`),
          },
        },
      ],
    });
    confirm = TestBed.inject(ConfirmService);
    fixture = TestBed.createComponent(ConversationDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    jest.useRealTimers();
  });

  function showFirst(value = conversation(1)): void {
    loads[0].response.next(value);
    fixture.detectChanges();
  }

  it('oculta inmediatamente la conversación y el borrador al cambiar de URL, e ignora respuestas anteriores', () => {
    showFirst();
    component.replyBody.set('texto privado para la primera persona');
    params.next(convertToParamMap({ id: 'clave-2' }));
    fixture.detectChanges();
    expect(component.conversation()).toBeNull();
    expect(component.replyBody()).toBe('');
    expect(component.loading()).toBe(true);
    expect(fixture.nativeElement.textContent).not.toContain('Conversación 1');
    component.send();
    expect(replies).toHaveLength(0);

    // A late response (including an error) for the old URL cannot paint or mark it read.
    loads[0].response.next(conversation(1, [message(50)]));
    loads[0].response.error({ status: 500 });
    expect(component.conversation()).toBeNull();
    expect(component.failed()).toBe(false);
    loads[1].response.next(conversation(2));
    fixture.detectChanges();
    expect(component.conversation()?.id).toBe(2);
    expect(reads).toEqual([1, 2]);
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Conversación 2');
  });

  it('una respuesta de envío tardía no modifica ni borra el borrador de la conversación nueva', () => {
    showFirst();
    component.replyBody.set('mensaje para la primera conversación');
    component.send();
    expect(replies[0]).toEqual(expect.objectContaining({ id: 1, body: 'mensaje para la primera conversación' }));
    params.next(convertToParamMap({ id: 'clave-2' }));
    loads[1].response.next(conversation(2));
    component.replyBody.set('borrador para la segunda');
    replies[0].response.next(message(3, 'confirmación tardía'));
    expect(component.conversation()?.id).toBe(2);
    expect(component.conversation()?.messages).toHaveLength(2);
    expect(component.replyBody()).toBe('borrador para la segunda');
    expect(component.sending()).toBe(false);
    expect(toasts).toEqual([]);
  });

  it('recupera cada borrador solo tras confirmar la conversación, sin escribirlo en el almacenamiento del navegador', () => {
    const local = jest.spyOn(Storage.prototype, 'setItem');
    showFirst();
    component.changeReply('texto privado de la primera');
    params.next(convertToParamMap({ id: 'clave-2' }));
    expect(component.replyBody()).toBe('');
    loads[1].response.next(conversation(2));
    component.changeReply('texto privado de la segunda');
    params.next(convertToParamMap({ id: 'clave-1' }));
    expect(component.replyBody()).toBe('');
    loads[2].response.next(conversation(1));
    expect(component.replyBody()).toBe('texto privado de la primera');
    params.next(convertToParamMap({ id: 'clave-2' }));
    loads[3].response.next(conversation(2));
    expect(component.replyBody()).toBe('texto privado de la segunda');
    expect(local).not.toHaveBeenCalled();
    local.mockRestore();
  });

  it('un envío sigue pendiente al volver a su conversación y no se puede duplicar; su confirmación limpia solo ese borrador', () => {
    showFirst();
    component.changeReply('mensaje en camino');
    component.send();
    params.next(convertToParamMap({ id: 'clave-2' }));
    loads[1].response.next(conversation(2));
    component.changeReply('otro destinatario');
    params.next(convertToParamMap({ id: 'clave-1' }));
    loads[2].response.next(conversation(1));
    expect(component.replyBody()).toBe('mensaje en camino');
    expect(component.sending()).toBe(true);
    component.send();
    expect(replies).toHaveLength(1);
    replies[0].response.next(message(3, 'mensaje en camino'));
    expect(component.sending()).toBe(false);
    expect(component.replyBody()).toBe('');
    expect(component.conversation()?.messages.map((item) => item.id)).toEqual([1, 2, 3]);
    params.next(convertToParamMap({ id: 'clave-2' }));
    loads[3].response.next(conversation(2));
    expect(component.replyBody()).toBe('otro destinatario');
  });

  it('un fallo de envío tras navegar conserva el borrador original y no muestra avisos en otra conversación', () => {
    showFirst();
    component.changeReply('queda por enviar');
    component.send();
    params.next(convertToParamMap({ id: 'clave-2' }));
    loads[1].response.next(conversation(2));
    replies[0].response.error({ status: 503 });
    expect(toasts).toEqual([]);
    params.next(convertToParamMap({ id: 'clave-1' }));
    loads[2].response.next(conversation(1));
    expect(component.replyBody()).toBe('queda por enviar');
    expect(component.sending()).toBe(false);
    expect(toasts).toEqual([expect.stringContaining('No se pudo enviar el mensaje')]);
  });

  it('conserva incluso texto reescrito igual mientras se enviaba', () => {
    showFirst();
    component.changeReply('Una frase');
    component.send();
    component.changeReply('Otra frase');
    component.changeReply('Una frase');
    replies[0].response.next(message(3, 'Una frase'));
    expect(component.replyBody()).toBe('Una frase');
  });

  it('el borrador y el envío sobreviven a destruir y volver a crear la vista', () => {
    showFirst();
    component.changeReply('mensaje en tránsito');
    component.send();
    fixture.destroy();
    fixture = TestBed.createComponent(ConversationDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    loads[1].response.next(conversation(1));
    expect(component.replyBody()).toBe('mensaje en tránsito');
    expect(component.sending()).toBe(true);
    replies[0].response.next(message(3, 'mensaje en tránsito'));
    expect(component.sending()).toBe(false);
    expect(component.replyBody()).toBe('');
    expect(component.conversation()?.messages.at(-1)?.body).toBe('mensaje en tránsito');
  });

  it('un cambio de sesión invalida la vista y no mezcla borradores ni confirmaciones tardías', () => {
    showFirst();
    component.changeReply('secreto de la sesión anterior');
    component.send();
    token.set('otra-sesion');
    epoch.set(1);
    // Even before the reactive view update, no old write or draft can enter the new session.
    component.send();
    expect(replies).toHaveLength(1);
    params.next(convertToParamMap({ id: 'clave-2' }));
    fixture.detectChanges();
    expect(component.replyBody()).toBe('');
    replies[0].response.next(message(3, 'confirmación anterior'));
    const latest = loads.at(-1)!;
    latest.response.next(conversation(2));
    fixture.detectChanges();
    expect(component.replyBody()).toBe('');
    expect(component.conversation()?.id).toBe(2);
    expect(toasts).toEqual([]);
  });

  it('cancela la confirmación de abandono al navegar y no envía la acción', async () => {
    showFirst();
    const pending = component.leave();
    expect(confirm.current()?.title).toBe('Abandonar conversación');
    params.next(convertToParamMap({ id: 'clave-2' }));
    await pending;
    expect(confirm.current()).toBeNull();
    expect(leaves).toHaveLength(0);
  });

  it('al destruir la vista cancela solo su propia confirmación', async () => {
    showFirst();
    const pending = component.leave();
    fixture.destroy();
    await pending;
    expect(confirm.current()).toBeNull();
    expect(leaves).toHaveLength(0);
  });

  it('un abandono ya enviado no cambia la conversación abierta después', async () => {
    showFirst();
    const pending = component.leave();
    confirm.settle(true);
    await pending;
    expect(leaves[0].id).toBe(1);
    params.next(convertToParamMap({ id: 'clave-2' }));
    loads[1].response.next(conversation(2));
    component.replyBody.set('mensaje nuevo');
    leaves[0].response.next();
    expect(component.conversation()?.id).toBe(2);
    expect(component.replyBody()).toBe('mensaje nuevo');
    expect(component.hasLeft).toBe(false);
    expect(toasts).toEqual([]);
  });

  it('distingue un fallo temporal de un 404 y permite reintentar', () => {
    loads[0].response.error({ status: 503 });
    fixture.detectChanges();
    expect(component.failed()).toBe(true);
    expect(component.notFound()).toBe(false);
    expect(fixture.nativeElement.querySelector('app-load-error h1').textContent).toContain('No pudimos cargar la conversación');
    fixture.nativeElement.querySelector('app-load-error button').click();
    expect(loads[1].ref).toBe('clave-1');
    loads[1].response.next(conversation(1));
    fixture.detectChanges();
    expect(component.failed()).toBe(false);
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Conversación 1');
  });

  it.each([404, 410])('con %s muestra no encontrada, sin sugerir un error de conexión', (status) => {
    loads[0].response.error({ status });
    fixture.detectChanges();
    expect(component.notFound()).toBe(true);
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Conversación no encontrada');
    expect(fixture.nativeElement.querySelector('app-load-error')).toBeNull();
  });

  it('actualiza una ventana llena aunque conserve la misma longitud', () => {
    showFirst(conversation(1, [message(1), message(2), message(3)], 203));
    events.next('notification');
    loads[1].response.next(conversation(1, [message(2), message(3), message(4)], 204));
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([1, 2, 3, 4]);
    expect(component.conversation()?.messageCount).toBe(204);
    expect(reads).toEqual([1, 1]);
    expect(component.hasOlder()).toBe(true);
  });

  it('si el salto supera la ventana, conserva una historia continua que puede paginarse hacia atrás', () => {
    showFirst(conversation(1, [message(1), message(2), message(3)], 3));
    events.next('notification');
    loads[1].response.next(conversation(1, [message(8), message(9), message(10)], 10));
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([8, 9, 10]);
    expect(component.hasOlder()).toBe(true);
    component.loadOlder();
    expect(older[0].before).toBe(8);
  });

  it('espera a que quien lee la historia elija ver una ventana nueva que ya no se solapa', () => {
    showFirst(conversation(1, [message(1), message(2), message(3)], 3));
    const last: HTMLElement = fixture.nativeElement.querySelector('.bubble-row:last-child');
    jest.spyOn(last, 'getBoundingClientRect').mockReturnValue({ bottom: window.innerHeight + 500 } as DOMRect);
    events.next('notification');
    loads[1].response.next(conversation(1, [message(8), message(9), message(10)], 10));
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([1, 2, 3]);
    expect(component.newMessages()).toBe(true);
    expect(reads).toEqual([1]);
    component.showNewMessages();
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([8, 9, 10]);
    expect(component.hasOlder()).toBe(true);
    expect(reads).toEqual([1, 1]);
  });

  it('no desplaza ni marca leídos los mensajes nuevos mientras se consulta la historia', () => {
    showFirst();
    const last: HTMLElement = fixture.nativeElement.querySelector('.bubble-row:last-child');
    jest.spyOn(last, 'getBoundingClientRect').mockReturnValue({ bottom: window.innerHeight + 500 } as DOMRect);
    events.next('notification');
    loads[1].response.next(conversation(1, [message(1), message(2), message(3)]));
    fixture.detectChanges();
    expect(component.newMessages()).toBe(true);
    expect(reads).toEqual([1]);
    expect(fixture.nativeElement.querySelector('.new-message-banner').textContent).toContain('Ver mensajes nuevos');
    component.showNewMessages();
    expect(component.newMessages()).toBe(false);
    expect(reads).toEqual([1, 1]);
  });

  it('fusiona una respuesta recibida mientras el envío estaba pendiente y conserva lo que se siguió escribiendo', () => {
    showFirst();
    component.replyBody.set('Mi primer mensaje');
    component.send();
    component.replyBody.set('Otro borrador');
    events.next('notification');
    loads[1].response.next(conversation(1, [message(1), message(2), message(3, 'respuesta de Eva')]));
    replies[0].response.next(message(4, 'Mi primer mensaje'));
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([1, 2, 3, 4]);
    expect(component.conversation()?.messageCount).toBe(4);
    expect(component.replyBody()).toBe('Otro borrador');
    expect(toasts).toContain('success: Mensaje enviado.');
  });

  it('no desplaza a quien sigue editando al confirmarse un envío', () => {
    jest.useFakeTimers();
    showFirst();
    jest.runOnlyPendingTimers(); // El desplazamiento de la carga inicial no pertenece al envío.
    component.changeReply('Primer texto');
    component.send();
    component.changeReply('Estoy escribiendo otra respuesta');
    replies[0].response.next(message(3, 'Primer texto'));
    fixture.detectChanges();
    const sent: HTMLElement = fixture.nativeElement.querySelector('#conversation-message-3');
    sent.scrollIntoView = jest.fn();
    jest.runOnlyPendingTimers();
    expect(sent.scrollIntoView).not.toHaveBeenCalled();
    expect(component.replyBody()).toBe('Estoy escribiendo otra respuesta');
  });

  it('conserva el aviso de mensajes sin leer si el envío termina mientras se consulta la historia', () => {
    showFirst();
    const last: HTMLElement = fixture.nativeElement.querySelector('.bubble-row:last-child');
    jest.spyOn(last, 'getBoundingClientRect').mockReturnValue({ bottom: window.innerHeight + 500 } as DOMRect);
    component.changeReply('Mi respuesta');
    component.send();
    events.next('notification');
    loads[1].response.next(conversation(1, [message(1), message(2), message(3)]));
    replies[0].response.next(message(4, 'Mi respuesta'));
    expect(component.newMessages()).toBe(true);
    expect(reads).toEqual([1]);
  });

  it('mantiene el lugar y recupera una ventana continua si un envío termina tras un salto grande', () => {
    showFirst(conversation(1, [message(1), message(2), message(3)], 3));
    const last: HTMLElement = fixture.nativeElement.querySelector('.bubble-row:last-child');
    jest.spyOn(last, 'getBoundingClientRect').mockReturnValue({ bottom: window.innerHeight + 500 } as DOMRect);
    component.changeReply('Mi respuesta');
    component.send();
    events.next('notification');
    loads[1].response.next(conversation(1, [message(8), message(9), message(10)], 10));
    replies[0].response.next(message(11, 'Mi respuesta'));
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([1, 2, 3]);
    expect(component.replyBody()).toBe('');
    expect(component.newMessages()).toBe(true);
    expect(reads).toEqual([1]);

    fixture.detectChanges();
    const action: HTMLButtonElement = fixture.nativeElement.querySelector('.new-message-banner button');
    action.focus();
    action.click();
    fixture.detectChanges();
    expect(loads[2].ref).toBe(1);
    expect(action.getAttribute('aria-busy')).toBe('true');
    events.next('notification'); // Se volverá a comprobar tras la consulta elegida.
    expect(loads).toHaveLength(3);
    loads[2].response.error({ status: 503 });
    fixture.detectChanges();
    expect(component.newMessages()).toBe(true);
    expect(document.activeElement).toBe(action);
    expect(toasts).toContain('error: No pudimos cargar los mensajes nuevos. Inténtalo de nuevo.');
    expect(reads).toEqual([1]);
    action.click();
    loads[3].response.next(conversation(1, [message(9), message(10), message(11, 'Mi respuesta')], 11));
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([9, 10, 11]);
    expect(component.hasOlder()).toBe(true);
    expect(reads).toEqual([1, 1]);
    expect(loads[4].ref).toBe(1); // Recupera cualquier aviso recibido durante la carga.
  });

  it('conserva el foco accesible si la respuesta queda detrás de una ventana pendiente', () => {
    jest.useFakeTimers();
    showFirst(conversation(1, [message(1), message(2), message(3)], 3));
    jest.runOnlyPendingTimers();
    const last: HTMLElement = fixture.nativeElement.querySelector('.bubble-row:last-child');
    jest.spyOn(last, 'getBoundingClientRect').mockReturnValue({ bottom: window.innerHeight + 500 } as DOMRect);
    component.changeReply('En tránsito');
    fixture.detectChanges();
    const send: HTMLButtonElement = fixture.nativeElement.querySelector('.send-message');
    send.focus();
    send.click();
    events.next('notification');
    loads[1].response.next(conversation(1, [message(8), message(9), message(10)], 10));
    replies[0].response.next(message(11));
    fixture.detectChanges();
    jest.runOnlyPendingTimers();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.new-message-banner button'));
  });

  it('repite la actualización si otro envío se confirma mientras se pide la ventana nueva', () => {
    showFirst(conversation(1, [message(1), message(2), message(3)], 3));
    const last: HTMLElement = fixture.nativeElement.querySelector('.bubble-row:last-child');
    jest.spyOn(last, 'getBoundingClientRect').mockReturnValue({ bottom: window.innerHeight + 500 } as DOMRect);
    component.changeReply('Primera respuesta');
    component.send();
    events.next('notification');
    loads[1].response.next(conversation(1, [message(8), message(9), message(10)], 10));
    replies[0].response.next(message(11));
    component.showNewMessages();
    component.changeReply('Segunda respuesta');
    component.send();
    replies[1].response.next(message(12));
    expect(loads).toHaveLength(4);
    loads[2].response.next(conversation(1, [message(9), message(10), message(11)], 11));
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([1, 2, 3]);
    loads[3].response.next(conversation(1, [message(10), message(11), message(12)], 12));
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([10, 11, 12]);
    expect(component.loadingNewMessages()).toBe(false);
  });

  it('no aplica la actualización elegida a otra conversación después de navegar', () => {
    showFirst(conversation(1, [message(1), message(2), message(3)], 3));
    const last: HTMLElement = fixture.nativeElement.querySelector('.bubble-row:last-child');
    jest.spyOn(last, 'getBoundingClientRect').mockReturnValue({ bottom: window.innerHeight + 500 } as DOMRect);
    component.changeReply('En tránsito');
    component.send();
    events.next('notification');
    loads[1].response.next(conversation(1, [message(8), message(9), message(10)], 10));
    replies[0].response.next(message(11));
    component.showNewMessages();
    params.next(convertToParamMap({ id: 'clave-2' }));
    loads[3].response.next(conversation(2, [message(21)], 1));
    loads[2].response.next(conversation(1, [message(9), message(10), message(11)], 11));
    expect(component.conversation()?.id).toBe(2);
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([21]);
    expect(component.loadingNewMessages()).toBe(false);
    expect(reads).toEqual([1, 2]);
  });

  it('respeta la salida desde otra pestaña al recuperar la ventana más reciente', () => {
    showFirst(conversation(1, [message(1), message(2), message(3)], 3));
    const last: HTMLElement = fixture.nativeElement.querySelector('.bubble-row:last-child');
    jest.spyOn(last, 'getBoundingClientRect').mockReturnValue({ bottom: window.innerHeight + 500 } as DOMRect);
    component.changeReply('En tránsito');
    component.send();
    events.next('notification');
    loads[1].response.next(conversation(1, [message(8), message(9), message(10)], 10));
    replies[0].response.next(message(11));
    component.showNewMessages();
    loads[2].response.next({ ...conversation(1, [message(8), message(9)], 9), participants: [card('Eva')] });
    expect(component.hasLeft).toBe(true);
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([8, 9]);
    expect(component.replyBody()).toBe('');
    expect(reads).toEqual([1]);
  });

  it('no duplica el mensaje si el aviso en vivo lo trajo antes que la confirmación de envío', () => {
    showFirst();
    component.replyBody.set('Hola');
    component.send();
    events.next('notification');
    loads[1].response.next(conversation(1, [message(1), message(2), message(3, 'Hola')]));
    replies[0].response.next(message(3, 'Hola'));
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([1, 2, 3]);
    expect(component.conversation()?.messageCount).toBe(3);
    expect(component.replyBody()).toBe('');
  });

  it('no retrocede si dos actualizaciones en vivo llegan en orden inverso', () => {
    showFirst();
    events.next('notification');
    events.next('notification');
    loads[2].response.next(conversation(1, [message(1), message(2), message(3), message(4)]));
    loads[1].response.next(conversation(1, [message(1), message(2), message(3)]));
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([1, 2, 3, 4]);
    expect(component.conversation()?.messageCount).toBe(4);
  });

  it('carga la historia por páginas, mantiene lo ya visto y permite reintentar si falla', () => {
    showFirst(conversation(1, [message(3), message(4), message(5)], 5));
    expect(component.hiddenOlder).toBe(2);
    component.loadOlder();
    expect(older[0]).toEqual(expect.objectContaining({ id: 1, before: 3 }));
    component.loadOlder();
    expect(older).toHaveLength(1);
    older[0].response.error({ status: 503 });
    fixture.detectChanges();
    expect(component.olderFailed()).toBe(true);
    expect(fixture.nativeElement.querySelector('.older-error').textContent).toContain('No pudimos cargar');
    fixture.nativeElement.querySelector('.older-load').click();
    older[1].response.next({ messages: [message(1), message(2)], hasMore: false });
    fixture.detectChanges();
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([1, 2, 3, 4, 5]);
    expect(component.hasOlder()).toBe(false);
    expect(component.hiddenOlder).toBe(0);
    expect(fixture.nativeElement.querySelector('.older-load')).toBeNull();
  });

  it('no reincorpora una página antigua que llegó después de abandonar desde otra pestaña', () => {
    showFirst(conversation(1, [message(11), message(12), message(13)], 30));
    component.changeReply('Ya no debo poder enviar este borrador');
    component.loadOlder();
    events.next('notification');
    const frozen = conversation(1, [message(11), message(12)], 29);
    frozen.participants = [card('Eva')];
    loads[1].response.next(frozen);
    older[0].response.next({ messages: [message(2), message(14)], hasMore: true });
    expect(component.hasLeft).toBe(true);
    expect(component.replyBody()).toBe('');
    expect(component.conversation()?.messages.map((m) => m.id)).toEqual([11, 12]);
    expect(component.loadingOlder()).toBe(false);
  });

  it('tras enviar con el teclado devuelve el foco al mensaje creado, no al cuerpo de la página', () => {
    jest.useFakeTimers();
    showFirst();
    component.replyBody.set('Hola');
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.send-message');
    button.focus();
    button.click();
    replies[0].response.next(message(3, 'Hola'));
    fixture.detectChanges();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('conversation-message-3');
  });
});
