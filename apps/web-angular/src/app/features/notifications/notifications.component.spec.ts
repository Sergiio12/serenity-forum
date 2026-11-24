import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AppNotification, Page } from '../../core/models/api.models';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { NotificationStore } from '../../core/notification-store';
import { FeedbackService } from '../../core/feedback.service';
import { NotificationsComponent } from './notifications.component';
import { I18nService } from '../../core/i18n/i18n.service';

function notification(id: number, over: Partial<AppNotification> = {}): AppNotification {
  return {
    id,
    actorUsername: 'nube_tinta',
    type: 'REPLY',
    threadId: 42,
    threadTitle: 'Hoy no puedo con todo',
    message: 'respondió a tu hilo «Hoy no puedo con todo»',
    read: false,
    createdAt: '2026-09-15T10:00:00Z',
    ...over,
  };
}

function page(items: AppNotification[]): Page<AppNotification> {
  return { items, page: 0, size: 15, totalElements: items.length, totalPages: 1 };
}

class NotificationStoreStub {
  readonly unread = () => this.count;
  count = 2;
  readonly markRead = jest.fn();
  readonly remove = jest.fn();
  readonly markAllRead = jest.fn();
  readonly refresh = jest.fn();
}

describe('NotificationsComponent', () => {
  let fixture: ComponentFixture<NotificationsComponent>;
  let store: NotificationStoreStub;
  let listCalls: Array<{ page: number; size: number; unread: boolean }>;
  let loadFails: boolean;
  let toasts: string[];
  let router: Router;

  const boot = (): NotificationsComponent => {
    fixture = TestBed.createComponent(NotificationsComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    window.scrollTo = jest.fn(); // jsdom no lo implementa; paginar lo invoca
    listCalls = [];
    loadFails = false;
    toasts = [];
    store = new NotificationStoreStub();
    TestBed.configureTestingModule({
      imports: [NotificationsComponent],
      providers: [
        provideRouter([]),
        {
          provide: ForumApi,
          useValue: {
            notifications: (p = 0, size = 10, unread = false) => {
              listCalls.push({ page: p, size, unread });
              if (loadFails) {
                return throwError(() => new Error('500'));
              }
              const all = [
                notification(1, { createdAt: new Date().toISOString() }),
                notification(2, { type: 'MESSAGE', message: 'te envió un mensaje privado',
                  createdAt: new Date(Date.now() - 86_400_000).toISOString() }),
                notification(3, { read: true, type: 'PROFILE_REPLY', threadId: null, message: 'empezó a seguirte',
                  createdAt: '2025-03-02T10:00:00Z' }),
              ];
              return of(page(unread ? all.filter((n) => !n.read) : all));
            },
          },
        },
        { provide: NotificationStore, useValue: store },
        { provide: AuthStore, useValue: { user: () => ({ username: 'nube_tinta' }) } },
        { provide: FeedbackService, useValue: { error: (msg: string) => toasts.push(msg), info: () => undefined } },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    TestBed.inject(I18nService).set('es');
    jest.restoreAllMocks();
  });

  it('en inglés agrupa los días y cuenta las pendientes en ese idioma (B-44)', async () => {
    await TestBed.inject(I18nService).set('en');
    boot();

    const el: HTMLElement = fixture.nativeElement;
    const days = Array.from(el.querySelectorAll('.day-label')).map((label) => label.textContent!.trim());
    expect(days).toEqual(['Today', 'Yesterday', '2 March 2025']);
    expect(el.querySelector('.subtitle')!.textContent).toContain('You have 2 unread');
  });

  it('carga la primera página de 15 y pinta las notificaciones con su tipo', () => {
    boot();
    expect(listCalls).toEqual([{ page: 0, size: 15, unread: false }]);

    const el: HTMLElement = fixture.nativeElement;
    const items = el.querySelectorAll('.notification');
    expect(items.length).toBe(3);
    // Agrupadas por día: hoy, ayer y una fecha completa de otro año.
    const days = Array.from(el.querySelectorAll('.day-label')).map((label) => label.textContent!.trim());
    expect(days).toEqual(['Hoy', 'Ayer', '2 de marzo de 2025']);
    expect(el.querySelector('.subtitle')!.textContent).toContain('Tienes 2 sin leer');
    expect(items[0].textContent).toContain('respondió a tu hilo');
    expect(items[0].textContent).toContain('Respuesta');
    expect(items[0].classList.contains('unread')).toBe(true);
    expect(items[0].querySelector('.new-badge')).not.toBeNull();
    expect(items[2].querySelector('.new-badge')).toBeNull(); // leída: sin NUEVO
    expect((items[2] as HTMLButtonElement).disabled).toBe(false); // old notices still open their detail
  });

  it('abrir una no leída la marca y navega al hilo', () => {
    const component = boot();
    component.open(notification(1));

    expect(store.markRead).toHaveBeenCalledWith(1, expect.objectContaining({ known: expect.objectContaining({ id: 1 }) }));
    expect(router.navigate).toHaveBeenCalledWith(['/t', 42], undefined);
  });

  it('abrir una que ocurrió en un mensaje lleva el ancla del mensaje: el hilo abrirá su página', () => {
    const component = boot();
    component.open(notification(1, { threadKey: 'hilo-k', postId: 900, postKey: 'msg-k' }));

    expect(router.navigate).toHaveBeenCalledWith(['/t', 'hilo-k'], { fragment: 'post-msg-k', onSameUrlNavigation: 'reload' });
  });

  it('abrir un mensaje navega al detalle de mensajes y no remarca lo leído', () => {
    const component = boot();
    component.open(notification(3, { read: true, type: 'PROFILE_REPLY', threadId: null }));
    expect(store.markRead).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/notificaciones', 3], undefined);

    component.open(notification(2, { type: 'MESSAGE', threadId: 9 }));
    expect(store.markRead).toHaveBeenCalledWith(2, expect.objectContaining({ known: expect.objectContaining({ id: 2 }) }));
    expect(router.navigate).toHaveBeenCalledWith(['/mensajes', 9], undefined);
  });

  it('borrar una solo la borra a ella: descuenta el total y evita abrir el hilo', () => {
    const component = boot();
    const event = new Event('click');
    const stop = jest.spyOn(event, 'stopPropagation');

    component.remove(notification(1), event);

    expect(stop).toHaveBeenCalled();
    expect(store.remove).toHaveBeenCalledWith(1, expect.objectContaining({ known: expect.objectContaining({ id: 1 }) }));
    const remaining = component.page()!;
    expect(remaining.items.map((n) => n.id)).toEqual([2, 3]);
    expect(remaining.totalElements).toBe(2);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('una publicación en tu muro abre tu perfil, no se queda en un aviso sin destino', () => {
    const component = boot();
    component.open(notification(1, { type: 'PROFILE_POST', threadId: null }));
    expect(router.navigate).toHaveBeenCalledWith(['/miembros', 'nube_tinta'], undefined);
  });

  it('una notificación histórica se marca y abre su detalle al pulsarla', () => {
    const component = boot();
    component.open(notification(2, { type: 'PROFILE_REPLY', threadId: null }));
    fixture.detectChanges();

    expect(component.page()!.items.find((entry) => entry.id === 2)!.read).toBe(true);
    expect(store.markRead).toHaveBeenCalledWith(2, expect.objectContaining({ known: expect.objectContaining({ id: 2 }) }));
    expect(router.navigate).toHaveBeenCalledWith(['/notificaciones', 2], undefined);
  });

  it('al pulsar un aviso de muro abre el perfil real, no el del actor ni el destinatario', () => {
    const component = boot();
    component.open(notification(2, { type: 'PROFILE_REPLY', threadId: null, targetProfileUsername: 'otro_muro' }));
    expect(router.navigate).toHaveBeenCalledWith(['/miembros', 'otro_muro'], undefined);
  });

  it('si falla una eliminación, vuelve a pedir la página en lugar de dejarla oculta', () => {
    const component = boot();
    store.remove.mockImplementation((_id: number, options: { onError?: () => void }) => options.onError?.());

    component.remove(notification(1), new Event('click'));
    fixture.detectChanges();

    expect(listCalls).toHaveLength(2);
    expect(component.page()!.items.map((entry) => entry.id)).toEqual([1, 2, 3]);
  });

  it('al eliminar una fila lleva el foco a la siguiente y relaciona la acción con su texto', () => {
    jest.useFakeTimers();
    try {
      boot();
      const el = fixture.nativeElement as HTMLElement;
      const remove = el.querySelector<HTMLButtonElement>('#notification-1 .notification-remove')!;
      expect(remove.getAttribute('aria-describedby')).toBe('notification-message-1');
      remove.focus();
      remove.click();
      fixture.detectChanges();
      jest.advanceTimersByTime(60);
      expect(document.activeElement?.id).toBe('notification-2');
    } finally {
      jest.useRealTimers();
    }
  });

  it('vuelve a la página anterior si se borra la última fila de una página posterior', () => {
    const component = boot();
    component.currentPage.set(2);
    component.page.set({ ...page([notification(1)]), page: 2, totalElements: 31, totalPages: 3 });
    store.remove.mockImplementation((_id: number, options: { onSuccess?: () => void }) => options.onSuccess?.());

    component.remove(notification(1), new Event('click'));

    expect(component.currentPage()).toBe(1);
    expect(listCalls.at(-1)).toEqual({ page: 1, size: 15, unread: false });
  });


  it('ignora respuestas antiguas cuando se cambia rápidamente de filtro', () => {
    const component = boot();
    const first = new Subject<Page<AppNotification>>();
    const second = new Subject<Page<AppNotification>>();
    jest.spyOn(TestBed.inject(ForumApi), 'notifications')
      .mockReturnValueOnce(first).mockReturnValueOnce(second);

    component.setUnreadOnly(true);
    component.setUnreadOnly(false);
    second.next(page([notification(8, { read: true })]));
    first.next(page([notification(9)]));

    expect(component.unreadOnly()).toBe(false);
    expect(component.page()!.items.map((entry) => entry.id)).toEqual([8]);
    expect(component.loading()).toBe(false);
  });

  it('vuelve a consultar si se cambió de filtro mientras una eliminación estaba pendiente', () => {
    const component = boot();
    const oldPage = new Subject<Page<AppNotification>>();
    const freshPage = new Subject<Page<AppNotification>>();
    jest.spyOn(TestBed.inject(ForumApi), 'notifications')
      .mockReturnValueOnce(oldPage).mockReturnValueOnce(freshPage);
    let completeWrite: (() => void) | undefined;
    store.remove.mockImplementation((_id: number, options: { onSuccess?: () => void }) => {
      completeWrite = options.onSuccess;
    });

    component.remove(notification(1), new Event('click'));
    component.setUnreadOnly(true);
    completeWrite!();
    freshPage.next(page([notification(2)]));
    oldPage.next(page([notification(1), notification(2)]));

    expect(component.page()!.items.map((entry) => entry.id)).toEqual([2]);
  });

  it('clasifica las tonalidades y conoce un tipo desconocido como Aviso', () => {
    const component = boot();

    expect(component.kind('LIKE').tone).toBe('tone-like');
    expect(component.kind('REPLY').tone).toBe('tone-reply');
    expect(component.kind('MENTION').tone).toBe('tone-reply');
    expect(component.kind('MESSAGE').tone).toBe('tone-message');
    expect(component.kind('SANCTION').tone).toBe('tone-mod');
    expect(component.kind('WARNING').tone).toBe('tone-mod');
    expect(component.kind('SANCTION_LIFTED').tone).toBe('tone-ok');
    expect(component.kind('APPEAL_RESOLVED').tone).toBe('tone-ok');
    expect(component.kind('ROLE_CHANGE').tone).toBe('tone-social');
    expect(component.kind('FOLLOW').tone).toBe('tone-social');
    expect(component.kind('LO_QUE_SEA').tone).toBe('tone-neutral');
    expect(component.kind('LO_QUE_SEA').label).toBe('Aviso');
    expect(component.kind('APPEAL_FILED').label).toBe('Apelación');
    // Los dos tipos que la API emitía y la SPA no conocía.
    expect(component.kind('PROFILE_REPLY').label).toBe('Comentario en el muro');
    expect(component.kind('SOLUTION').icon).toBe('check');
  });

  it('«marcar todas» apaga los pendientes de la página vista y refresca el store', () => {
    const component = boot();
    component.markAll();

    expect(store.markAllRead).toHaveBeenCalled();
    expect(component.page()!.items.every((n) => n.read)).toBe(true);
  });

  it('un fallo de carga suelta el spinner, avisa por toast y ofrece reintentar', () => {
    loadFails = true;
    const component = boot();

    expect(component.loading()).toBe(false);
    expect(component.failed()).toBe(true);
    expect(toasts).toEqual(['No se pudieron cargar las notificaciones.']);
    expect(store.refresh).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No pudimos cargar tus notificaciones');

    loadFails = false;
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.empty-state button')!.click();
    fixture.detectChanges();
    expect(component.failed()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.notification').length).toBe(3);
  });

  it('«Sin leer» pide solo las pendientes desde la primera página y «marcar todas» la vacía', () => {
    const component = boot();
    component.goToPage(2);
    expect(listCalls.at(-1)).toEqual({ page: 2, size: 15, unread: false });

    component.setUnreadOnly(true);
    fixture.detectChanges();
    expect(listCalls.at(-1)).toEqual({ page: 0, size: 15, unread: true });
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.notification').length).toBe(2);
    expect((fixture.nativeElement as HTMLElement).querySelector('.segmented .active')!.textContent).toContain('Sin leer');

    component.setUnreadOnly(true); // reelegir el mismo filtro no vuelve a pedir
    expect(listCalls.length).toBe(3);

    component.markAll();
    store.count = 0;
    fixture.detectChanges();
    expect(store.markAllRead).toHaveBeenCalled();
    expect(component.page()!.items).toEqual([]);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Todo leído');
  });

  it('sin notificaciones muestra el estado vacío', () => {
    TestBed.resetTestingModule();
    const stub = new NotificationStoreStub();
    stub.count = 0; // ni una sola pendiente en todo el store → el botón masivo no puede aparecer
    TestBed.configureTestingModule({
      imports: [NotificationsComponent],
      providers: [
        provideRouter([]),
        { provide: ForumApi, useValue: { notifications: () => of(page([])) } },
        { provide: NotificationStore, useValue: stub },
        { provide: AuthStore, useValue: { user: () => ({ username: 'nube_tinta' }) } },
        { provide: FeedbackService, useValue: { error: () => undefined } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(NotificationsComponent);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Aún no tienes notificaciones');
    expect(el.querySelector('button.btn-ghost')).toBeNull(); // sin acción masiva con cero pendientes
  });
});
