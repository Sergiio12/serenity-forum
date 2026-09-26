import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Live notification channel (SSE). One EventSource per session: the backend
 * pushes the instant someone replies, reacts or writes. The service is
 * deliberately passive — it owns the connection lifecycle and re-emits the
 * event names on {@link events}; the application shell decides what to
 * refresh, which keeps the dependency graph free of cycles.
 *
 * Browsers cannot attach headers to an EventSource, so the session never
 * travels on the URL: before opening the channel we exchange the bearer
 * token —carried as a header by the HTTP interceptor— for a single-use,
 * seconds-lived ticket, and only that throwaway reference touches the
 * stream URL. EventSource retries the very same address after a drop, and
 * that address is already dead by then, so every reconnect goes through a
 * fresh ticket here instead of the browser's native retry.
 */
@Injectable({ providedIn: 'root' })
export class NotificationStreamService {

  /** Event names pushed by the backend while the stream is open. */
  readonly events = new Subject<'notification' | 'refresh'>();

  private readonly http = inject(HttpClient);

  private source: EventSource | null = null;
  private boundToken: string | null = null;
  private reopenTimer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;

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
    if (this.boundToken === token) {
      return;
    }
    this.close();
    this.boundToken = token;
    this.open();
  }

  /** Closes the stream (logout, expired session). */
  close(): void {
    this.generation++;
    this.source?.close();
    this.source = null;
    this.boundToken = null;
    if (this.reopenTimer !== null) {
      clearTimeout(this.reopenTimer);
      this.reopenTimer = null;
    }
  }

  /**
   * Trades the session for a single-use ticket and opens the channel with
   * it. Every attempt carries its generation, so a late answer after a
   * logout or a token switch is discarded instead of reviving a dead bind.
   */
  private open(): void {
    const token = this.boundToken;
    if (token === null) {
      return;
    }
    const attempt = this.generation;
    this.http.post<{ ticket: string }>('/api/notifications/stream-ticket', {}).subscribe({
      next: ({ ticket }) => {
        if (this.boundToken !== token || this.generation !== attempt) {
          return;
        }
        const source = new EventSource(
            `/api/notifications/stream?ticket=${encodeURIComponent(ticket)}`);
        this.source = source;
        source.addEventListener('notification', () => this.events.next('notification'));
        source.addEventListener('refresh', () => this.events.next('refresh'));
        source.onerror = () => {
          // The browser gives up on its own after the ticket URL answers an
          // error; a reconnect always asks for a brand new ticket.
          if (source.readyState === EventSource.CLOSED && this.source === source) {
            this.source = null;
            this.scheduleReopen(token, attempt);
          }
        };
      },
      error: () => this.scheduleReopen(token, attempt),
    });
  }

  /** Retries the handshake quietly every few seconds while the session lives. */
  private scheduleReopen(token: string, attempt: number): void {
    if (this.reopenTimer !== null || this.generation !== attempt || this.boundToken !== token) {
      return;
    }
    this.reopenTimer = setTimeout(() => {
      this.reopenTimer = null;
      this.open();
    }, 5000);
  }
}
