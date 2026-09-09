import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { RouterLink } from '@angular/router';


import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { TagService } from '../../core/tag.service';
import {
  BirthdayEntry,
  CategoryGroup,
  MemberCard,
  SiteStats,
  Tag,
  ThreadListItem,
} from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';

/** Flat icon per board, shown in the square chips of the index. */
const BOARD_ICONS: Record<string, string> = {
  news: 'megaphone',
  changes: 'gear',
  ansiedad: 'heart',
  animo: 'heart',
  autoestima: 'heart',
  habitos: 'heart',
  desahogo: 'heart',
  relaciones: 'heart',
  estudios: 'book',
  presentaciones: 'users',
  'off-topic': 'message',
  juegos: 'message',
  creatividad: 'message',
  guias: 'book',
  sugerencias: 'star',
  normas: 'shield',
};

/** Section navigation shown in the left sidebar of the index. */

/**
 * Forum index with the XenForo structure: slim welcome notice, header panel
 * with search and view tabs, category blocks whose rows show icon, title,
 * message stats and the latest reply, plus a widget rail (talk promo, team
 * online, crisis resources, community stats, birthdays, tags and presence).
 */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [AppIconComponent, RouterLink, AvatarComponent, RelativeTimePipe, MemberHoverDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  private readonly api = inject(ForumApi);
  readonly auth = inject(AuthStore);

  private readonly tagService = inject(TagService);

  readonly groups = signal<CategoryGroup[]>([]);
  readonly stats = signal<SiteStats | null>(null);
  readonly online = signal<MemberCard[]>([]);
  readonly trending = signal<ThreadListItem[]>([]);
  readonly tagCloud = signal<Tag[]>([]);
  readonly birthdays = signal<BirthdayEntry[]>([]);
  readonly loading = signal(true);
  readonly collapsed = signal<Record<string, boolean>>({});
  readonly markingRead = signal(false);

  constructor() {
    this.api.categories().subscribe((groups) => {
      this.groups.set(groups);
      this.loading.set(false);
    });
    this.api.stats().subscribe((stats) => this.stats.set(stats));
    this.api.membersOnline().subscribe((members) => this.online.set(members));
    this.api.trending().subscribe((threads) => this.trending.set(threads));
    this.tagService.cloud(14).subscribe((tags) => this.tagCloud.set(tags));
    this.api.birthdays(7).subscribe((entries) => this.birthdays.set(entries));
  }

  /** Glyph of a board, with a calm speech-bubble fallback. */
  iconOf(slug: string): string {
    return BOARD_ICONS[slug] ?? 'heart';
  }

  /** Whether any board shows the unread dot for the viewer. */
  anyUnread(): boolean {
    return this.groups().some((group) => group.forums.some((forum) => forum.unread === true));
  }

  /** Marks every board (and their children) as read, classic XenForo action. */
  markAllRead(): void {
    if (!this.auth.isAuthenticated() || this.markingRead()) {
      return;
    }
    const slugs = this.groups().map((group) => group.slug);
    if (slugs.length === 0) {
      return;
    }
    this.markingRead.set(true);
    forkJoin(slugs.map((slug) => this.api.markForumRead(slug))).subscribe({
      next: () => {
        this.markingRead.set(false);
        this.api.categories().subscribe((groups) => this.groups.set(groups));
      },
      error: () => this.markingRead.set(false),
    });
  }

  /** Folds or unfolds a category panel. */
  toggleGroup(slug: string): void {
    this.collapsed.update((state) => ({ ...state, [slug]: !state[slug] }));
  }

  /** The moderation team currently connected. */
  teamOnline(): MemberCard[] {
    return this.online().filter((member) => member.staff);
  }

  /** Members online excluding the team. */
  membersOnlineOnly(): MemberCard[] {
    return this.online().filter((member) => !member.staff);
  }

}
