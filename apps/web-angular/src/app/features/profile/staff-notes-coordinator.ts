import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, take } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { MemberNote } from '../../core/models/api.models';
import { ModerationApi } from '../../core/moderation-api.service';
import { moderationSession } from '../moderation/moderation-session';

interface Draft { text: string; version: number; failed: boolean }
interface Attempt { session: number; generation: number; owner: symbol }
interface AddAttempt extends Attempt { version: number }

export type StaffNoteResult =
  | { target: string; kind: 'added'; owner: symbol; note: MemberNote }
  | { target: string; kind: 'removed'; owner: symbol; noteId: number }
  | { target: string; kind: 'failed'; owner: symbol; action: 'add'; error: unknown }
  | { target: string; kind: 'failed'; owner: symbol; action: 'remove'; noteId: number; error: unknown }
  | { target: string; kind: 'invalidated' };

/** Usernames identify a profile regardless of the casing used in its URL. */
export const staffNoteTarget = (username: string): string => username.trim().toLowerCase();

/**
 * Drafts live only in memory and belong to the current permission/session.
 * A sent request cannot be undone by leaving a profile: its lock stays until
 * the response, but its old result and draft never cross a session boundary.
 */
@Injectable({ providedIn: 'root' })
export class StaffNotesCoordinator {
  private readonly api = inject(ModerationApi);
  private readonly auth = inject(AuthStore);
  private readonly destroy = inject(DestroyRef);
  private readonly drafts = signal<ReadonlyMap<string, Draft>>(new Map());
  private readonly adding = signal<ReadonlyMap<string, AddAttempt>>(new Map());
  private readonly deleting = signal<ReadonlyMap<number, Attempt>>(new Map());
  private readonly resultSource = new Subject<StaffNoteResult>();
  readonly results = this.resultSource.asObservable();
  private session = moderationSession(this.auth);
  private allowed = this.auth.can('moderation.warnings');
  private generation = 0;
  private draftVersion = 0;

  constructor() {
    effect(() => {
      moderationSession(this.auth);
      this.auth.can('moderation.warnings');
      untracked(() => this.syncAccess());
    });
  }

  /** Also invoked before reading or writing, not just after Angular's effect. */
  syncAccess(): void {
    const session = moderationSession(this.auth);
    const allowed = this.auth.can('moderation.warnings');
    if (session !== this.session || (this.allowed && !allowed)) {
      this.generation++;
      this.drafts.set(new Map());
    }
    this.session = session;
    this.allowed = allowed;
  }

  private current(): boolean {
    return this.allowed && this.auth.can('moderation.warnings') && this.session === moderationSession(this.auth);
  }

  draft(username: string): string {
    return this.current() ? this.drafts().get(staffNoteTarget(username))?.text ?? '' : '';
  }

  draftFailed(username: string): boolean {
    return this.current() && !!this.drafts().get(staffNoteTarget(username))?.failed;
  }

  saveDraft(username: string, text: string): void {
    this.syncAccess();
    if (!this.current()) { return; }
    const target = staffNoteTarget(username);
    const previous = this.drafts().get(target);
    if (previous?.text === text) { return; }
    this.drafts.update((current) => {
      const next = new Map(current);
      if (!text.trim() && !this.adding().has(target)) { next.delete(target); }
      else { next.set(target, { text, version: ++this.draftVersion, failed: false }); }
      return next;
    });
  }

  isAdding(username: string): boolean { return this.adding().has(staffNoteTarget(username)); }
  /** An old session still holds the send lock, but must not prevent a new draft. */
  isDraftLocked(username: string): boolean {
    const attempt = this.adding().get(staffNoteTarget(username));
    return !!attempt && this.sameAttempt(attempt);
  }
  isDeleting(noteId: number): boolean { return this.deleting().has(noteId); }

  add(username: string, text: string, owner: symbol): boolean {
    this.syncAccess();
    const target = staffNoteTarget(username);
    if (!this.current() || this.isAdding(username) || !text.trim()) { return false; }
    this.saveDraft(username, text);
    const draft = this.drafts().get(target)!;
    const attempt: AddAttempt = { session: this.session, generation: this.generation, owner, version: draft.version };
    this.drafts.update((current) => new Map(current).set(target, { ...draft, failed: false }));
    this.adding.update((current) => new Map(current).set(target, attempt));
    let finished = false;
    const finish = (note: MemberNote | null, error?: unknown): void => {
      if (finished) { return; }
      finished = true;
      this.syncAccess();
      if (this.adding().get(target) !== attempt) { return; }
      this.adding.update((current) => { const next = new Map(current); next.delete(target); return next; });
      if (!this.sameAttempt(attempt)) { this.resultSource.next({ target, kind: 'invalidated' }); return; }
      const existing = this.drafts().get(target);
      if (existing?.version === attempt.version) {
        this.drafts.update((current) => {
          const next = new Map(current);
          if (note) { next.delete(target); } else { next.set(target, { ...existing, failed: true }); }
          return next;
        });
      }
      this.resultSource.next(note
        ? { target, kind: 'added', owner, note }
        : { target, kind: 'failed', owner, action: 'add', error });
    };
    try {
      this.api.addMemberNote(username, text.trim()).pipe(take(1), takeUntilDestroyed(this.destroy)).subscribe({
        next: (note) => finish(note), error: (error) => finish(null, error), complete: () => finish(null),
      });
    } catch (error) { finish(null, error); }
    return true;
  }

  remove(username: string, note: MemberNote, owner: symbol): boolean {
    this.syncAccess();
    const target = staffNoteTarget(username);
    const noteId = note.id;
    if (!this.current() || this.isDeleting(noteId)
        || (!this.auth.isAdmin() && this.auth.user()?.username !== note.authorUsername)) { return false; }
    const attempt: Attempt = { session: this.session, generation: this.generation, owner };
    this.deleting.update((current) => new Map(current).set(noteId, attempt));
    let finished = false;
    const finish = (ok: boolean, error?: unknown): void => {
      if (finished) { return; }
      finished = true;
      this.syncAccess();
      if (this.deleting().get(noteId) !== attempt) { return; }
      this.deleting.update((current) => { const next = new Map(current); next.delete(noteId); return next; });
      if (!this.sameAttempt(attempt)) { this.resultSource.next({ target, kind: 'invalidated' }); return; }
      this.resultSource.next(ok
        ? { target, kind: 'removed', owner, noteId }
        : { target, kind: 'failed', owner, action: 'remove', noteId, error });
    };
    try {
      this.api.removeMemberNote(noteId).pipe(take(1), takeUntilDestroyed(this.destroy)).subscribe({
        next: () => finish(true), error: (error) => finish(false, error), complete: () => finish(false),
      });
    } catch (error) { finish(false, error); }
    return true;
  }

  private sameAttempt(attempt: Attempt): boolean {
    return !this.destroy.destroyed && this.current() && attempt.session === this.session && attempt.generation === this.generation;
  }
}
