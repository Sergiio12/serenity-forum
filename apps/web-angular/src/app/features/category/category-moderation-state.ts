import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ThreadListItem } from '../../core/models/api.models';
import { sessionIdentity } from '../../core/session-identity';

export interface CategoryModerationToken { slug: string; page: number; session: string; signal: AbortSignal }
interface CategoryModerationPage {
  slug: () => string;
  page: () => number;
  items: () => readonly ThreadListItem[];
  ready: () => boolean;
  refresh: () => void;
  refreshViewer: () => void;
  clearSelection: () => void;
}

export const categoryModerationKey = (slug: string): string => JSON.stringify(['category-moderation', slug]);

/** A finished write can make a listing stale even if the moderator has already left it. */
@Injectable({ providedIn: 'root' })
export class CategoryModerationChanges {
  private readonly dirty = new Set<string>();
  private readonly updates = new Subject<string>();
  readonly changed = this.updates.asObservable();

  invalidate(slug: string): void { this.dirty.add(slug); this.updates.next(slug); }
  consume(slug: string): boolean { return this.dirty.delete(slug); }
}

/** Confirmation and result callbacks belong to one loaded listing and one session. */
@Injectable()
export class CategoryModerationView {
  private readonly auth = inject(AuthStore);
  private readonly destroy = inject(DestroyRef);
  private readonly changes = inject(CategoryModerationChanges);
  private controller = new AbortController();
  private readonly context = signal(this.controller.signal);
  private identity = sessionIdentity(this.auth);
  private granted = this.auth.canModerateContent();
  private page: CategoryModerationPage | null = null;

  constructor() {
    this.changes.changed.pipe(takeUntilDestroyed(this.destroy)).subscribe((slug) => this.refreshIfVisible(slug));
    effect(() => {
      const identity = sessionIdentity(this.auth);
      const granted = this.auth.canModerateContent();
      untracked(() => {
        if (identity === this.identity && granted === this.granted) { return; }
        this.identity = identity; this.granted = granted;
        this.resetContext();
        this.page?.clearSelection();
        // The listing itself may differ by viewer or permission; discard any
        // previous account's in-flight read before showing it to this one.
        this.page?.refreshViewer();
      });
    });
    this.destroy.onDestroy(() => { this.controller.abort(); this.page = null; });
  }

  connect(page: CategoryModerationPage): void { this.page = page; }
  items(): readonly ThreadListItem[] { return this.page?.items() ?? []; }
  contextSignal(): AbortSignal { return this.context(); }

  /** Invalidate questions before a route change, filter, page change or reload. */
  resetContext(): void {
    this.controller.abort();
    this.controller = new AbortController();
    this.context.set(this.controller.signal);
  }

  loaded(): void {
    const slug = this.page?.slug();
    if (slug) { this.refreshIfVisible(slug); }
  }

  capture(): CategoryModerationToken | null {
    const page = this.page;
    const identity = sessionIdentity(this.auth);
    if (!page || !page.slug() || !page.ready() || !this.auth.isAuthenticated() || !this.granted
        || !this.auth.canModerateContent() || identity !== this.identity || this.destroy.destroyed) { return null; }
    return { slug: page.slug(), page: page.page(), session: identity, signal: this.controller.signal };
  }

  current(token: CategoryModerationToken): boolean {
    const page = this.page;
    return !this.destroy.destroyed && !token.signal.aborted && token.signal === this.controller.signal
      && !!page && page.slug() === token.slug && page.page() === token.page && page.ready()
      && this.auth.isAuthenticated() && this.granted && this.auth.canModerateContent()
      && this.identity === token.session && sessionIdentity(this.auth) === token.session;
  }

  private refreshIfVisible(slug: string): void {
    const page = this.page;
    if (!page || page.slug() !== slug || !page.ready() || !this.changes.consume(slug)) { return; }
    page.refresh();
  }
}
