import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { MemberNote } from '../../core/models/api.models';
import { ModerationApi } from '../../core/moderation-api.service';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';

/** `MemberNoteRequest` on the API caps a note at 1000 characters. */
export const STAFF_NOTE_MAX = 1000;

/**
 * The private notes the staff keeps about a member, shown on the profile to
 * the staff only. It loads itself for the member it is given and keeps its
 * own composer, so the profile page neither fetches nor stores anything the
 * member must never see.
 */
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

  /** Member the notes are about. */
  readonly username = input.required<string>();

  readonly notes = signal<MemberNote[]>([]);
  readonly draft = signal('');
  readonly busy = signal(false);
  readonly maxLength = STAFF_NOTE_MAX;

  constructor() {
    effect(() => {
      const username = this.username();
      untracked(() => this.load(username));
    });
  }

  /** Loads the notes of the member (a failure shows an empty list, never an error to the member). */
  load(username: string): void {
    this.moderationApi.memberNotes(username).subscribe({
      next: (notes) => this.notes.set(notes),
      error: () => this.notes.set([]),
    });
  }

  add(): void {
    const text = this.draft().trim();
    if (!text || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.moderationApi.addMemberNote(this.username(), text).subscribe({
      next: (note) => {
        this.busy.set(false);
        this.draft.set('');
        this.notes.update((list) => [note, ...list]);
      },
      error: () => this.busy.set(false),
    });
  }

  /** Removes a note (its author or an administrator; the server decides). */
  remove(noteId: number): void {
    this.moderationApi.removeMemberNote(noteId).subscribe({
      next: () => this.notes.update((list) => list.filter((note) => note.id !== noteId)),
      error: () => undefined,
    });
  }
}
