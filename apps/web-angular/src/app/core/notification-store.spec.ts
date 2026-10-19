import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { AuthStore } from './auth-store';
import { FeedbackService } from './feedback.service';
import { NotificationStore } from './notification-store';
import { AppNotification } from './models/api.models';

const item = (id: number, read: boolean): AppNotification => ({
  id,
  actorUsername: 'rocio',
  type: 'REPLY',
  threadId: id,
  threadTitle: 'Hilo',
  message: 'rocio respondió a tu hilo',
  read,
  createdAt: '2026-09-01T10:00:00Z',
});

describe('NotificationStore', () => {
  const feedback = { warning: jest.fn(), info: jest.fn(), error: jest.fn() };

  let staff = false;

  const buildStore = (http: Record<string, jest.Mock>) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: http },
        {
          provide: AuthStore,
          useValue: { isAuthenticated: () => true, isStaff: () => staff, can: (key: string) => staff && key === 'moderation.audit' },
        },
        { provide: FeedbackService, useValue: feedback },
      ],
    });
    return TestBed.runInInjectionContext(() => new NotificationStore());
  };

  beforeEach(() => {
    jest.clearAllMocks();
    staff = false;
  });

  it('refreshes both counters only while authenticated', () => {
    const http = {
      get: jest.fn()
        .mockReturnValueOnce(of({ count: 3 }))
        .mockReturnValueOnce(of({ count: 1 })),
    };
    const store = buildStore(http);

    store.refresh();

    expect(store.unread()).toBe(3);
    expect(store.conversations()).toBe(1);
    expect(store.badge()).toBe('3');
    // A member never asks for the staff queue.
    expect(http.get).toHaveBeenCalledTimes(2);
    expect(store.moderationBadge()).toBe('');
  });

  it('the staff also refreshes the moderation queue, and a failure keeps the last value', () => {
    staff = true;
    const http = {
      get: jest.fn()
        .mockReturnValueOnce(of({ count: 0 }))
        .mockReturnValueOnce(of({ count: 0 }))
        .mockReturnValueOnce(of({ count: 7, reports: 4, appeals: 1, quarantined: 2 }))
        .mockReturnValueOnce(of({ count: 0 }))
        .mockReturnValueOnce(of({ count: 0 }))
        .mockReturnValueOnce(throwError(() => new Error('down'))),
    };
    const store = buildStore(http);

    store.refresh();
    expect(http.get).toHaveBeenLastCalledWith('/api/moderation/pending-count');
    expect(store.moderationPending()).toBe(7);
    expect(store.moderationBadge()).toBe('7');
    // The staff bar reads the same answer split by queue.
    expect(store.moderationQueues()).toEqual({ reports: 4, appeals: 1, quarantined: 2 });

    store.refresh();
    expect(store.moderationPending()).toBe(7);
    expect(store.moderationQueues()).toEqual({ reports: 4, appeals: 1, quarantined: 2 });
  });

  it('an answer without the breakdown (older API) leaves the queues at zero', () => {
    staff = true;
    const http = {
      get: jest.fn()
        .mockReturnValueOnce(of({ count: 0 }))
        .mockReturnValueOnce(of({ count: 0 }))
        .mockReturnValueOnce(of({ count: 3 })),
    };
    const store = buildStore(http);

    store.refresh();
    expect(store.moderationPending()).toBe(3);
    expect(store.moderationQueues()).toEqual({ reports: 0, appeals: 0, quarantined: 0 });
  });

  it('caps the badge label at 99+', () => {
    const store = buildStore({});
    store.unread.set(140);
    expect(store.badge()).toBe('99+');
    store.unread.set(0);
    expect(store.badge()).toBe('');
  });

  it('rolls back a failed mark-as-read and warns once', () => {
    const http = {
      get: jest.fn().mockReturnValue(of({ count: 1 })),
      post: jest.fn().mockReturnValue(throwError(() => ({ status: 500 }))),
    };
    const store = buildStore(http);
    store.recent.set([item(7, false)]);
    store.unread.set(1);

    // The optimistic flip and its rollback happen inside the call: the final
    // state is the original one and the member gets a single error card.
    store.markRead(7);

    expect(store.recent()[0].read).toBe(false);
    expect(store.unread()).toBe(1);
    expect(feedback.error).toHaveBeenCalledWith('No se pudo marcar la notificación como leída.');
  });

  it('rolls a failed mark-all back to the original list', () => {
    const http = {
      get: jest.fn().mockReturnValue(of({ count: 2 })),
      post: jest.fn().mockReturnValue(throwError(() => ({ status: 500 }))),
    };
    const store = buildStore(http);
    store.recent.set([item(1, false), item(2, false)]);
    store.unread.set(2);

    store.markAllRead();

    expect(store.unread()).toBe(2);
    expect(store.recent().every((entry) => !entry.read)).toBe(true);
    expect(feedback.error).toHaveBeenCalled();
  });

  it('applies a successful mark-all instantly', () => {
    const http = {
      get: jest.fn().mockReturnValue(of({ count: 2 })),
      post: jest.fn().mockReturnValue(of(void 0)),
    };
    const store = buildStore(http);
    store.recent.set([item(1, false), item(2, false)]);
    store.unread.set(2);

    store.markAllRead();

    expect(store.unread()).toBe(0);
    expect(store.recent().every((entry) => entry.read)).toBe(true);
  });

  it('removes a notification optimistically and adjusts the unread count', () => {
    const http = { delete: jest.fn().mockReturnValue(of(void 0)) };
    const store = buildStore(http);
    store.recent.set([item(1, false), item(2, true)]);
    store.unread.set(1);

    store.remove(1);

    expect(store.recent()).toHaveLength(1);
    expect(store.unread()).toBe(0);
  });
});
