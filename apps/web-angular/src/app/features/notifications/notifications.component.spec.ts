import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { NotificationsComponent } from './notifications.component';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { NotificationStore } from '../../core/notification-store';
import { AppNotification, Page } from '../../core/models/api.models';

const buildNotification = (id: number, over: Partial<AppNotification> = {}): AppNotification => ({
  id,
  actorUsername: 'nube_tinta',
  type: 'REPLY',
  threadId: 33,
  threadTitle: 'Hilo de prueba',
  message: 'te ha respondido en «Hilo de prueba»',
  read: false,
  createdAt: '2026-09-14T18:00:00Z',
  ...over,
});

const buildPage = (items: AppNotification[]): Page<AppNotification> => ({
  items,
  page: 0,
  size: 15,
  totalElements: items.length,
  totalPages: 1,
});

describe('NotificationsComponent — bandeja completa', () => {
  let fixture: ComponentFixture<NotificationsComponent>;
  let notificationsResponse: Page<AppNotification> | { fail: true } | null;
  let storeMarkRead: number[];
  let storeRemoved: number[];
  let storeMarkAllCount: number;
  let storeRefreshCount: number;
  let storeUnreadTotal: number;
  let toasts: string[];

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [NotificationsComponent],
      providers: [
        provideRouter([]),
        {
          provide: ForumApi,
          useValue: {
            notifications: () => {
              if (!notificationsResponse || 'fail' in notificationsResponse) {
                return throwError(() => new Error('500'));
              }
              return of(notificationsResponse);
            },
          },
        },
        {
          provide: FeedbackService,
          useValue: { error: (message: string) => toasts.push('error: ' + message) },
        },
        {
          provide: NotificationStore,
          useValue: {
            unread: () => storeUnreadTotal,
            refresh: () => { storeRefreshCount += 1; },
            markRead: (id: number) => storeMarkRead.push(id),
            remove: (id: number) => storeRemoved.push(id),
            markAllRead: () => { storeMarkAllCount += 1; },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(NotificationsComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    notificationsResponse = buildPage([
      buildNotification(1),
      buildNotification(2, { type: 'MESSAGE', threadId: 7, message: 'te ha escrito un mensaje privado', read: true }),
      buildNotification(3, { type: 'SANCTION', threadId: null, message: 'Has recibido una sanción.' }),
    ]);
    storeMarkRead = [];
    storeRemoved = [];
    storeMarkAllCount = 0;
    storeRefreshCount = 0;
    storeUnreadTotal = 2;
    toasts = [];
  });

  it('carga la página, refresca el contador global y pinta cada aviso', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(storeRefreshCount).toBe(1);
    expect(el.querySelectorAll('.notification').length).toBe(3);
    expect(el.querySelectorAll('.notification.unread').length).toBe(2);
    expect(el.querySelector('.notification .message')!.textContent).toContain('te ha respondido');
  });

  it('clasifica las tonalidades y conoce un tipo desconocido como Aviso', () => {
    const component = setup();
    expect(component.tone('LIKE')).toBe('tone-like');
    expect(component.tone('SANCTION')).toBe('tone-mod');
    expect(component.tone('MESSAGE')).toBe('tone-message');
    expect(component.meta('TIPO_INVENTADO' as AppNotification['type']).label).toBe('Aviso');
    expect(component.meta('MENTION').label).toBe('Mención');
  });

  it('abrir marca como leída solo la pendiente y navega según el tipo', () => {
    const component = setup();
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    component.open(buildNotification(1, { type: 'REPLY', threadId: 33 }));
    expect(storeMarkRead).toEqual([1]);
    expect(navigate).toHaveBeenCalledWith(['/t', 33]);

    storeMarkRead = [];
    navigate.mockClear();
    component.open(buildNotification(2, { type: 'MESSAGE', threadId: 7, read: true }));
    expect(storeMarkRead).toEqual([]); // ya leída: no se vuelve a marcar
    expect(navigate).toHaveBeenCalledWith(['/mensajes', 7]);

    navigate.mockClear();
    component.open(buildNotification(3, { type: 'SANCTION', threadId: null }));
    expect(navigate).not.toHaveBeenCalled(); // sin hilo al que saltar, solo lectura
  });

  it('eliminar quita la fila del listado sin recargar la página', () => {
    const component = setup();
    component.remove(buildNotification(2), new Event('click'));
    fixture.detectChanges();

    expect(storeRemoved).toEqual([2]);
    const page = component.page()!;
    expect(page.items.map((item) => item.id)).toEqual([1, 3]);
    expect(page.totalElements).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('.notification').length).toBe(2);
  });

  it('marcar todas deja el listado entero leído y avisa al store', () => {
    const component = setup();
    component.markAll();

    expect(storeMarkAllCount).toBe(1);
    expect(component.page()!.items.every((item) => item.read)).toBe(true);
  });

  it('un fallo de carga avisa por aviso sin romper la vista', () => {
    notificationsResponse = { fail: true };
    setup();

    expect(toasts).toEqual(['error: No se pudieron cargar las notificaciones.']);
    expect(fixture.nativeElement.querySelector('.notification-list')).toBeNull();
  });
});
