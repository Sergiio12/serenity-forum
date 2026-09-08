import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Live notification channel (SSE). One EventSource per session: the backend
 * pushes the instant someone replies, reacts or writes. The service is
 * deliberately passive — it owns the connection lifecycle and re-emits the
 * event names on {@link events}; the application shell decides what to
 * refresh, which keeps the dependency graph free of cycles.
 * Reconnection is native to EventSource; the token rides on the query string
 * because browsers cannot attach headers to EventSource.
 */
@Injectable({ providedIn: 'root' })
export class NotificationStreamService {

  /** Event names pushed by the backend while the stream is open. */
  readonly events = new Subject<'notification' | 'refresh'>();

  private source: EventSource | null = null;
  private boundToken: string | null = null;

  /**
   * Opens (or re-opens) the stream for the given session token; `null`
   * closes it. Receives the token instead of reading the store so the
   * dependency graph stays acyclic.
   */
  sync(token: string | null): void {
    if (!token) {
      this.close();
      return;
    }
    if (this.source && this.boundToken === token) {
      return;
    }
    this.close();
    this.boundToken = token;
    this.source = new EventSource(`/api/notifications/stream?token=${encodeURIComponent(token)}`);
    this.source.addEventListener('notification', () => this.events.next('notification'));
    this.source.addEventListener('refresh', () => this.events.next('refresh'));
    this.source.onerror = () => {
      // The browser retries on its own; nothing to rebuild here.
    };
  }

  /** Closes the stream (logout, expired session). */
  close(): void {
    this.source?.close();
    this.source = null;
    this.boundToken = null;
  }
}
