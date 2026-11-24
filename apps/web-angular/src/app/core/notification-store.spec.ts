import { HttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, Subject, of, throwError } from 'rxjs';

import { AuthStore } from './auth-store';
import { FeedbackService } from './feedback.service';
import { NotificationStore } from './notification-store';
import { AppNotification, ModerationOverview } from './models/api.models';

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
  let authenticated = true;
  let sessionEpoch = 0;

  const buildStore = (http: Record<string, jest.Mock>) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: { get: jest.fn().mockReturnValue(NEVER), ...http } },
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: () => authenticated, sessionEpoch: () => sessionEpoch,
            isStaff: () => staff, can: (key: string) => staff && key === 'moderation.audit',
          },
        },
        { provide: FeedbackService, useValue: feedback },
      ],
    });
    return TestBed.runInInjectionContext(() => new NotificationStore());
  };

  beforeEach(() => {
    jest.clearAllMocks();
    staff = false;
    authenticated = true;
    sessionEpoch = 0;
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

  it('keeps the last unread badge when a counter refresh fails', () => {
    const http = {
      get: jest.fn((url: string) => url === '/api/notifications/unread-count'
        ? throwError(() => new Error('offline')) : of({ count: 0 })),
    };
    const store = buildStore(http);
    store.unread.set(3);

    store.refresh();

    expect(store.unread()).toBe(3);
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
    expect(store.moderationQueuesLoaded()).toBe(true);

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
    expect(store.moderationQueuesLoaded()).toBe(false);
  });

  it('does not let an older moderation counter overwrite a newer refresh', () => {
    staff = true;
    const older = new Subject<{ count: number; reports: number; appeals: number; quarantined: number }>();
    const newer = new Subject<{ count: number; reports: number; appeals: number; quarantined: number }>();
    let calls = 0;
    const http = { get: jest.fn((url: string) => url === '/api/moderation/pending-count'
      ? (++calls === 1 ? older : newer) : of({ count: 0 })) };
    const store = buildStore(http);
    store.refresh();
    store.refresh();
    newer.next({ count: 2, reports: 2, appeals: 0, quarantined: 0 });
    older.next({ count: 9, reports: 9, appeals: 0, quarantined: 0 });
    expect(store.moderationPending()).toBe(2);
    expect(store.moderationQueues().reports).toBe(2);
  });

  it('ignores a moderation counter that arrives after audit permission was revoked', () => {
    staff = true;
    const pending = new Subject<{ count: number; reports: number; appeals: number; quarantined: number }>();
    const http = { get: jest.fn((url: string) => url === '/api/moderation/pending-count' ? pending : of({ count: 0 })) };
    const store = buildStore(http);
    store.refresh();
    staff = false;
    pending.next({ count: 9, reports: 9, appeals: 0, quarantined: 0 });
    expect(store.moderationPending()).toBe(0);
    expect(store.moderationQueuesLoaded()).toBe(false);
  });

  it('orders polls and console snapshots as one stream and rejects a previous session', () => {
    staff = true;
    const olderPoll = new Subject<{ count: number; reports: number; appeals: number; quarantined: number }>();
    const newerPoll = new Subject<{ count: number; reports: number; appeals: number; quarantined: number }>();
    let calls = 0;
    const http = { get: jest.fn((url: string) => url === '/api/moderation/pending-count'
      ? (++calls === 1 ? olderPoll : newerPoll) : of({ count: 0 })) };
    const store = buildStore(http);
    const snapshot = { pending: 3, openReports: 3, quarantined: 0, openAppeals: 0 } as ModerationOverview;
    store.refresh();
    const first = store.beginModerationRead();
    expect(olderPoll.observed).toBe(false);
    store.applyModerationOverview(snapshot, first);
    olderPoll.next({ count: 9, reports: 9, appeals: 0, quarantined: 0 });
    expect(store.moderationPending()).toBe(3);

    const staleOverview = store.beginModerationRead();
    store.refresh();
    store.applyModerationOverview({ ...snapshot, pending: 99 }, staleOverview);
    newerPoll.next({ count: 2, reports: 2, appeals: 0, quarantined: 0 });
    expect(store.moderationPending()).toBe(2);
    expect(store.moderationQueues().reports).toBe(2);

    const oldSession = store.beginModerationRead();
    sessionEpoch++;
    store.applyModerationOverview({ ...snapshot, pending: 99 }, oldSession);
    expect(store.moderationPending()).toBe(2);
    expect(store.moderationBadge()).toBe('');
  });

  it('reactively clears and cancels counters on revocation, then fetches fresh data on a new grant', () => {
    const audit = signal(true);
    const loggedIn = signal(true);
    const session = signal(0);
    const pending = new Subject<{ count: number; reports: number; appeals: number; quarantined: number }>();
    let requests = 0;
    const http = { get: jest.fn((url: string) => url === '/api/moderation/pending-count'
      ? (++requests === 1 ? pending : of({ count: 2, reports: 2, appeals: 0, quarantined: 0 })) : of({ count: 0 })) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [
      { provide: HttpClient, useValue: http },
      { provide: AuthStore, useValue: {
        isAuthenticated: loggedIn, sessionEpoch: session, can: (key: string) => key === 'moderation.audit' && audit(),
      } },
      { provide: FeedbackService, useValue: feedback },
    ] });
    const store = TestBed.runInInjectionContext(() => new NotificationStore());
    TestBed.tick();
    store.moderationPending.set(7);
    store.moderationQueues.set({ reports: 7, appeals: 0, quarantined: 0 });
    store.moderationQueuesLoaded.set(true);
    store.refresh();
    expect(pending.observed).toBe(true);
    audit.set(false);
    expect(store.moderationBadge()).toBe('');
    TestBed.tick();
    expect(pending.observed).toBe(false);
    expect(store.moderationPending()).toBe(0);
    expect(store.moderationQueuesLoaded()).toBe(false);
    pending.next({ count: 99, reports: 99, appeals: 0, quarantined: 0 });
    audit.set(true);
    TestBed.tick();
    expect(requests).toBe(2);
    expect(store.moderationPending()).toBe(2);
    expect(store.moderationQueues().reports).toBe(2);
  });

  it('shows the new session counter after first hiding the previous session badge', () => {
    const audit = signal(true);
    const session = signal(0);
    let requests = 0;
    const http = { get: jest.fn((url: string) => url === '/api/moderation/pending-count'
      ? of({ count: ++requests === 1 ? 7 : 3, reports: 3, appeals: 0, quarantined: 0 }) : of({ count: 0 })) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [
      { provide: HttpClient, useValue: http },
      { provide: AuthStore, useValue: { isAuthenticated: () => true, sessionEpoch: session, can: () => audit() } },
      { provide: FeedbackService, useValue: feedback },
    ] });
    const store = TestBed.runInInjectionContext(() => new NotificationStore());
    TestBed.tick();
    store.refresh();
    expect(store.moderationBadge()).toBe('7');
    session.set(1);
    expect(store.moderationBadge()).toBe('');
    TestBed.tick();
    expect(store.moderationPending()).toBe(3);
    expect(store.moderationBadge()).toBe('3');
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

  it('marks a known notification outside the bell list and adjusts the badge', () => {
    const http = { post: jest.fn().mockReturnValue(of(void 0)) };
    const store = buildStore(http);
    store.unread.set(3);
    const known = item(42, false);
    const onSuccess = jest.fn();

    store.markRead(42, { known, onSuccess });

    expect(http.post).toHaveBeenCalledWith('/api/notifications/42/read', {});
    expect(store.unread()).toBe(2);
    expect(store.recent()).toEqual([]);
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('notifies the page and restores the count when an outside mark fails', () => {
    const http = { post: jest.fn().mockReturnValue(throwError(() => new Error('down'))) };
    const store = buildStore(http);
    store.unread.set(1);
    const onError = jest.fn();

    store.markRead(42, { known: item(42, false), onError });

    expect(store.unread()).toBe(1);
    expect(onError).toHaveBeenCalledTimes(1);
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
      get: jest.fn().mockReturnValue(of({ count: 0 })),
      post: jest.fn().mockReturnValue(of(void 0)),
    };
    const store = buildStore(http);
    store.recent.set([item(1, false), item(2, false)]);
    store.unread.set(2);

    store.markAllRead();

    expect(store.unread()).toBe(0);
    expect(store.recent().every((entry) => entry.read)).toBe(true);
  });

  it('restores only a failed removal without undoing other changes to the bell list', () => {
    const pending = new Subject<void>();
    const http = { delete: jest.fn().mockReturnValue(pending.asObservable()) };
    const store = buildStore(http);
    store.recent.set([item(1, false), item(2, true)]);
    store.unread.set(1);
    const onError = jest.fn();

    store.remove(1, { known: item(1, false), onError });
    expect(store.unread()).toBe(0);
    store.recent.set([item(3, true)]); // another update arrives while the deletion is in flight
    pending.error(new Error('down'));

    expect(store.recent().map((entry) => entry.id)).toEqual([1, 3]);
    expect(store.unread()).toBe(1);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('removes a known unread notification that is not in the bell list', () => {
    const http = { delete: jest.fn().mockReturnValue(of(void 0)) };
    const store = buildStore(http);
    store.unread.set(2);
    const onSuccess = jest.fn();

    store.remove(42, { known: item(42, false), onSuccess });

    expect(http.delete).toHaveBeenCalledWith('/api/notifications/42');
    expect(store.unread()).toBe(1);
    expect(onSuccess).toHaveBeenCalledTimes(1);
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
  it('ignores count responses started before a write and reconciles after it commits', () => {
    const oldCount = new Subject<{ count: number }>();
    const freshCount = new Subject<{ count: number }>();
    const save = new Subject<void>();
    let countRequests = 0;
    const http = {
      get: jest.fn((url: string) => url === '/api/notifications/unread-count'
        ? (++countRequests === 1 ? oldCount : freshCount) : NEVER),
      post: jest.fn().mockReturnValue(save),
    };
    const store = buildStore(http);
    store.unread.set(1);
    store.recent.set([item(7, false)]);
    store.refresh(); // starts a count GET which sees the old server state
    store.markRead(7);
    expect(store.unread()).toBe(0);

    // Navigation/SSE refreshes during the write must not overwrite optimism.
    store.refreshQuiet();
    expect(countRequests).toBe(1);
    save.next();
    save.complete(); // a fresh GET is issued after the server has committed
    expect(countRequests).toBe(2);
    freshCount.next({ count: 0 });
    oldCount.next({ count: 1 }); // the earlier, slower response arrives last
    expect(store.unread()).toBe(0);
  });

  it('does not resurrect a removed row when an overlapping mark-all fails', () => {
    const bulk = new Subject<void>();
    const deletion = new Subject<void>();
    const http = {
      post: jest.fn().mockReturnValue(bulk),
      delete: jest.fn().mockReturnValue(deletion),
    };
    const store = buildStore(http);
    store.recent.set([item(1, false), item(2, false)]);
    store.unread.set(2);

    store.markAllRead();
    store.remove(1, { known: item(1, false) });
    deletion.next();
    deletion.complete();
    bulk.error(new Error('down'));

    expect(store.recent().map((entry) => entry.id)).toEqual([2]);
    expect(feedback.error).toHaveBeenCalledWith('No se pudieron marcar todas las notificaciones.');
  });

  it('coalesces simultaneous reads of the same row and informs both surfaces', () => {
    const save = new Subject<void>();
    const http = { post: jest.fn().mockReturnValue(save) };
    const store = buildStore(http);
    store.unread.set(2);
    const first = jest.fn();
    const second = jest.fn();
    store.markRead(42, { known: item(42, false), onSuccess: first });
    store.markRead(42, { known: item(42, false), onSuccess: second });

    expect(http.post).toHaveBeenCalledTimes(1);
    expect(store.unread()).toBe(1);
    save.next();
    save.complete();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('does not decrement twice when a pending read is followed by deletion', () => {
    const read = new Subject<void>();
    const deletion = new Subject<void>();
    const store = buildStore({ post: jest.fn().mockReturnValue(read), delete: jest.fn().mockReturnValue(deletion) });
    store.unread.set(2);
    store.markRead(42, { known: item(42, false) });
    store.remove(42, { known: item(42, false) });

    expect(store.unread()).toBe(1);
    read.next(); read.complete();
    deletion.next(); deletion.complete();
  });

  it('never applies a previous session’s late response or write failure to a new member', () => {
    const save = new Subject<void>();
    const oldCount = new Subject<{ count: number }>();
    const newCount = new Subject<{ count: number }>();
    let countRequests = 0;
    const http = {
      get: jest.fn((url: string) => url === '/api/notifications/unread-count'
        ? (++countRequests === 1 ? oldCount : newCount) : NEVER),
      post: jest.fn().mockReturnValue(save),
    };
    const store = buildStore(http);
    store.refresh();
    store.unread.set(1);
    store.markRead(1, { known: item(1, false) });
    authenticated = false;
    sessionEpoch++;
    store.refresh();
    authenticated = true;
    sessionEpoch++;
    store.refresh();
    newCount.next({ count: 4 });
    oldCount.next({ count: 99 });
    save.error(new Error('old session'));

    expect(store.unread()).toBe(4);
    expect(feedback.error).not.toHaveBeenCalled();
  });

});
