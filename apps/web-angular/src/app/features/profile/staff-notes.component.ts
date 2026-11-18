import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { MemberNote } from '../../core/models/api.models';
import { ModerationApi } from '../../core/moderation-api.service';
import { problemMessage } from '../../core/problem-detail';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { TPipe } from '../../core/i18n/t.pipe';
import { moderationSession } from '../moderation/moderation-session';
import { StaffNoteResult, StaffNotesCoordinator, staffNoteTarget } from './staff-notes-coordinator';

/** `MemberNoteRequest` on the API caps a note at 1000 characters. */
export const STAFF_NOTE_MAX = 1000;
interface NoteScope { username: string; session: number; allowed: boolean; owner: symbol; signal: AbortSignal }

/** Private notes never cross profiles, permissions or signed-in sessions. */
@Component({
  selector: 'app-staff-notes',
  standalone: true,
  imports: [BusyDirective, TPipe, RouterLink, AppIconComponent, MemberHoverDirective, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-notes.component.html',
  styleUrl: './staff-notes.component.scss',
})
export class StaffNotesComponent {
  private readonly moderationApi = inject(ModerationApi);
  private readonly auth = inject(AuthStore);
  private readonly confirm = inject(ConfirmService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroy = inject(DestroyRef);
  private readonly coordinator = inject(StaffNotesCoordinator);
  private readonly requests = new LatestRequests(this.destroy);
  private readonly rowFocus = new RowFocus('.staff-notes .note-composer textarea', this.document, true);
  private readonly scope = signal<NoteScope | null>(null);
  private controller = new AbortController();
  private readonly confirming = new Map<number, symbol>();
  private readonly focusedRemovals = new Set<number>();
  private focusedAdd = false;

  readonly username = input.required<string>();
  readonly notes = signal<MemberNote[]>([]);
  readonly draft = signal('');
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly loaded = signal(false);
  readonly busy = computed(() => this.coordinator.isAdding(this.username()));
  readonly draftLocked = computed(() => this.coordinator.isDraftLocked(this.username()));
  readonly saveFailed = computed(() => this.canShow() && this.coordinator.draftFailed(this.username()));
  readonly maxLength = STAFF_NOTE_MAX;

  constructor() {
    this.coordinator.results.pipe(takeUntilDestroyed(this.destroy)).subscribe((result) => this.mutationFinished(result));
    effect(() => {
      const username = this.username();
      const session = moderationSession(this.auth);
      const allowed = this.auth.can('moderation.warnings');
      untracked(() => this.reconcile(username, session, allowed));
    });
    this.destroy.onDestroy(() => {
      const scope = this.scope();
      if (scope && scope.username === this.username() && scope.session === moderationSession(this.auth)
          && scope.allowed && this.auth.can('moderation.warnings')) {
        this.coordinator.saveDraft(scope.username, this.draft());
      }
      this.controller.abort();
      this.rowFocus.cancel();
      this.scope.set(null);
    });
  }

  /** Hide the previous scope even before its cleanup effect has run. */
  canShow(): boolean { return this.current(this.scope()); }

  private current(scope: NoteScope | null): boolean {
    return !!scope && !this.destroy.destroyed && scope === this.scope() && scope.username === this.username()
      && scope.session === moderationSession(this.auth) && scope.allowed && this.auth.can('moderation.warnings');
  }

  private reconcile(username: string, session: number, allowed: boolean): void {
    const previous = this.scope();
    if (previous && previous.username === username && previous.session === session && previous.allowed === allowed) { return; }
    this.controller.abort();
    this.controller = new AbortController();
    this.requests.cancel('notes');
    this.rowFocus.cancel();
    this.confirming.clear(); this.focusedRemovals.clear(); this.focusedAdd = false;
    this.coordinator.syncAccess();
    this.notes.set([]); this.loading.set(false); this.failed.set(false); this.loaded.set(false);
    this.draft.set(allowed ? this.coordinator.draft(username) : '');
    this.scope.set({ username, session, allowed, owner: Symbol('staff-notes'), signal: this.controller.signal });
    if (allowed) { this.load(); }
  }

  writeDraft(text: string): void {
    if (!this.canShow()) { return; }
    this.draft.set(text);
    this.coordinator.saveDraft(this.username(), text);
  }

  /** A slow retry keeps its button and focus; a newer read cancels the old one. */
  load(username = this.username(), force = false): void {
    const scope = this.scope();
    if (!this.current(scope) || username !== scope!.username || (this.loading() && !force)) { return; }
    this.loading.set(true);
    this.requests.run('notes', this.moderationApi.memberNotes(username), {
      next: (notes) => {
        if (!this.current(scope)) { return; }
        const retry = this.host.nativeElement.querySelector('.note-error button');
        const restore = !!retry && this.document.activeElement === retry;
        if (restore) { this.rowFocus.rememberFallback(); }
        this.notes.set(notes); this.loaded.set(true); this.loading.set(false); this.failed.set(false);
        if (restore) { this.rowFocus.settle(); }
      },
      error: () => {
        if (!this.current(scope)) { return; }
        const active = this.document.activeElement;
        const list = this.host.nativeElement.querySelector('.note-list');
        const action = this.host.nativeElement.querySelector('.note-composer button');
        const restore = !!active && (!!list?.contains(active) || active === action);
        if (restore) { this.rowFocus.remember(['staff-notes-retry'], 'staff-notes-retry'); }
        this.loading.set(false); this.failed.set(true);
        if (restore) { this.rowFocus.settle(); }
      },
    });
  }

  submitShortcut(event: Event): void {
    event.preventDefault();
    this.add();
  }

  add(): void {
    const scope = this.scope();
    const text = this.draft();
    if (!this.current(scope) || !text.trim() || this.busy() || this.loading() || this.failed()) { return; }
    this.focusedAdd = !!this.document.activeElement?.closest('.staff-notes .note-composer');
    if (!this.coordinator.add(scope!.username, text, scope!.owner)) { this.focusedAdd = false; }
  }

  /** The backend only permits the author or an administrator to remove a note. */
  canRemove(note: MemberNote): boolean {
    return this.canShow() && (this.auth.isAdmin() || this.auth.user()?.username === note.authorUsername);
  }

  isDeleting(noteId: number): boolean { return this.coordinator.isDeleting(noteId); }

  async remove(noteId: number): Promise<void> {
    const scope = this.scope();
    const note = this.notes().find((item) => item.id === noteId);
    if (!this.current(scope) || !note || !this.canRemove(note) || this.loading() || this.failed()
        || this.isDeleting(noteId) || this.confirming.has(noteId)) { return; }
    const hadFocus = !!this.document.activeElement?.closest(`#staff-note-${noteId}`);
    const confirmation = Symbol('confirm-note');
    this.confirming.set(noteId, confirmation);
    let accepted: boolean;
    try {
      accepted = await this.confirm.confirm({
        title: this.i18n.t('Eliminar nota'),
        message: this.i18n.t('La nota se eliminará para todo el equipo. Esta acción no se puede deshacer.'),
        confirmLabel: this.i18n.t('Eliminar nota'), cancelLabel: this.i18n.t('Cancelar'), danger: true,
      }, { isCurrent: () => this.current(scope), signals: [scope!.signal] });
    } finally {
      if (this.confirming.get(noteId) === confirmation) { this.confirming.delete(noteId); }
    }
    const latest = this.notes().find((item) => item.id === noteId);
    if (!accepted || !this.current(scope) || !latest || !this.canRemove(latest) || this.loading() || this.failed()) { return; }
    if (hadFocus) { this.focusedRemovals.add(noteId); }
    if (!this.coordinator.remove(scope!.username, latest, scope!.owner)) { this.focusedRemovals.delete(noteId); }
  }

  private mutationFinished(result: StaffNoteResult): void {
    const scope = this.scope();
    if (!this.current(scope) || result.target !== staffNoteTarget(scope!.username)) { return; }
    if (result.kind === 'invalidated' || result.owner !== scope!.owner) {
      if (result.kind === 'added' || (result.kind === 'failed' && result.action === 'add')) {
        this.draft.set(this.coordinator.draft(scope!.username));
      }
      if (result.kind === 'failed' && result.action === 'remove') {
        this.feedback.error(problemMessage(result.error, this.i18n.t('No se pudo eliminar la nota del equipo.')));
      }
      this.load(scope!.username, true);
      return;
    }
    // A read started before this mutation may contain a stale server snapshot.
    const readInFlight = this.loading();
    if (result.kind === 'added') {
      const active = this.document.activeElement;
      const composer = this.host.nativeElement.querySelector('.note-composer');
      const restore = this.focusedAdd && (!active || active === this.document.body || !!composer?.contains(active));
      if (restore) { this.rowFocus.remember([`staff-note-${result.note.id}`], `staff-note-${result.note.id}`); }
      this.notes.update((notes) => [result.note, ...notes.filter((note) => note.id !== result.note.id)]);
      this.draft.set(this.coordinator.draft(scope!.username));
      this.focusedAdd = false;
      this.feedback.success(this.i18n.t('Nota guardada.'));
      if (restore) { this.rowFocus.settle(); }
    } else if (result.kind === 'removed') {
      const active = this.document.activeElement;
      const row = this.document.getElementById(`staff-note-${result.noteId}`);
      const restore = this.focusedRemovals.delete(result.noteId)
        && (!active || active === this.document.body || active === this.document.documentElement || !!row?.contains(active));
      if (restore) { this.rowFocus.remember(this.notes().map((note) => `staff-note-${note.id}`), `staff-note-${result.noteId}`); }
      this.notes.update((notes) => notes.filter((note) => note.id !== result.noteId));
      this.feedback.success(this.i18n.t('Nota eliminada.'));
      if (restore) { this.rowFocus.settle(); }
    } else if (result.action === 'add') {
      const active = this.document.activeElement;
      const restore = this.focusedAdd && (!active || active === this.document.body);
      this.focusedAdd = false;
      if (restore) { this.rowFocus.rememberFallback(); this.rowFocus.settle(); }
    } else {
      this.focusedRemovals.delete(result.noteId);
      this.feedback.error(problemMessage(result.error, this.i18n.t('No se pudo eliminar la nota del equipo.')));
    }
    if (readInFlight) { this.load(scope!.username, true); }
  }
}
