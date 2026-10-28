import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { finalize } from 'rxjs';

import { AppNotification, Page } from './models/api.models';
import { AuthStore } from './auth-store';
import { FeedbackService } from './feedback.service';
import { I18nService } from './i18n/i18n.service';

/** Breakdown of what waits for a staff verdict, as `/api/moderation/pending-count` returns it. */
export interface ModerationQueues {
  reports: number;
  appeals: number;
  quarantined: number;
}

/** The full page can act on a notification that is not in the bell's short list. */
interface NotificationWriteOptions {
  known?: AppNotification;
  onError?: () => void;
  onSuccess?: () => void;
}

/**
 * The single source of truth for notifications on the client: the bell badge,
 * the dropdown of recent items and the full notifications page all read from
 * this store. Reads hit the API; writes are optimistic and roll back on
 * failure, so the badge never waits for a round trip.
 */
@Injectable({ providedIn: 'root' })
export class NotificationStore {

  /** Unread notifications (the badge). */
  readonly unread = signal(0);
  /** Unread private messages across active conversations (the envelope badge). */
  readonly conversations = signal(0);
  /** Items awaiting a staff verdict: reports, appeals and held messages (staff only). */
  readonly moderationPending = signal(0);
  /** The same figure split by queue, for the staff bar (staff only). */
  readonly moderationQueues = signal<ModerationQueues>({ reports: 0, appeals: 0, quarantined: 0 });
  /** A zero is meaningful only after the server has returned the per-queue breakdown. */
  readonly moderationQueuesLoaded = signal(false);
  /** Newest page of notifications for the bell dropdown. */
  readonly recent = signal<AppNotification[]>([]);
  /** True while the initial load of the recent page is in flight. */
  readonly loading = signal(false);
  /** Set when the recent page could not be loaded. */
  readonly failed = signal(false);

  /** Badge label: "99+" past one hundred. */
  readonly badge = computed(() => (this.unread() > 99 ? '99+' : this.unread() > 0 ? String(this.unread()) : ''));
  readonly conversationBadge = computed(() =>
    (this.conversations() > 99 ? '99+' : this.conversations() > 0 ? String(this.conversations()) : ''));
  readonly moderationBadge = computed(() =>
    (this.moderationPending() > 99 ? '99+' : this.moderationPending() > 0 ? String(this.moderationPending()) : ''));

  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthStore);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);

  // SSE and navigation refreshes may start before an optimistic write commits.
  // Do not let those older responses resurrect unread items or a stale badge.
  private session = this.auth.sessionEpoch();
  private revision = 0;
  private writeSerial = 0;
  private pendingWrites = 0;
  private pendingAll = 0;
  private countRequest = 0;
  private recentRequest = 0;
  private recentRequested = false;
  private readonly pendingReads = new Map<number, NotificationWriteOptions[]>();

  /**
   * Silent refresh for live pushes: updates counters and the bell list
   * without flashing the loading skeleton.
   */
  refreshQuiet(): void {
    this.syncSession();
    if (!this.auth.isAuthenticated()) {
      return;
    }
    this.fetchCount();
    this.refreshConversations();
    this.fetchRecent(false);
    this.refreshModeration();
  }

  /** Reloads the counters and the recent page (poll + navigation + after writes). */
  refresh(): void {
    this.syncSession();
    if (!this.auth.isAuthenticated()) {
      this.clearState();
      return;
    }
    this.fetchCount();
    const session = this.session;
    this.http.get<{ count: number }>('/api/conversations/unread-count').subscribe({
      next: (result) => { if (this.isCurrentSession(session)) { this.conversations.set(result.count); } },
      error: () => { if (this.isCurrentSession(session)) { this.conversations.set(0); } },
    });
    this.refreshModeration();
  }

  /**
   * The staff queue badge. Only who may read the audit asks (the endpoint is
   * 403 for anybody else) and a failure leaves the badge as it was: it is a
   * hint, the console itself is the source of truth.
   */
  private refreshModeration(): void {
    if (!this.auth.can('moderation.audit')) {
      this.moderationPending.set(0);
      this.moderationQueues.set({ reports: 0, appeals: 0, quarantined: 0 });
      this.moderationQueuesLoaded.set(false);
      return;
    }
    const session = this.session;
    this.http.get<ModerationQueues & { count: number }>('/api/moderation/pending-count').subscribe({
      next: (result) => {
        if (!this.isCurrentSession(session)) { return; }
        this.moderationPending.set(result.count);
        this.moderationQueuesLoaded.set(typeof result.reports === 'number'
          && typeof result.appeals === 'number' && typeof result.quarantined === 'number');
        this.moderationQueues.set({
          reports: result.reports ?? 0, appeals: result.appeals ?? 0, quarantined: result.quarantined ?? 0,
        });
      },
      error: () => undefined,
    });
  }

  /**
   * Re-reads only the private-message counter. Called when a conversation
   * has just been opened, so the «Mensajes» badge drops at once instead of
   * waiting for the next poll.
   */
  refreshConversations(): void {
    this.syncSession();
    if (!this.auth.isAuthenticated()) {
      this.conversations.set(0);
      return;
    }
    const session = this.session;
    this.http.get<{ count: number }>('/api/conversations/unread-count').subscribe({
      next: (result) => { if (this.isCurrentSession(session)) { this.conversations.set(result.count); } },
      error: () => undefined,
    });
  }

  /** Loads the recent page for the bell dropdown. */
  loadRecent(): void {
    this.syncSession();
    if (this.auth.isAuthenticated()) {
      this.fetchRecent(true);
    }
  }

  /** Marks one notification as read, optimistically, even outside the bell's recent page. */
  markRead(id: number, options: NotificationWriteOptions = {}): void {
    this.syncSession();
    if (!this.auth.isAuthenticated()) { return; }
    const pending = this.pendingReads.get(id);
    if (pending) {
      // A second surface can act on the same stale row while the first write is pending.
      pending.push(options);
      return;
    }
    const listed = this.recent().find((item) => item.id === id);
    const known = options.known?.id === id ? options.known : undefined;
    const target = listed ?? known;
    if (!target || ((listed?.read || known?.read) && this.pendingAll === 0)) {
      options.onSuccess?.();
      return;
    }
    const counted = this.pendingAll === 0 && this.unread() > 0;
    const write = this.beginWrite();
    const listeners = [options];
    this.pendingReads.set(id, listeners);
    this.patchLocal(id, { read: true });
    if (counted) {
      this.unread.update((count) => Math.max(0, count - 1));
    }
    this.http.post(`/api/notifications/${id}/read`, {}).pipe(finalize(() => {
      if (this.pendingReads.get(id) === listeners) { this.pendingReads.delete(id); }
      this.finishWrite(write.session);
    })).subscribe({
      next: () => {
        if (this.isCurrentSession(write.session)) { listeners.forEach((listener) => listener.onSuccess?.()); }
      },
      error: () => {
        if (!this.isCurrentSession(write.session)) { return; }
        if (write.serial === this.writeSerial) {
          this.patchLocal(id, { read: false });
          if (counted) { this.unread.update((count) => count + 1); }
        }
        this.feedback.error(this.i18n.t('No se pudo marcar la notificación como leída.'));
        listeners.forEach((listener) => listener.onError?.());
      },
    });
  }

  /** Marks everything as read, optimistically. */
  markAllRead(options: NotificationWriteOptions = {}): void {
    this.syncSession();
    if (!this.auth.isAuthenticated()) { return; }
    const beforeRecent = this.recent();
    const beforeUnread = this.unread();
    const write = this.beginWrite();
    this.pendingAll++;
    this.recent.update((items) => items.map((item) => ({ ...item, read: true })));
    this.unread.set(0);
    this.http.post('/api/notifications/read-all', {}).pipe(finalize(() => {
      if (this.isCurrentSession(write.session)) { this.pendingAll--; }
      this.finishWrite(write.session);
    })).subscribe({
      next: () => { if (this.isCurrentSession(write.session)) { options.onSuccess?.(); } },
      error: () => {
        if (!this.isCurrentSession(write.session)) { return; }
        if (write.serial === this.writeSerial) {
          // Do not resurrect rows that disappeared independently while the request was in flight.
          const previous = new Map(beforeRecent.map((item) => [item.id, item.read]));
          this.recent.update((items) => items.map((item) => previous.has(item.id)
            ? { ...item, read: previous.get(item.id)! } : item));
          this.unread.set(beforeUnread);
        }
        this.feedback.error(this.i18n.t('No se pudieron marcar todas las notificaciones.'));
        options.onError?.();
      },
    });
  }

  /** Removes one notification from the list, optimistically. */
  remove(id: number, options: NotificationWriteOptions = {}): void {
    this.syncSession();
    if (!this.auth.isAuthenticated()) { return; }
    const beforeRecent = this.recent();
    const index = beforeRecent.findIndex((item) => item.id === id);
    const listed = beforeRecent[index];
    const known = options.known?.id === id ? options.known : undefined;
    const target = listed ?? known;
    const counted = !!target && !listed?.read && !known?.read && !this.pendingReads.has(id)
      && this.pendingAll === 0 && this.unread() > 0;
    const write = this.beginWrite();
    this.recent.update((items) => items.filter((item) => item.id !== id));
    if (counted) {
      this.unread.update((count) => Math.max(0, count - 1));
    }
    this.http.delete(`/api/notifications/${id}`).pipe(finalize(() => this.finishWrite(write.session))).subscribe({
      next: () => { if (this.isCurrentSession(write.session)) { options.onSuccess?.(); } },
      error: () => {
        if (!this.isCurrentSession(write.session)) { return; }
        if (write.serial === this.writeSerial) {
          // Restore only this item: another recent notification may have changed meanwhile.
          if (index >= 0) {
            const previous = beforeRecent[index];
            this.recent.update((items) => {
              if (items.some((item) => item.id === id)) { return items; }
              const restored = [...items];
              restored.splice(Math.min(index, restored.length), 0, previous);
              return restored;
            });
          }
          if (counted) { this.unread.update((count) => count + 1); }
        }
        this.feedback.error(this.i18n.t('No se pudo eliminar la notificación.'));
        options.onError?.();
      },
    });
  }

  /** Count and bell reads begun before a write are discarded; the last write revalidates both. */
  private fetchCount(): void {
    if (this.pendingWrites > 0) { return; }
    const request = ++this.countRequest;
    const revision = this.revision;
    const session = this.session;
    const current = () => request === this.countRequest && revision === this.revision
      && this.pendingWrites === 0 && this.isCurrentSession(session);
    this.http.get<{ count: number }>('/api/notifications/unread-count').subscribe({
      next: (result) => { if (current()) { this.unread.set(result.count); } },
      // A transient failure must not pretend that everything was read.
      error: () => undefined,
    });
  }

  private fetchRecent(visible: boolean): void {
    this.recentRequested = true;
    if (visible) {
      this.loading.set(true);
      this.failed.set(false);
    }
    if (this.pendingWrites > 0) { return; }
    const request = ++this.recentRequest;
    const revision = this.revision;
    const session = this.session;
    const current = () => request === this.recentRequest && revision === this.revision
      && this.pendingWrites === 0 && this.isCurrentSession(session);
    this.http.get<Page<AppNotification>>('/api/notifications', {
      params: { page: '0', size: '8' },
    }).subscribe({
      next: (page) => {
        if (!current()) { return; }
        this.recent.set(page.items);
        this.loading.set(false);
        this.failed.set(false);
      },
      error: () => {
        if (current() && this.loading()) {
          this.loading.set(false);
          this.failed.set(true);
        }
      },
    });
  }

  private beginWrite(): { session: number; serial: number } {
    this.revision++;
    this.pendingWrites++;
    return { session: this.session, serial: ++this.writeSerial };
  }

  private finishWrite(session: number): void {
    if (!this.isCurrentSession(session)) { return; }
    this.pendingWrites--;
    this.revision++;
    if (this.pendingWrites === 0) {
      this.fetchCount();
      if (this.recentRequested) { this.fetchRecent(false); }
    }
  }

  /** Ignore responses from a previous login, including a write finishing after sign-out. */
  private isCurrentSession(session: number): boolean {
    return this.auth.isAuthenticated() && this.auth.sessionEpoch() === session;
  }

  private syncSession(): void {
    const session = this.auth.sessionEpoch();
    if (session !== this.session) {
      this.session = session;
      this.revision++;
      this.pendingWrites = 0;
      this.pendingAll = 0;
      this.pendingReads.clear();
      this.recentRequested = false;
      this.clearState();
    }
  }

  private clearState(): void {
    this.unread.set(0);
    this.conversations.set(0);
    this.moderationPending.set(0);
    this.moderationQueues.set({ reports: 0, appeals: 0, quarantined: 0 });
    this.moderationQueuesLoaded.set(false);
    this.recent.set([]);
    this.loading.set(false);
    this.failed.set(false);
  }

  private patchLocal(id: number, patch: Partial<AppNotification>): void {
    this.recent.update((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }
}
