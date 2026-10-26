import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { MoodApi } from '../../core/mood-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { TagService } from '../../core/tag.service';
import {
  BirthdayEntry,
  CategoryGroup,
  MemberCard,
  MoodSummary,
  SiteStats,
  Tag,
  ThreadListItem,
} from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';
import { boardIcon } from '../../core/board-icons';
import { CrisisLineComponent } from '../../shared/crisis-line/crisis-line.component';
import { I18nService, tk } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';

/**
 * Forum index with the XenForo structure: slim welcome notice, header panel
 * with search and view tabs, category blocks whose rows show icon, title,
 * message stats and the latest reply, plus a widget rail (talk promo, team
 * online, crisis resources, community stats, birthdays, tags and presence).
 */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    BusyDirective,
    TPipe,
    CrisisLineComponent,
    AppIconComponent,
    RouterLink,
    AvatarComponent,
    RelativeTimePipe,
    MemberHoverDirective,
    IllustrationComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  private readonly api = inject(ForumApi);
  private readonly moodApi = inject(MoodApi);
  readonly auth = inject(AuthStore);
  private readonly i18n = inject(I18nService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(FeedbackService);

  private readonly tagService = inject(TagService);

  readonly groups = signal<CategoryGroup[]>([]);
  readonly stats = signal<SiteStats | null>(null);
  readonly online = signal<MemberCard[]>([]);
  /** Everybody online as the server counted them, listed or not. */
  readonly onlineTotal = signal(0);
  readonly trending = signal<ThreadListItem[]>([]);
  readonly tagCloud = signal<Tag[]>([]);
  readonly birthdays = signal<BirthdayEntry[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly collapsed = signal<Record<string, boolean>>({});
  readonly markingRead = signal(false);
  /** Boards whose individual mark-read is in flight (one entry per row). */
  readonly markingBoards = signal<ReadonlySet<string>>(new Set());

  /** Private mood journal of the viewer (only when signed in). */
  readonly mood = signal<MoodSummary | null>(null);
  readonly pickedMood = signal<number | null>(null);
  readonly moodNote = signal('');
  readonly moodBusy = signal(false);
  readonly moodOptions = [
    { value: 1, label: tk('Muy bajo') },
    { value: 2, label: tk('Bajo') },
    { value: 3, label: tk('Normal') },
    { value: 4, label: tk('Bien') },
    { value: 5, label: tk('Genial') },
  ];

  constructor() {
    this.loadCategories();
    // The rail widgets are decoration around the index: when one of them
    // fails it simply stays empty, without a console error or a toast.
    const quiet = { error: () => undefined };
    this.api.stats().subscribe({ next: (stats) => this.stats.set(stats), ...quiet });
    // Same summary as the «Conectados» page, so the widget's count and the
    // page's headline can never disagree (staff first, then the community).
    this.api.presenceOnline(60).subscribe({
      next: (summary) => {
        this.online.set(summary.members.map((entry) => entry.card));
        this.onlineTotal.set(summary.total);
      },
      ...quiet,
    });
    this.api.trending().subscribe({ next: (threads) => this.trending.set(threads), ...quiet });
    this.tagService.cloud(14).subscribe({ next: (tags) => this.tagCloud.set(tags), ...quiet });
    this.api.birthdays(7).subscribe({ next: (entries) => this.birthdays.set(entries), ...quiet });
    if (this.auth.isAuthenticated()) {
      this.moodApi
        .moodSummary()
        .subscribe({ next: (summary) => this.applyMood(summary), ...quiet });
    }
  }

  /** Fetches the forum index, with an error path on the main fetch. */
  loadCategories(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.categories().subscribe({
      next: (groups) => {
        this.groups.set(groups);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  /** Applies a journal snapshot and pre-fills today's check-in. */
  /** Unwrites today's check-in; the widget goes back to «how are you today?» (S-99). */
  forgetMoodToday(): void {
    if (this.moodBusy()) {
      return;
    }
    this.moodBusy.set(true);
    this.moodApi.forgetMoodToday().subscribe({
      next: (summary) => {
        this.moodBusy.set(false);
        this.pickedMood.set(null);
        this.moodNote.set('');
        this.applyMood(summary);
      },
      error: () => this.moodBusy.set(false),
    });
  }

  /** Erases the whole journal after a confirmation: the member's words are theirs to unwrite (S-99). */
  async clearMoodJournal(): Promise<void> {
    const ok = await this.confirm.confirm({
      title: this.i18n.t('Borrar todo el diario de ánimo'),
      message: this.i18n.t(
        'Se borrarán todos tus registros y notas, también su historial. Nadie más los ve ni los verá; esta acción no se puede deshacer.',
      ),
      confirmLabel: this.i18n.t('Borrar el diario'),
      danger: true,
    });
    if (!ok || this.moodBusy()) {
      return;
    }
    this.moodBusy.set(true);
    this.moodApi.clearMoodJournal().subscribe({
      next: () => {
        this.moodBusy.set(false);
        this.pickedMood.set(null);
        this.moodNote.set('');
        this.mood.set({ today: null, streak: 0, longest: 0, recent: [] });
        this.toast.success(this.i18n.t('Diario de ánimo borrado.'));
      },
      error: () => this.moodBusy.set(false),
    });
  }

  private applyMood(summary: MoodSummary): void {
    this.mood.set(summary);
    if (summary.today) {
      this.pickedMood.set(summary.today.mood);
      this.moodNote.set(summary.today.note ?? '');
    }
  }

  /** Label of the picked mood (or the saved one) for the widget line. */
  moodLabel(): string {
    const value = this.pickedMood();
    if (value === null) {
      return this.i18n.t('Toca un número para registrar cómo va tu día.');
    }
    return this.i18n.t(this.moodOptions[value - 1].label);
  }

  /** Saves (or updates) today's check-in; the summary comes back refreshed. */
  saveMood(): void {
    const value = this.pickedMood();
    if (value === null || this.moodBusy()) {
      return;
    }
    this.moodBusy.set(true);
    this.moodApi.saveMood(value, this.moodNote().trim()).subscribe({
      next: (summary) => {
        this.moodBusy.set(false);
        this.applyMood(summary);
      },
      error: () => this.moodBusy.set(false),
    });
  }

  /** Glyph of a board, with a calm speech-bubble fallback. */
  iconOf(slug: string): string {
    return boardIcon(slug);
  }

  /** Whether any board shows the unread dot for the viewer. */
  anyUnread(): boolean {
    return this.groups().some((group) => group.forums.some((forum) => forum.unread === true));
  }

  /** Marks every board as read with one API call, classic XenForo action. */
  markAllRead(): void {
    if (!this.auth.isAuthenticated() || this.markingRead()) {
      return;
    }
    this.markingRead.set(true);
    this.api.markAllForumsRead().subscribe({
      next: () => {
        this.markingRead.set(false);
        this.loadCategories();
      },
      error: () => this.markingRead.set(false),
    });
  }

  /**
   * Marks ONE board as read from its index row: the per-foro companion of the
   * global action, without reloading the whole tree afterwards.
   */
  markBoardRead(slug: string): void {
    if (!this.auth.isAuthenticated() || this.markingBoards().has(slug)) {
      return;
    }
    this.setBoardMarking(slug, true);
    this.api.markForumRead(slug).subscribe({
      next: () => {
        this.setBoardMarking(slug, false);
        this.groups.update((groups) =>
          groups.map((group) => ({
            ...group,
            forums: group.forums.map((forum) =>
              forum.slug === slug ? { ...forum, unread: false, newThreads: 0 } : forum,
            ),
          })),
        );
      },
      error: () => this.setBoardMarking(slug, false),
    });
  }

  private setBoardMarking(slug: string, active: boolean): void {
    this.markingBoards.update((current) => {
      const next = new Set(current);
      if (active) {
        next.add(slug);
      } else {
        next.delete(slug);
      }
      return next;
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

  /** Members online excluding the team, counted by the server (the list is capped). */
  communityOnlineCount(): number {
    return Math.max(this.membersOnlineOnly().length, this.onlineTotal() - this.teamOnline().length);
  }
}
