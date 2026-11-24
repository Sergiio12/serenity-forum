import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Subject } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { PendingActions } from '../../shared/busy/pending-actions';
import { moderationSession } from '../moderation/moderation-session';

/** Usernames identify the same wall regardless of the casing used in a URL. */
export const wallTarget = (username: string): string => username.trim().toLowerCase();
export const wallPublishKey = (username: string): string => JSON.stringify(['wall-publish', wallTarget(username)]);
export const wallPostKey = (id: number): string => JSON.stringify(['wall-post', id]);
export const wallReportKey = (id: number): string => JSON.stringify(['wall-report', id]);
export const wallCommentLikeAction = (id: number): string => `comment-like:${id}`;

/** Also notice a changed account name on a refreshed representation of the same user. */
export function wallActor(auth: AuthStore): string | null {
  const user = auth.user();
  return auth.isAuthenticated() && user ? JSON.stringify([user.id, user.username]) : null;
}

interface Draft { text: string; version: number; failed: boolean }
export interface WallDraftAttempt { target: string; session: number; actor: string; version: number }

/**
 * A sent request may already have reached the server when its view disappears.
 * Keep its lock until it actually settles; a new view rereads after an old
 * result instead of accepting another session's representation of the wall.
 * Composer drafts are kept only in memory and never cross account sessions.
 */
@Injectable({ providedIn: 'root' })
export class ProfileWallOperations {
  private readonly auth = inject(AuthStore);
  readonly pending = new PendingActions(inject(DestroyRef));
  private readonly invalidations = new Subject<string>();
  readonly changed = this.invalidations.asObservable();
  private readonly drafts = signal<ReadonlyMap<string, Draft>>(new Map());
  private session = moderationSession(this.auth);
  private actor = wallActor(this.auth);
  private version = 0;

  constructor() {
    effect(() => {
      moderationSession(this.auth); wallActor(this.auth);
      untracked(() => this.syncSession());
    });
  }

  invalidate(username: string): void { this.invalidations.next(wallTarget(username)); }

  draft(username: string): string {
    return this.sameSession() ? this.drafts().get(wallTarget(username))?.text ?? '' : '';
  }

  draftFailed(username: string): boolean {
    return this.sameSession() && !!this.drafts().get(wallTarget(username))?.failed;
  }

  saveDraft(username: string, text: string): void {
    this.syncSession();
    if (!this.actor) { return; }
    const target = wallTarget(username);
    const previous = this.drafts().get(target);
    if (previous?.text === text || (!previous && !text)) { return; }
    this.drafts.update((current) => {
      const next = new Map(current);
      if (text) { next.set(target, { text, version: ++this.version, failed: false }); }
      else { next.delete(target); }
      return next;
    });
  }

  beginDraft(username: string, text: string): WallDraftAttempt | null {
    this.saveDraft(username, text);
    const target = wallTarget(username);
    const draft = this.drafts().get(target);
    if (!this.actor || !draft || !this.sameSession()) { return null; }
    this.drafts.update((current) => new Map(current).set(target, { ...draft, failed: false }));
    return { target, session: this.session, actor: this.actor, version: draft.version };
  }

  /** Success clears only the exact draft sent; failure remains available on return. */
  finishDraft(attempt: WallDraftAttempt, success: boolean): void {
    this.syncSession();
    if (attempt.session !== this.session || attempt.actor !== this.actor) { return; }
    const draft = this.drafts().get(attempt.target);
    if (!draft || draft.version !== attempt.version) { return; }
    this.drafts.update((current) => {
      const next = new Map(current);
      if (success) { next.delete(attempt.target); }
      else { next.set(attempt.target, { ...draft, failed: true }); }
      return next;
    });
  }

  private sameSession(): boolean {
    return this.session === moderationSession(this.auth) && this.actor === wallActor(this.auth);
  }

  private syncSession(): void {
    if (!this.sameSession()) {
      this.drafts.set(new Map());
      this.session = moderationSession(this.auth);
      this.actor = wallActor(this.auth);
    }
  }
}

