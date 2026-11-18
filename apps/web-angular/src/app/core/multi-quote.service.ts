import { Injectable, computed, inject, signal } from '@angular/core';

import { AuthStore } from './auth-store';
import { Post } from './models/api.models';
import { sessionIdentity } from './session-identity';

interface QuoteContext { threadId: number; session: string }
const EMPTY: ReadonlyMap<number, Post> = new Map();

/** A thread view owns its selection; it never follows another thread or session. */
@Injectable()
export class MultiQuoteService {
  private readonly auth = inject(AuthStore);
  private readonly context = signal<QuoteContext | null>(null);
  private readonly selected = signal<ReadonlyMap<number, Post>>(EMPTY);
  private readonly visible = computed(() => {
    const context = this.context();
    return context && context.session === sessionIdentity(this.auth) ? this.selected() : EMPTY;
  });

  /** Number of selected messages, hidden immediately on a session change. */
  readonly count = computed(() => this.visible().size);

  /** The numeric id stays stable across public-key URLs and pages of one thread. */
  selectThread(threadId: number): void {
    const session = sessionIdentity(this.auth);
    const previous = this.context();
    if (previous?.threadId !== threadId || previous.session !== session) {
      this.selected.set(EMPTY);
      this.context.set({ threadId, session });
    }
  }

  has(postId: number): boolean { return this.visible().has(postId); }

  /** Adds or removes a message from the current selection. */
  toggle(post: Post): void {
    const context = this.context();
    if (!context || !this.auth.isAuthenticated()) { return; }
    this.selectThread(context.threadId);
    const next = new Map(this.selected());
    if (next.has(post.id)) { next.delete(post.id); } else { next.set(post.id, post); }
    this.selected.set(next);
  }

  clear(): void { this.selected.set(EMPTY); }

  /** Renders selected messages as attributed blockquotes in selection order. */
  renderQuotes(): string {
    const parts: string[] = [];
    for (const post of this.visible().values()) {
      const quoted = post.content.split('\n').map((line) => '> ' + line).join('\n');
      parts.push('> @' + post.author.username + ' escribió:\n' + quoted);
    }
    return parts.length === 0 ? '' : parts.join('\n\n') + '\n\n';
  }
}
