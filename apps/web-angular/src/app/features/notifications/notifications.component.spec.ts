import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AppNotification, Page } from '../../core/models/api.models';
import { ForumApi } from '../../core/forum-api.service';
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
                notification(3, { read: true, type: 'FOLLOW', threadId: null, message: 'empezó a seguirte',
                  createdAt: '2025-03-02T10:00:00Z' }),
              ];
              return of(page(unread ? all.filter((n) => !n.read) : all));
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
    expect(component.kind('PROFILE_REPLY').label).toBe('Comentario en tu perfil');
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
