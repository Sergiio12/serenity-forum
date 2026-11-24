import { Injectable, effect, inject } from '@angular/core';
import { Subject } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConversationMessage } from '../../core/models/api.models';

interface DraftEntry {
  text: string;
  version: number;
  failed: boolean;
  pending: { id: number; version: number; text: string } | null;
}

/** An opaque reference to one send, bound to the session that started it. */
export interface PrivateSendTicket {
  conversationId: number;
  generation: number;
  id: number;
}

export type PrivateSendResult = {
  conversationId: number;
  submittedText: string;
  cleared: boolean;
} & ({ message: ConversationMessage } | { error: unknown });

/**
 * Private drafts live only in memory, never in browser storage. They survive
 * SPA navigation, but not a reload, logout or a change of session. A pending
 * send belongs to its original session and conversation even if its view is
 * destroyed before the HTTP response arrives.
 */
@Injectable({ providedIn: 'root' })
export class PrivateConversationDrafts {
  private readonly auth = inject(AuthStore);
  private readonly entries = new Map<number, DraftEntry>();
  private readonly resultSubject = new Subject<PrivateSendResult>();
  readonly results = this.resultSubject.asObservable();

  private epoch: number | null = null;
  private token: string | null = null;
  private generation = 0;
  private nextId = 0;

  constructor() {
    // Also wipe drafts when the session ends while no conversation is open.
    effect(() => { this.bindSession(); });
  }

  load(conversationId: number): string {
    return this.bindSession() ? this.entries.get(conversationId)?.text ?? '' : '';
  }

  save(conversationId: number, text: string): void {
    if (!this.bindSession()) { return; }
    let entry = this.entries.get(conversationId);
    if (!entry) {
      if (!text.trim()) { return; }
      entry = { text: '', version: 0, failed: false, pending: null };
      this.entries.set(conversationId, entry);
    }
    if (entry.text !== text) {
      entry.text = text;
      entry.version++;
    }
    if (!text.trim() && !entry.pending) { this.entries.delete(conversationId); }
  }

  clear(conversationId: number): void {
    if (this.bindSession()) { this.entries.delete(conversationId); }
  }

  isSending(conversationId: number): boolean {
    return this.bindSession() && !!this.entries.get(conversationId)?.pending;
  }

  /** Reports a failure once, when the member is actually back in that conversation. */
  takeFailure(conversationId: number): boolean {
    if (!this.bindSession()) { return false; }
    const entry = this.entries.get(conversationId);
    if (!entry?.failed) { return false; }
    entry.failed = false;
    return true;
  }

  /** Refuses a second send for the same conversation while the first is in flight. */
  begin(conversationId: number, text: string): PrivateSendTicket | null {
    if (!this.bindSession() || !text.trim() || this.isSending(conversationId)) { return null; }
    this.save(conversationId, text);
    const entry = this.entries.get(conversationId)!;
    const id = ++this.nextId;
    entry.failed = false;
    entry.pending = { id, version: entry.version, text };
    return { conversationId, generation: this.generation, id };
  }

  /**
   * Only a confirmation for the same session and unchanged draft can clear
   * it. Text edited during the request remains available for the next reply.
   */
  finish(ticket: PrivateSendTicket, outcome: { message: ConversationMessage } | { error: unknown }): void {
    if (!this.bindSession() || ticket.generation !== this.generation) { return; }
    const entry = this.entries.get(ticket.conversationId);
    const pending = entry?.pending;
    if (!entry || !pending || pending.id !== ticket.id) { return; }
    entry.pending = null;
    entry.failed = 'error' in outcome;
    const cleared = 'message' in outcome && entry.version === pending.version;
    if (cleared) { entry.text = ''; }
    if (!entry.text.trim()) { this.entries.delete(ticket.conversationId); }
    this.resultSubject.next({
      conversationId: ticket.conversationId,
      submittedText: pending.text,
      cleared,
      ...outcome,
    });
  }

  private bindSession(): boolean {
    const epoch = this.auth.sessionEpoch();
    const token = this.auth.token();
    if (epoch !== this.epoch || token !== this.token) {
      this.entries.clear();
      this.epoch = epoch;
      this.token = token;
      this.generation++;
    }
    return token !== null;
  }
}
