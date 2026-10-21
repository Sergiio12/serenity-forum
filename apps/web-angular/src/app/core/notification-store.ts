import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';

import { AppNotification, Page } from './models/api.models';
import { AuthStore } from './auth-store';
import { FeedbackService } from './feedback.service';

/** Breakdown of what waits for a staff verdict, as `/api/moderation/pending-count` returns it. */
export interface ModerationQueues {
  reports: number;
  appeals: number;
  quarantined: number;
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
  /** Unread private conversations (the envelope badge). */
  readonly conversations = signal(0);
  /** Items awaiting a staff verdict: reports, appeals and held messages (staff only). */
  readonly moderationPending = signal(0);
  /** The same figure split by queue, for the staff bar (staff only). */
  readonly moderationQueues = signal<ModerationQueues>({ reports: 0, appeals: 0, quarantined: 0 });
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

  /**
   * Silent refresh for live pushes: updates counters and the bell list
   * without flashing the loading skeleton.
   */
  refreshQuiet(): void {
    if (!this.auth.isAuthenticated()) {
      return;
    }
    this.http.get<{ count: number }>('/api/notifications/unread-count').subscribe({
      next: (result) => this.unread.set(result.count),
      error: () => undefined,
    });
    this.http.get<{ count: number }>('/api/conversations/unread-count').subscribe({
      next: (result) => this.conversations.set(result.count),
      error: () => undefined,
    });
    this.http.get<Page<AppNotification>>('/api/notifications?page=0&size=10').subscribe({
      next: (page) => this.recent.set(page.items),
      error: () => undefined,
    });
    this.refreshModeration();
  }

  /** Reloads the counters and the recent page (poll + navigation + after writes). */
  refresh(): void {
    if (!this.auth.isAuthenticated()) {
      this.unread.set(0);
      this.conversations.set(0);
      this.moderationPending.set(0);
      this.moderationQueues.set({ reports: 0, appeals: 0, quarantined: 0 });
      this.recent.set([]);
      this.failed.set(false);
      return;
    }
    this.http.get<{ count: number }>('/api/notifications/unread-count').subscribe({
      next: (result) => this.unread.set(result.count),
      error: () => this.unread.set(0),
    });
    this.http.get<{ count: number }>('/api/conversations/unread-count').subscribe({
      next: (result) => this.conversations.set(result.count),
      error: () => this.conversations.set(0),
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
      return;
    }
    this.http.get<ModerationQueues & { count: number }>('/api/moderation/pending-count').subscribe({
      next: (result) => {
        this.moderationPending.set(result.count);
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
    if (!this.auth.isAuthenticated()) {
      this.conversations.set(0);
      return;
    }
    this.http.get<{ count: number }>('/api/conversations/unread-count').subscribe({
      next: (result) => this.conversations.set(result.count),
      error: () => undefined,
    });
  }

  /** Loads the recent page for the bell dropdown. */
  loadRecent(): void {
    if (!this.auth.isAuthenticated()) {
      return;
    }
    this.loading.set(true);
    this.failed.set(false);
    this.http.get<Page<AppNotification>>('/api/notifications', {
      params: { page: '0', size: '8' },
    }).subscribe({
      next: (page) => {
        this.recent.set(page.items);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  /** Marks one notification as read, optimistically. */
  markRead(id: number): void {
    const before = this.recent();
    const target = before.find((item) => item.id === id);
    if (!target || target.read) {
      return;
    }
    this.patchLocal(id, { read: true });
    this.unread.update((count) => Math.max(0, count - 1));
    this.http.post(`/api/notifications/${id}/read`, {}).subscribe({
      error: () => {
        this.patchLocal(id, { read: false });
        this.unread.update((count) => count + 1);
        this.feedback.error('No se pudo marcar la notificación como leída.');
      },
    });
  }

  /** Marks everything as read, optimistically. */
  markAllRead(): void {
    const beforeRecent = this.recent();
    const beforeUnread = this.unread();
    this.recent.update((items) => items.map((item) => ({ ...item, read: true })));
    this.unread.set(0);
    this.http.post('/api/notifications/read-all', {}).subscribe({
      error: () => {
        this.recent.set(beforeRecent);
        this.unread.set(beforeUnread);
        this.feedback.error('No se pudieron marcar todas las notificaciones.');
      },
    });
  }

  /** Removes one notification from the list, optimistically. */
  remove(id: number): void {
    const beforeRecent = this.recent();
    const target = beforeRecent.find((item) => item.id === id);
    const beforeUnread = this.unread();
    this.recent.update((items) => items.filter((item) => item.id !== id));
    if (target && !target.read) {
      this.unread.update((count) => Math.max(0, count - 1));
    }
    this.http.delete(`/api/notifications/${id}`).subscribe({
      error: () => {
        this.recent.set(beforeRecent);
        this.unread.set(beforeUnread);
        this.feedback.error('No se pudo eliminar la notificación.');
      },
    });
  }

  private patchLocal(id: number, patch: Partial<AppNotification>): void {
    this.recent.update((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }
}
