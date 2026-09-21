import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AppNotification, Page } from '../../core/models/api.models';
import { ForumApi } from '../../core/forum-api.service';
import { NotificationStore } from '../../core/notification-store';
import { FeedbackService } from '../../core/feedback.service';
import { NotificationsComponent } from './notifications.component';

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
  let listCalls: Array<{ page: number; size: number }>;
  let loadFails: boolean;
  let toasts: string[];
  let router: Router;

  const boot = (): NotificationsComponent => {
    fixture = TestBed.createComponent(NotificationsComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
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
            notifications: (p = 0, size = 10) => {
              listCalls.push({ page: p, size });
              return loadFails
                ? throwError(() => new Error('500'))
                : of(page([
                    notification(1),
                    notification(2, { type: 'MESSAGE', message: 'te envió un mensaje privado' }),
                    notification(3, { read: true, type: 'FOLLOW', threadId: null, message: 'empezó a seguirte' }),
                  ]));
            },
          },
        },
        { provide: NotificationStore, useValue: store },
        { provide: FeedbackService, useValue: { error: (msg: string) => toasts.push(msg), info: () => undefined } },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  afterEach(() => jest.restoreAllMocks());

  it('carga la primera página de 15 y pinta las notificaciones con su tipo', () => {
    boot();
    expect(listCalls).toEqual([{ page: 0, size: 15 }]);

    const el: HTMLElement = fixture.nativeElement;
    const items = el.querySelectorAll('.notification');
    expect(items.length).toBe(3);
    expect(items[0].textContent).toContain('respondió a tu hilo');
    expect(items[0].textContent).toContain('Respuesta');
    expect(items[0].classList.contains('unread')).toBe(true);
    expect(items[0].querySelector('.new-badge')).not.toBeNull();
    expect(items[2].querySelector('.new-badge')).toBeNull(); // leída: sin NUEVO
  });

  it('abrir una no leída la marca y navega al hilo', () => {
    const component = boot();
    component.open(notification(1));

    expect(store.markRead).toHaveBeenCalledWith(1);
    expect(router.navigate).toHaveBeenCalledWith(['/t', 42], undefined);
  });

  it('abrir una que ocurrió en un mensaje lleva el ancla del mensaje: el hilo abrirá su página', () => {
    const component = boot();
    component.open(notification(1, { threadKey: 'hilo-k', postId: 900, postKey: 'msg-k' }));

    expect(router.navigate).toHaveBeenCalledWith(['/t', 'hilo-k'], { fragment: 'post-msg-k' });
  });

  it('abrir un mensaje navega al detalle de mensajes y no remarca lo leído', () => {
    const component = boot();
    component.open(notification(3, { read: true, type: 'FOLLOW', threadId: null }));
    expect(store.markRead).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();

    component.open(notification(2, { type: 'MESSAGE', threadId: 9 }));
    expect(store.markRead).toHaveBeenCalledWith(2);
    expect(router.navigate).toHaveBeenCalledWith(['/mensajes', 9], undefined);
  });

  it('borrar una solo la borra a ella: descuenta el total y evita abrir el hilo', () => {
    const component = boot();
    const event = new Event('click');
    const stop = jest.spyOn(event, 'stopPropagation');

    component.remove(notification(1), event);

    expect(stop).toHaveBeenCalled();
    expect(store.remove).toHaveBeenCalledWith(1);
    const remaining = component.page()!;
    expect(remaining.items.map((n) => n.id)).toEqual([2, 3]);
    expect(remaining.totalElements).toBe(2);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('clasifica las tonalidades y conoce un tipo desconocido como Aviso', () => {
    const component = boot();

    expect(component.tone('LIKE')).toBe('tone-like');
    expect(component.tone('REPLY')).toBe('tone-reply');
    expect(component.tone('MENTION')).toBe('tone-reply');
    expect(component.tone('MESSAGE')).toBe('tone-message');
    expect(component.tone('SANCTION')).toBe('tone-mod');
    expect(component.tone('WARNING')).toBe('tone-mod');
    expect(component.tone('SANCTION_LIFTED')).toBe('tone-ok');
    expect(component.tone('APPEAL_RESOLVED')).toBe('tone-ok');
    expect(component.tone('ROLE_CHANGE')).toBe('tone-social');
    expect(component.tone('FOLLOW')).toBe('tone-social');
    expect(component.tone('LO_QUE_SEA')).toBe('tone-neutral');
    expect(component.meta('LO_QUE_SEA').label).toBe('Aviso');
    expect(component.meta('APPEAL_FILED').label).toBe('Apelación');
  });

  it('«marcar todas» apaga los pendientes de la página vista y refresca el store', () => {
    const component = boot();
    component.markAll();

    expect(store.markAllRead).toHaveBeenCalled();
    expect(component.page()!.items.every((n) => n.read)).toBe(true);
  });

  it('un fallo de carga suelta el spinner y avisa por toast', () => {
    loadFails = true;
    boot();

    expect(fixture.componentInstance.loading()).toBe(false);
    expect(toasts).toEqual(['No se pudieron cargar las notificaciones.']);
    expect(store.refresh).not.toHaveBeenCalled();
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
