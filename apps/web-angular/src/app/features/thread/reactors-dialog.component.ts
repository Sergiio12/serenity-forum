import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { ReactionKind, Reactors } from '../../core/models/api.models';
import { reactionIcon } from '../../core/reaction-kinds';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { TPipe } from '../../core/i18n/t.pipe';

/** One row of the list, whatever tab is selected. */
export interface ReactorRow {
  type: ReactionKind;
  username: string;
  member: Reactors['groups'][number]['members'][number]['member'];
  reactedAt: string;
}

/**
 * «Who reacted»: the members behind the reaction counters of a message,
 * XenForo's overlay. One tab for everyone and one per kind present; it
 * loads itself when opened, so the thread page carries nothing extra.
 */
@Component({
  selector: 'app-reactors-dialog',
  standalone: true,
  imports: [TPipe, RouterLink, AvatarComponent, AppIconComponent, FocusOnShowDirective, MemberHoverDirective,
    RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reactors-dialog.component.html',
  styleUrl: './reactors-dialog.component.scss',
})
export class ReactorsDialogComponent {
  private readonly api = inject(ForumApi);

  /** Message whose reactions are listed, by id or public key. */
  readonly postRef = input.required<number | string>();
  /** The reader closed the list. */
  readonly closed = output<void>();

  readonly reactors = signal<Reactors | null>(null);
  readonly failed = signal(false);
  /** Selected tab: every reaction, or one kind. */
  readonly tab = signal<ReactionKind | 'ALL'>('ALL');

  /** Rows of the selected tab; «all» merges the kinds and keeps the latest first. */
  readonly rows = computed<ReactorRow[]>(() => {
    const data = this.reactors();
    if (!data) {
      return [];
    }
    const tab = this.tab();
    const rows: ReactorRow[] = [];
    for (const group of data.groups) {
      if (tab !== 'ALL' && group.type !== tab) {
        continue;
      }
      for (const entry of group.members) {
        rows.push({ type: group.type, username: entry.member.username, member: entry.member,
          reactedAt: entry.reactedAt });
      }
    }
    if (tab === 'ALL') {
      rows.sort((a, b) => b.reactedAt.localeCompare(a.reactedAt));
    }
    return rows;
  });

  /** Members the list holds beyond the counter, when a message went viral. */
  readonly unlisted = computed(() => {
    const data = this.reactors();
    if (!data) {
      return 0;
    }
    const listed = data.groups.reduce((sum, group) => sum + group.members.length, 0);
    return Math.max(0, data.total - listed);
  });

  constructor() {
    effect(() => {
      const ref = this.postRef();
      untracked(() => this.load(ref));
    });
  }

  iconOf(type: string): string {
    return reactionIcon(type);
  }

  select(tab: ReactionKind | 'ALL'): void {
    this.tab.set(tab);
  }

  close(): void {
    this.closed.emit();
  }

  private load(ref: number | string): void {
    this.reactors.set(null);
    this.failed.set(false);
    this.tab.set('ALL');
    this.api.postReactors(ref).subscribe({
      next: (data) => this.reactors.set(data),
      error: () => this.failed.set(true),
    });
  }
}
