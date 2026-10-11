import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { ThreadSummary } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { TPipe } from '../../core/i18n/t.pipe';

/** Replies a thread needs before its map says anything a glance does not. */
export const MAP_MIN_REPLIES = 2;

/**
 * The «map» of a thread under its opening message, Discourse style: a strip
 * with the size of the conversation and the faces of its participants that
 * unfolds into who wrote how much and which messages stood out. Fetched
 * apart from the thread, only for threads long enough to need a map.
 */
@Component({
  selector: 'app-thread-map',
  standalone: true,
  imports: [TPipe, RouterLink, AvatarComponent, AppIconComponent, MemberHoverDirective, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './thread-map.component.html',
  styleUrl: './thread-map.component.scss',
})
export class ThreadMapComponent {
  private readonly api = inject(ForumApi);

  /** Thread the map describes, by public key or id. */
  readonly threadRef = input.required<string | number>();
  /** Replies the thread page already knows about: short threads get no map. */
  readonly replyCount = input(0);
  /** A reader asked to jump to a message: the key of that message. */
  readonly jump = output<string>();

  readonly summary = signal<ThreadSummary | null>(null);
  readonly open = signal(false);

  constructor() {
    effect(() => {
      const ref = this.threadRef();
      const replies = this.replyCount();
      untracked(() => this.fetch(ref, replies));
    });
  }

  toggle(): void {
    this.open.update((value) => !value);
  }

  /** Scrolls to a message of the map, on this page or another. */
  goTo(postKey: string | null, postId: number): void {
    this.jump.emit(postKey || String(postId));
  }

  private fetch(ref: string | number, replies: number): void {
    if (replies < MAP_MIN_REPLIES) {
      this.summary.set(null);
      return;
    }
    this.api.threadSummary(ref).subscribe({
      next: (summary) => this.summary.set(summary),
      // A map that cannot be drawn is simply not shown; the thread is intact.
      error: () => this.summary.set(null),
    });
  }
}
