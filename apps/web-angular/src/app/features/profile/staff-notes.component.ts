import { ChangeDetectionStrategy, Component, DOCUMENT, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { MemberNote } from '../../core/models/api.models';
import { ModerationApi } from '../../core/moderation-api.service';
import { problemMessage } from '../../core/problem-detail';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';

/** `MemberNoteRequest` on the API caps a note at 1000 characters. */
export const STAFF_NOTE_MAX = 1000;

/** Private notes for one member. Never carry a previous profile's data or draft into the next. */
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
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly document = inject(DOCUMENT);
  private readonly rowFocus = new RowFocus('.staff-notes .note-composer input', this.document);
  private revision = 0;

  readonly username = input.required<string>();
  readonly notes = signal<MemberNote[]>([]);
  readonly draft = signal('');
  readonly busy = signal(false);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly deleting = signal<ReadonlySet<number>>(new Set());
  readonly maxLength = STAFF_NOTE_MAX;

  constructor() {
    effect(() => {
      const username = this.username();
      untracked(() => {
        this.revision++;
        this.notes.set([]); this.draft.set(''); this.busy.set(false);
        this.loading.set(false); this.failed.set(false); this.deleting.set(new Set());
        this.load(username);
      });
    });
  }

  /** A failed read is not an empty history: leave a retry in its place. */
  load(username = this.username()): void {
    if (this.loading() || this.busy()) { return; }
    const revision = this.revision;
    this.loading.set(true);
    this.failed.set(false);
    this.moderationApi.memberNotes(username).subscribe({
      next: (notes) => {
        if (revision !== this.revision) { return; }
        this.notes.set(notes); this.loading.set(false);
      },
      error: () => {
        if (revision !== this.revision) { return; }
        this.loading.set(false); this.failed.set(true);
      },
    });
  }

  add(): void {
    const text = this.draft().trim();
    if (!text || this.busy() || this.loading() || this.failed()) { return; }
    const username = this.username();
    const revision = this.revision;
    this.busy.set(true);
    this.moderationApi.addMemberNote(username, text).subscribe({
      next: (note) => {
        if (revision !== this.revision) { return; }
        this.busy.set(false); this.draft.set('');
        this.notes.update((list) => [note, ...list]);
      },
      error: (error) => {
        if (revision !== this.revision) { return; }
        this.busy.set(false);
        this.feedback.error(problemMessage(error, this.i18n.t('No se pudo guardar la nota del equipo.')));
      },
    });
  }

  /** The backend only permits the author or an administrator to remove a note. */
  canRemove(note: MemberNote): boolean {
    return this.auth.isAdmin() || this.auth.user()?.username === note.authorUsername;
  }

  remove(noteId: number): void {
    const note = this.notes().find((item) => item.id === noteId);
    if (!note || !this.canRemove(note) || this.deleting().has(noteId)) { return; }
    const revision = this.revision;
    const hadFocus = !!this.document.activeElement?.closest(`#staff-note-${noteId}`);
    this.deleting.update((ids) => new Set(ids).add(noteId));
    this.moderationApi.removeMemberNote(noteId).subscribe({
      next: () => {
        if (revision !== this.revision) { return; }
        const active = this.document.activeElement;
        const restore = hadFocus && (!active || active === this.document.body || active === this.document.documentElement
          || !!active.closest(`#staff-note-${noteId}`));
        if (restore) { this.rowFocus.remember(this.notes().map((item) => `staff-note-${item.id}`), `staff-note-${noteId}`); }
        this.notes.update((list) => list.filter((item) => item.id !== noteId));
        this.deleting.update((ids) => { const next = new Set(ids); next.delete(noteId); return next; });
        if (restore) { this.rowFocus.settle(); }
      },
      error: (error) => {
        if (revision !== this.revision) { return; }
        this.deleting.update((ids) => { const next = new Set(ids); next.delete(noteId); return next; });
        this.feedback.error(problemMessage(error, this.i18n.t('No se pudo eliminar la nota del equipo.')));
      },
    });
  }
}
