import { Injectable, signal } from '@angular/core';

import { Post } from './models/api.models';

/**
 * Multi-quote selection state, the XenForo way: pick several messages while
 * reading and pour them all into the composer at once. Selection is per
 * thread and cleared when it is inserted or dismissed.
 */
@Injectable({ providedIn: 'root' })
export class MultiQuoteService {
  private readonly selected = signal<ReadonlyMap<number, Post>>(new Map());

  /** Number of selected messages. */
  readonly count = signal(0);

  /** Whether a message is part of the current selection. */
  has(postId: number): boolean {
    return this.selected().has(postId);
  }

  /** Adds or removes a message from the selection. */
  toggle(post: Post): void {
    const next = new Map(this.selected());
    if (next.has(post.id)) {
      next.delete(post.id);
    } else {
      next.set(post.id, post);
    }
    this.selected.set(next);
    this.count.set(next.size);
  }

  /** Empties the selection. */
  clear(): void {
    this.selected.set(new Map());
    this.count.set(0);
  }

  /**
   * Renders every selected message as a blockquote with attribution, in
   * selection order, ready for the composer.
   */
  renderQuotes(): string {
    const parts: string[] = [];
    for (const post of this.selected().values()) {
      const quoted = post.content.split('\n').map((line) => '> ' + line).join('\n');
      parts.push('> @' + post.author.username + ' escribió:\n' + quoted);
    }
    return parts.length === 0 ? '' : parts.join('\n\n') + '\n\n';
  }
}
