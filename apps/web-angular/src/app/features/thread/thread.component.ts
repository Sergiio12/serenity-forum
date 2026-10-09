import {
  ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, computed, inject, signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, interval } from 'rxjs';
import { filter } from 'rxjs/operators';
import { FormsModule } from '@angular/forms';

import {
  CategoryGroup,
  Post,
  ReactionCount,
  ReportCategory,
  Tag,
  ThreadDetail,
  ThreadPrefix,
  ReactionKind,
  ThreadListItem,
} from '../../core/models/api.models';
import { ConfirmService } from '../../core/confirm.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { SupportNudgeService } from '../../core/support-nudge.service';
import { TagService } from '../../core/tag.service';
import { MultiQuoteService } from '../../core/multi-quote.service';
import { NotificationStreamService } from '../../core/notification-stream.service';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { ThreadMapComponent } from './thread-map.component';
import { PresenceDotComponent } from '../../shared/presence-dot/presence-dot.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { ThreadIconsComponent } from '../../shared/thread-icons/thread-icons.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { SeoService } from '../../core/seo.service';
import { DraftStore } from '../../core/draft-store';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';
import { renderRichText } from '../../shared/rich-text';
import { PollBoxComponent } from './poll-box.component';
import { PrefixBadgeComponent } from '../../shared/prefix-badge/prefix-badge.component';
import { TagChipComponent } from '../../shared/tag-chip/tag-chip.component';
import { EditHistoryDialogComponent } from '../../shared/edit-history-dialog/edit-history-dialog.component';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { problemMessage } from '../../core/problem-detail';
import { REACTION_KINDS, reactionIcon, reactionLabel } from '../../core/reaction-kinds';
import { ReactorsDialogComponent } from './reactors-dialog.component';

/**
 * Thread page: chronological messages with author cards, likes, replies,
 * watching and staff moderation — the heart of the XenForo experience.
 */
/** Backup poll for new replies; the live channel is the fast path. */
const POLL_EVERY_MS = 60000;
/** `ReplyRequest` on the API: between 2 and 20000 characters. */
const REPLY_MAX_LENGTH = 20000;

/** Reason chips of the report dialog, mirroring XenForo's report reasons. */
const REPORT_CATEGORIES: ReadonlyArray<{
  value: ReportCategory;
  label: string;
  hint: string;
}> = [
  { value: 'RULE_BREAK', label: 'Rompe las normas', hint: 'Faltas de respeto, contenido inadecuado…' },
  { value: 'SPAM', label: 'Spam o publicidad', hint: 'Promoción, bots, enlaces engañosos…' },
  { value: 'CONCERN', label: 'Me preocupa esta persona', hint: 'Crees que quien escribe puede necesitar apoyo' },
] as const;

@Component({
  selector: 'app-thread',
  standalone: true,
  imports: [RouterLink, FormsModule, AvatarComponent, PaginationComponent, RankBadgeComponent, RelativeTimePipe,
    ThreadMapComponent, ReactorsDialogComponent,
    PresenceDotComponent, MemberHoverDirective,
    ThreadIconsComponent, PollBoxComponent, AppIconComponent, PostEditorComponent, PrefixBadgeComponent,
    TagChipComponent, EditHistoryDialogComponent, FocusOnShowDirective, BreadcrumbsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './thread.component.html',
  styleUrl: './thread.component.scss',
})
export class ThreadComponent implements OnDestroy, OnInit {

  private readonly title = inject(Title);
  private readonly seo = inject(SeoService);
  private readonly api = inject(ForumApi);
  private readonly moderationApi = inject(ModerationApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(FeedbackService);
  private readonly supportNudge = inject(SupportNudgeService);
  private readonly confirm = inject(ConfirmService);

  readonly auth = inject(AuthStore);
  private readonly drafts = inject(DraftStore);
  private readonly tagService = inject(TagService);
  readonly multiQuote = inject(MultiQuoteService);
  private readonly stream = inject(NotificationStreamService);

  readonly reactionKinds = REACTION_KINDS;
  readonly similar = signal<ThreadListItem[]>([]);
  readonly reactionPickerFor = signal<number | null>(null);
  /** Message whose «who reacted» list is open, or null. */
  readonly reactorsFor = signal<number | null>(null);
  /** Post whose overflow menu («…») is open. */
  readonly menuFor = signal<number | null>(null);
  /** Set when the poll detects answers this view does not show yet. */
  readonly newReplies = signal(false);
  /** Author being warned from the overflow menu (staff only). */
  readonly warningPost = signal<Post | null>(null);
  readonly warningReason = signal('');
  readonly warningPoints = signal(2);

  /** Casts a select value in the template (Angular templates lack globals). */
  toNumber(value: string | number): number {
    return Number(value);
  }
  readonly prefixOptions = signal<ThreadPrefix[]>([]);
  readonly decorateOpen = signal(false);
  readonly prefixChoice = signal('');
  readonly tagBox = signal('');
  readonly tagSuggestions = signal<Tag[]>([]);
  readonly revealedIgnored = signal<ReadonlySet<number>>(new Set());
  readonly historyPostId = signal<number | null>(null);
  readonly historyCanRestore = signal(false);

  readonly thread = signal<ThreadDetail | null>(null);
  readonly currentPage = signal(0);
  readonly loading = signal(true);
  readonly replyBox = signal('');

  /** New reply marked as sensitive (collapsed behind a warning). */
  readonly replySensitive = signal(false);
  /** Same ceiling the API enforces on a reply. */
  readonly replyMaxLength = REPLY_MAX_LENGTH;
  readonly replyTooLong = computed(() => this.replyBox().length > REPLY_MAX_LENGTH);

  /** Posts already revealed by the reader in this visit. */
  readonly revealed = signal<Set<number>>(new Set());
  readonly editingPostId = signal<number | null>(null);
  readonly editBox = signal('');
  readonly editReasonBox = signal('');
  readonly sending = signal(false);
  readonly staffPanelOpen = signal(false);
  readonly renameBox = signal('');
  readonly boards = signal<CategoryGroup[]>([]);
  readonly moveTarget = signal('');
  readonly reportingPostId = signal<number | null>(null);
  readonly reportReason = signal('');
  readonly reportCategory = signal<ReportCategory>('RULE_BREAK');
  readonly reportCategories = REPORT_CATEGORIES;
  protected readonly renderRichText = renderRichText;

  /** Poll that watches for answers published by other members. */
  private replyPoll: Subscription | null = null;
  /** Live push channel: a notification may be a reply to this very thread. */
  private streamSubscription: Subscription | null = null;
  /** Thread reference the poll and the push channel are watching. */
  private watchedRef: string | null = null;

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      // The URL names the thread by its public key (`/t/<uuid>`, what every
      // listing links to) or by its numeric id (older links); the API takes both.
      const ref = params.get('id');
      if (ref) {
        this.openAt(ref, this.requestedPage(), this.requestedPostRef());
        this.api.similarThreads(ref, 5)
            .subscribe((list) => this.similar.set(list), () => this.similar.set([]));
        this.watchNewReplies(ref);
      }
    });
    if (this.auth.isStaff()) {
      this.api.categories().subscribe((tree) => this.boards.set(tree));
    }
    this.api.prefixes().subscribe((prefixes) => this.prefixOptions.set(prefixes));
  }

  ngOnDestroy(): void {
    this.replyPoll?.unsubscribe();
    this.streamSubscription?.unsubscribe();
  }

  /**
   * Opens the thread on the page the URL asks for. A permalink names its
   * page (`?page=N#post-key`); an older link, a notification or a report
   * only carry the anchor, so the page is asked to the server first —the
   * message may live on page 3 and an anchor is useless on page 0.
   */
  private openAt(ref: string, page: number | null, postRef: string | null): void {
    if (page !== null || postRef === null) {
      this.load(ref, page ?? 0);
      return;
    }
    this.loading.set(true);
    this.api.postLocation(postRef).subscribe({
      next: (location) => this.load(ref, location.page),
      // Not found or not visible: the thread still opens, from the start.
      error: () => this.load(ref, 0),
    });
  }

  /** `?page=N` of the current URL, or null when the URL does not name one. */
  private requestedPage(): number | null {
    const raw = this.route.snapshot.queryParamMap.get('page');
    if (raw === null) {
      return null;
    }
    const page = Number(raw);
    return Number.isInteger(page) && page >= 0 ? page : null;
  }

  /** The message key of a `#post-<key>` anchor in the current URL, if any. */
  private requestedPostRef(): string | null {
    // The router knows the fragment it is navigating to; the address bar is
    // the fallback for a page opened straight from a pasted link.
    const fragment = this.route.snapshot.fragment ?? window.location.hash.replace(/^#/, '');
    return fragment.startsWith('post-') && fragment.length > 'post-'.length ? fragment.slice('post-'.length) : null;
  }

  /**
   * Raises the "new answer" banner instead of reloading the page: the member
   * decides when to update. Two sources feed it: the live push channel (a
   * notification while reading is very often a reply here, so the check runs
   * at once) and a slow poll for the readers the channel does not reach
   * (guests, a tab whose connection dropped). A hidden tab does not poll.
   */
  private watchNewReplies(ref: string): void {
    this.watchedRef = ref;
    this.replyPoll?.unsubscribe();
    this.replyPoll = interval(POLL_EVERY_MS)
        .pipe(filter(() => typeof document === 'undefined' || document.visibilityState !== 'hidden'))
        .subscribe(() => this.checkForNewReplies());
    if (this.streamSubscription === null) {
      this.streamSubscription = this.stream.events
          .pipe(filter((event) => event === 'notification'))
          .subscribe(() => this.checkForNewReplies());
    }
  }

  /** One lightweight request (1 post) comparing totals with the loaded view. */
  private checkForNewReplies(): void {
    const ref = this.watchedRef;
    const current = this.thread();
    if (ref === null || !current || this.loading() || this.newReplies()) {
      return;
    }
    this.api.thread(ref, 0, 1).subscribe({
      next: (fresh) => {
        if (fresh.posts.totalElements > current.posts.totalElements) {
          this.newReplies.set(true);
        }
      },
      error: () => undefined,
    });
  }

  /** Jumps to the last page to show the answers that arrived. */
  acknowledgeNewReplies(): void {
    this.newReplies.set(false);
    const current = this.thread();
    if (current) {
      this.rememberPage(this.lastPage());
      this.load(current.id, this.lastPage());
    }
  }

  // ---- Menú contextual «…» de cada mensaje ----

  togglePostMenu(post: Post): void {
    this.menuFor.update((value) => (value === post.id ? null : post.id));
  }

  closePostMenu(): void {
    if (this.menuFor() === null) {
      return;
    }
    this.menuFor.set(null);
    // Focus goes back to the «…» button that opened the menu, so a keyboard
    // user does not land at the top of the page after choosing an action.
    const trigger = document.activeElement?.closest('.menu-anchor')?.querySelector<HTMLElement>('button');
    trigger?.focus();
  }

  /** Arrow keys walk the actions of the open menu; Home/End jump to the ends. */
  onMenuKeydown(event: KeyboardEvent): void {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) {
      return;
    }
    const menu = event.currentTarget as HTMLElement;
    const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'));
    if (items.length === 0) {
      return;
    }
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'Home' ? 0
        : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % items.length
        : (current - 1 + items.length) % items.length;
    items[next].focus();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.closePostMenu();
    this.reactionPickerFor.set(null);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closePostMenu();
    this.reactionPickerFor.set(null);
    if (this.decorateOpen()) {
      this.decorateOpen.set(false);
    }
    if (this.reportingPostId() !== null) {
      this.cancelReport();
    }
    this.reactorsFor.set(null);
    if (this.warningPost()) {
      this.cancelWarn();
    }
    if (this.historyPostId() !== null) {
      this.historyPostId.set(null);
    }
    if (this.staffPanelOpen()) {
      this.staffPanelOpen.set(false);
    }
  }

  /** Focuses the composer to answer the thread (mobile-friendly shortcut). */
  focusComposer(): void {
    document.querySelector<HTMLTextAreaElement>('#reply-composer textarea')?.focus();
  }

  // ---- Advertencia desde el menú (staff) ----

  openWarn(post: Post): void {
    this.closePostMenu();
    this.warningPost.set(post);
    this.warningReason.set('');
    this.warningPoints.set(2);
  }

  cancelWarn(): void {
    this.warningPost.set(null);
  }

  sendWarn(): void {
    const post = this.warningPost();
    const reason = this.warningReason().trim();
    if (!post || reason.length < 5) {
      this.toast.error('Explica el motivo del aviso con al menos 5 caracteres.');
      return;
    }
    this.moderationApi.warnUser(post.author.username, reason, this.warningPoints()).subscribe({
      next: () => {
        this.warningPost.set(null);
        this.toast.info(`Aviso enviado a ${post.author.username}.`);
      },
      error: (error) => this.toast.error(this.messageOf(error, 'No se pudo enviar el aviso.')),
    });
  }

  // ---- Prefijo y etiquetas del hilo (autor o equipo) ----

  /** Whether the viewer may change the prefix and the tags of the thread. */
  canDecorate(): boolean {
    const current = this.thread();
    return !!current && (this.auth.isStaff() || this.auth.user()?.username === current.author.username);
  }

  /** Opens the decoration editor with the current values. */
  openDecorate(): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    this.prefixChoice.set(current.prefix?.key ?? '');
    this.tagBox.set(this.tagService.format(current.tags.map((tag) => tag.title)));
    this.decorateOpen.set(true);
  }

  /** Live suggestions for the tag input of the editor. */
  onDecorateTagInput(value: string): void {
    this.tagBox.set(value);
    const term = value.split(',').pop()?.trim() ?? '';
    this.tagService.suggest(term).subscribe((tags) => {
      const chosen = this.tagService.parse(value).map((tag) => tag.toLowerCase());
      this.tagSuggestions.set(tags.filter((tag) => !chosen.includes(tag.slug)));
    });
  }

  /** Saves prefix and tags and refreshes the thread header. */
  saveDecorate(): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const prefix = this.prefixChoice() || null;
    const tags = this.tagService.parse(this.tagBox());
    this.api.setThreadPrefix(current.id, prefix).subscribe({
      next: (savedPrefix) => {
        this.api.setThreadTags(current.id, tags).subscribe({
          next: (savedTags) => {
            const fresh = this.thread();
            if (fresh) {
              this.thread.set({ ...fresh, prefix: savedPrefix, tags: savedTags });
            }
            this.decorateOpen.set(false);
          },
          error: (error) => this.toast.error(this.messageOf(error, 'No se pudieron guardar las etiquetas.')),
        });
      },
      error: (error) => this.toast.error(this.messageOf(error, 'No se pudo guardar el prefijo.')),
    });
  }

  /** True when the decoration editor holds more tags than allowed. */
  get decorateTooManyTags(): boolean {
    return this.tagService.parse(this.tagBox()).length >= this.tagService.maxTagsPerThread;
  }

  // ---- Multi-cita (respuesta múltiple) ----

  /** Toggles a message inside the multi-quote selection. */
  toggleQuoted(post: Post): void {
    this.multiQuote.toggle(post);
  }

  /** Pours every selected message into the composer as quotes. */
  insertQuotes(): void {
    const quotes = this.multiQuote.renderQuotes();
    if (!quotes) {
      return;
    }
    const existing = this.replyBox();
    this.replyBox.set(existing.trim().length > 0 ? existing + '\n' + quotes : quotes);
    this.multiQuote.clear();
    this.focusComposer();
  }

  // ---- Miembros ignorados ----

  /** Whether a collapsed (ignored) message is temporarily revealed. */
  isRevealed(post: Post): boolean {
    return this.revealedIgnored().has(post.id);
  }

  /** Shows an ignored message after its placeholder. */
  revealIgnored(post: Post): void {
    this.revealedIgnored.update((current) => new Set(current).add(post.id));
  }

  // ---- Historial de ediciones ----

  /** Opens the edit history dialog of a message (its author or the staff). */
  openHistory(post: Post): void {
    this.historyPostId.set(post.id);
    this.historyCanRestore.set(this.canManage(post));
  }

  /** Applies a restored revision to the visible page. */
  onRevisionRestored(updated: Post): void {
    this.replacePost(updated);
    this.historyPostId.set(null);
  }

  /** Pins or unpins a message instantly; the server corrects on failure. */
  togglePin(post: Post): void {
    const previous = post.pinned;
    this.replacePost({ ...post, pinned: !previous });
    this.moderationApi.togglePinPost(post.id).subscribe({
      next: (result) => {
        const current = this.thread();
        if (current) {
          const target = current.posts.items.find((item) => item.id === post.id);
          if (target) {
            this.replacePost({ ...target, pinned: result.pinned });
          }
        }
      },
      error: () => this.replacePost({ ...post, pinned: previous }),
    });
  }


  /** Staff: quick action that sends the message to the queue as spam. */
  async flagSpam(post: Post): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Marcar como spam',
      message: 'Se abrirá una denuncia automática y el mensaje quedará señalado para el equipo.',
      confirmLabel: 'Marcar spam',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.moderationApi.flagPostAsSpam(post.id).subscribe({
      next: () => this.toast.info('Mensaje marcado como spam y enviado a la cola de revisión.'),
      error: () => this.toast.error('No se pudo marcar como spam.'),
    });
  }

  /**
   * Registers a reaction optimistically: the chip updates the instant it is
   * pressed and the server confirmation (or the rollback) corrects it after.
   */
  react(post: Post, type: ReactionKind): void {
    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login']);
      return;
    }
    const previous: Post = { ...post, reactions: post.reactions.map((entry) => ({ ...entry })) };
    const hadMine = post.myReaction !== null;
    const mine = hadMine && post.myReaction === type ? null : type;

    let reactions = post.reactions
        .map((entry) => ({ ...entry }))
        .filter((entry) => !(mine !== null && entry.type === mine && entry.count <= 0));
    if (hadMine) {
      const oldType = post.myReaction as ReactionKind;
      reactions = reactions.map((entry) =>
        entry.type === oldType ? { ...entry, count: Math.max(0, entry.count - 1) } : entry);
    }
    if (mine !== null) {
      const existing = reactions.find((entry) => entry.type === mine);
      reactions = existing
        ? reactions.map((entry) => (entry.type === mine ? { ...entry, count: entry.count + 1 } : entry))
        : [...reactions, { type: mine, count: 1 } as ReactionCount];
    }
    const delta = mine === null ? -1 : hadMine ? 0 : 1;
    this.replacePost({
      ...post,
      myReaction: mine,
      reactions: reactions.filter((entry) => entry.count > 0).sort((a, b) => b.count - a.count),
      reactionScore: post.reactionScore + delta,
    });
    this.reactionPickerFor.set(null);

    this.api.react(post.publicKey || post.id, type).subscribe({
      next: (result) => {
        this.replacePost({ ...post, reactionScore: result.reactionScore, myReaction: result.myReaction,
          reactions: result.reactions });
      },
      error: () => {
        this.replacePost(previous);
        this.toast.error('No se pudo registrar la reacción.');
      },
    });
  }

  /**
   * Gives or removes a thanks independently from the reaction. The count and
   * pressed state update immediately, then the server response becomes the
   * source of truth.
   */
  toggleThanks(post: Post): void {
    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login']);
      return;
    }
    const previous: Post = { ...post };
    const thanked = post.thankedByMe === true;
    this.replacePost({
      ...post,
      thankedByMe: !thanked,
      thanksCount: Math.max(0, (post.thanksCount ?? 0) + (thanked ? -1 : 1)),
    });
    this.api.thank(post.publicKey || post.id).subscribe({
      next: (result) => {
        const current = this.thread()?.posts.items.find((item) => item.id === post.id) ?? post;
        this.replacePost({ ...current, thanksCount: result.thanksCount, thankedByMe: result.thankedByMe });
      },
      error: () => {
        const current = this.thread()?.posts.items.find((item) => item.id === post.id);
        this.replacePost({ ...(current ?? post), thanksCount: previous.thanksCount,
          thankedByMe: previous.thankedByMe });
        this.toast.error('No se pudo registrar el agradecimiento.');
      },
    });
  }

  /** Icon shown for a reaction kind. */
  iconOf(type: string): string {
    return reactionIcon(type);
  }

  /** Visible label of a reaction kind. */
  labelOf(type: string): string {
    return reactionLabel(type);
  }

  /** Count of one reaction kind inside a post (0 when absent). */
  countOf(post: Post, type: ReactionKind): number {
    return post.reactions.find((entry) => entry.type === type)?.count ?? 0;
  }

  togglePicker(post: Post): void {
    this.reactionPickerFor.update((current) => current === post.id ? null : post.id);
  }

  /** Fills the composer quoting the given message. */
  /**
   * Quotes a message in the composer. Like the classic forums, a quote of a
   * quote is dropped: the lines the other member was already quoting (and
   * their «escribió:» header) do not travel again, so a long exchange does
   * not nest into a staircase.
   */
  quotePost(post: Post): void {
    const own = post.content.split('\n').filter((line) => !/^>/.test(line));
    const trimmed = own.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const quoted = (trimmed || '…').split('\n').map((line) => '> ' + line).join('\n');
    const existing = this.replyBox().trimEnd();
    const block = '> @' + post.author.username + ' escribió:\n' + quoted + '\n\n';
    this.replyBox.set(existing ? existing + '\n\n' + block : block);
    this.focusComposer();
  }

  /**
   * Trophy medal tiers under the avatar (XF-style): bronze from 5 points,
   * silver from 25 and gold from 100.
   */
  medalsOf(points: number): string[] {
    const medals: string[] = [];
    if (points >= 5) {
      medals.push('bronze');
    }
    if (points >= 25) {
      medals.push('silver');
    }
    if (points >= 100) {
      medals.push('gold');
    }
    return medals;
  }

  /** Whether a post is currently covered by its sensitive warning. */
  isCovered(post: Post): boolean {
    return post.sensitiveContent === true && !this.revealed().has(post.id);
  }

  /** Reveals one sensitive post for this visit. */
  reveal(postId: number): void {
    this.revealed.update((current) => new Set(current).add(postId));
  }

  sendReply(): void {
    const content = this.replyBox().trim();
    const current = this.thread();
    if (!content || !current || this.replyTooLong()) {
      return;
    }
    this.sending.set(true);
    const sensitive = this.replySensitive();
    this.api.reply(current.id, content, sensitive).subscribe({
      next: (created) => {
        this.drafts.save('reply.' + current.id, '');
        this.replyBox.set('');
        this.replySensitive.set(false);
        this.sending.set(false);
        this.insertReply(created);
        if (created.supportOffered) {
          this.supportNudge.offer();
        }
      },
      error: (error) => {
        this.sending.set(false);
        this.toast.error(this.messageOf(error, 'No se pudo publicar la respuesta.'));
      },
    });
  }

  toggleWatch(): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const previous = current.watching;
    this.thread.set({ ...current, watching: !previous });
    this.api.toggleWatch(current.id).subscribe({
      next: (result) => {
        const fresh = this.thread();
        if (fresh) {
          this.thread.set({ ...fresh, watching: result.watching });
        }
      },
      error: () => this.thread.set({ ...current, watching: previous }),
    });
  }

  toggleBookmark(): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const previous = current.bookmarked;
    this.thread.set({ ...current, bookmarked: !previous });
    this.api.toggleBookmark(current.id).subscribe({
      next: (result) => {
        const fresh = this.thread();
        if (fresh) {
          this.thread.set({ ...fresh, bookmarked: result.bookmarked });
        }
      },
      error: () => this.thread.set({ ...current, bookmarked: previous }),
    });
  }

  async moderate(sticky: boolean, locked: boolean): Promise<void> {
    const current = this.thread();
    if (!current) {
      return;
    }
    // Describe the one flag that changes, not the pair: the two strip buttons
    // flip one each, and the dialog used to talk about sticking even when the
    // member was closing the thread.
    const change = sticky !== current.sticky
      ? {
        title: sticky ? 'Fijar hilo' : 'Dejar de fijar el hilo',
        message: sticky
          ? 'El hilo se mostrará al principio de su foro.'
          : 'El hilo volverá a ordenarse por su última respuesta.',
      }
      : {
        title: locked ? 'Cerrar hilo' : 'Reabrir hilo',
        message: locked
          ? 'El hilo no admitirá más respuestas hasta que se reabra.'
          : 'El hilo volverá a admitir respuestas.',
      };
    const confirmed = await this.confirm.confirm({ ...change, confirmLabel: 'Aplicar' });
    if (!confirmed) {
      return;
    }
    const previous = { sticky: current.sticky, locked: current.locked };
    this.thread.set({ ...current, sticky, locked });
    this.api.moderate(current.id, sticky, locked).subscribe({
      error: (error) => {
        this.thread.set({ ...current, ...previous });
        this.toast.error(this.messageOf(error, 'Acción de moderación rechazada.'));
      },
    });
  }

  toggleStaffPanel(): void {
    const current = this.thread();
    this.staffPanelOpen.update((open) => !open);
    this.renameBox.set(current?.title ?? '');
    this.moveTarget.set(current?.categorySlug ?? '');
  }

  applyRename(): void {
    const current = this.thread();
    const title = this.renameBox().trim();
    if (!current || title.length < 5) {
      this.toast.error('El título necesita al menos 5 caracteres.');
      return;
    }
    this.api.renameThread(current.id, title).subscribe({
      next: (updated) => {
        this.staffPanelOpen.set(false);
        this.thread.set(updated);
      },
      error: (error) => this.toast.error(this.messageOf(error, 'No se pudo renombrar el hilo.')),
    });
  }

  applyMove(): void {
    const current = this.thread();
    const target = this.moveTarget();
    if (!current || !target || target === current.categorySlug) {
      return;
    }
    this.api.moveThread(current.id, target).subscribe({
      next: () => {
        this.staffPanelOpen.set(false);
        this.load(current.id, this.currentPage());
      },
      error: (error) => this.toast.error(this.messageOf(error, 'No se pudo mover el hilo.')),
    });
  }

  async removeThread(): Promise<void> {
    const current = this.thread();
    if (!current) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: 'Eliminar hilo',
      message: 'El hilo desaparecerá para los miembros, pero podrás restaurarlo desde aquí.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.api.deleteThread(current.id, 'Eliminado desde el hilo').subscribe({
      next: () => {
        this.load(current.id, this.currentPage());
      },
      error: (error) => this.toast.error(this.messageOf(error, 'No se pudo eliminar el hilo.')),
    });
  }

  async restoreThread(): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Restaurar hilo',
      message: 'El hilo volverá a ser visible para todos los miembros.',
      confirmLabel: 'Restaurar',
    });
    if (!confirmed) {
      return;
    }
    const current = this.thread();
    if (!current) {
      return;
    }
    this.api.restoreThread(current.id).subscribe({
      next: () => {
        this.load(current.id, this.currentPage());
      },
      error: () => this.toast.error('No se pudo restaurar el hilo.'),
    });
  }

  askReport(post: Post): void {
    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login']);
      return;
    }
    this.reportingPostId.set(post.id);
    this.reportReason.set('');
    this.reportCategory.set('RULE_BREAK');
  }

  cancelReport(): void {
    this.reportingPostId.set(null);
  }

  sendReport(): void {
    const postId = this.reportingPostId();
    const reason = this.reportReason().trim();
    if (postId === null || reason.length < 5) {
      this.toast.error('Explica el motivo con al menos 5 caracteres.');
      return;
    }
    this.api.createReport(postId, reason, this.reportCategory()).subscribe({
      next: () => {
        this.reportingPostId.set(null);
        this.toast.info('Denuncia enviada. El equipo la revisará pronto.');
      },
      error: (error) => this.toast.error(this.messageOf(error, 'No se pudo enviar la denuncia.')),
    });
  }

  // ---- Mejor respuesta (hilo resuelto) ----
  /**
   * A reply can be the solution; the opening message cannot answer itself.
   * On the first page the opener is the first message the thread shows, except
   * when a pinned reply leads the page; a held or pinned message is never it.
   */
  canSolve(post: Post): boolean {
    const current = this.thread();
    if (!current || current.bestAnswerPostId === post.id || post.quarantined || this.isOpening(post)) {
      return false;
    }
    return this.auth.isStaff() || this.auth.user()?.username === current.author.username;
  }

  private isOpening(post: Post): boolean {
    const current = this.thread();
    if (!current || this.currentPage() !== 0 || post.pinned) {
      return false;
    }
    const opener = current.posts.items.find((item) => !item.pinned);
    return opener?.id === post.id && post.author.username === current.author.username;
  }

  markSolution(post: Post): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const previous = current.bestAnswerPostId;
    this.thread.set({ ...current, bestAnswerPostId: post.id });
    this.api.setBestAnswer(current.publicKey || current.id, post.publicKey || post.id).subscribe({
      error: () => {
        this.thread.set({ ...current, bestAnswerPostId: previous });
        this.toast.error('No se pudo marcar la solución.');
      },
    });
  }

  clearSolution(): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const previous = current.bestAnswerPostId;
    this.thread.set({ ...current, bestAnswerPostId: null });
    this.api.clearBestAnswer(current.publicKey || current.id).subscribe({
      error: () => {
        this.thread.set({ ...current, bestAnswerPostId: previous });
        this.toast.error('No se pudo retirar la solución.');
      },
    });
  }

  // ---- Enlace permanente al mensaje ----
  sharePost(post: Post): void {
    // The page travels in the link: whoever opens it lands on the message
    // even when the thread has grown past the first page.
    const url = window.location.origin + window.location.pathname
        + '?page=' + this.currentPage() + '#post-' + (post.publicKey || post.id);
    void navigator.clipboard?.writeText(url);
    this.toast.info('Enlace del mensaje copiado.');
  }

  // ---- Borrador de respuesta ----
  onReplyInput(text: string): void {
    this.replyBox.set(text);
    const current = this.thread();
    if (current) {
      this.drafts.save('reply.' + current.id, text);
    }
  }

  startEdit(post: Post): void {
    this.editingPostId.set(post.id);
    this.editBox.set(post.content);
    this.editReasonBox.set('');
  }

  saveEdit(): void {
    const id = this.editingPostId();
    const content = this.editBox().trim();
    if (id === null || !content) {
      return;
    }
    const post = this.thread()?.posts.items.find((item) => item.id === id);
    this.api.editPost(post?.publicKey || id, content, this.editReasonBox().trim() || undefined)
        .subscribe({
      next: (updated) => {
        this.editingPostId.set(null);
        this.replacePost(updated);
        if (updated.supportOffered) {
          this.supportNudge.offer();
        }
      },
      error: (error) => this.toast.error(this.messageOf(error, 'No se pudo editar el mensaje.')),
    });
  }

  cancelEdit(): void {
    this.editingPostId.set(null);
  }

  /**
   * Deletes one message. The thread only goes with it when it was the last
   * message left, and then the reader is taken back to the board; otherwise
   * the message leaves the page in place, with the counters that depend on it.
   */
  async removePost(post: Post): Promise<void> {
    const current = this.thread();
    if (!current) {
      return;
    }
    const lastOne = current.posts.totalElements <= 1;
    const confirmed = await this.confirm.confirm({
      title: 'Eliminar mensaje',
      message: lastOne
          ? 'Es el único mensaje del hilo: el hilo completo se eliminará con él.'
          : 'El mensaje dejará de verse en el hilo. Esta acción se registra.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.api.deletePost(post.publicKey || post.id).subscribe({
      next: () => {
        if (lastOne) {
          this.toast.info('El hilo se ha eliminado con su último mensaje.');
          void this.router.navigate(['/c', current.categorySlug]);
          return;
        }
        this.dropPost(post);
        this.toast.info('Mensaje eliminado.');
      },
      error: (error) => this.toast.error(this.messageOf(error, 'No se pudo eliminar el mensaje.')),
    });
  }

  canManage(post: Post): boolean {
    const user = this.auth.user();
    return this.auth.isStaff() || user?.username === post.author.username;
  }

  goToPage(page: number): void {
    const current = this.thread();
    if (current) {
      // Cambiar de página devuelve al principio del hilo, como una recarga de foro.
      window.scrollTo({ top: 0, behavior: 'auto' });
      this.rememberPage(page);
      this.load(current.id, page);
    }
  }

  /**
   * Keeps the page in the address bar (`?page=N`, no history entry, no
   * anchor) so a reload or a copied address comes back to the same page.
   */
  private rememberPage(page: number): void {
    void this.router.navigate([], {
      queryParams: { page: page > 0 ? page : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /**
   * Shows a published answer immediately: appended to the current page when
   * it is the last one (with a smooth scroll to it) or, otherwise, a jump to
   * the last page. No reload is ever involved.
   */
  private insertReply(created: Post): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const onLastPage = this.currentPage() >= current.posts.totalPages - 1;
    if (!onLastPage) {
      this.rememberPage(this.lastPage());
      this.load(current.id, this.lastPage());
      return;
    }
    const totalElements = current.posts.totalElements + 1;
    const totalPages = Math.max(1, Math.ceil(totalElements / Math.max(1, current.posts.size)));
    current.posts = {
      ...current.posts,
      items: [...current.posts.items, created],
      totalElements,
      totalPages,
    };
    this.thread.set({ ...current });
    this.newReplies.set(false);
    setTimeout(() => {
      document.getElementById('post-' + (created.publicKey || created.id))
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  /** Takes a deleted message out of the loaded page and of the counters that showed it. */
  private dropPost(removed: Post): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const items = current.posts.items.filter((post) => post.id !== removed.id);
    const totalElements = Math.max(0, current.posts.totalElements - 1);
    const totalPages = Math.max(1, Math.ceil(totalElements / Math.max(1, current.posts.size)));
    this.thread.set({
      ...current,
      replyCount: removed.quarantined ? current.replyCount : Math.max(0, current.replyCount - 1),
      bestAnswerPostId: current.bestAnswerPostId === removed.id ? null : current.bestAnswerPostId,
      posts: { ...current.posts, items, totalElements, totalPages },
    });
    if (items.length === 0 && this.currentPage() > 0) {
      this.goToPage(this.currentPage() - 1);
    }
  }

  private replacePost(updated: Post): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const items = current.posts.items.map((post) => (post.id === updated.id ? updated : post));
    current.posts = { ...current.posts, items };
    this.thread.set({ ...current });
  }

  private lastPage(): number {
    const current = this.thread();
    if (!current) {
      return 0;
    }
    return Math.max(0, current.posts.totalPages - 1);
  }

  private load(ref: number | string, page: number): void {
    this.loading.set(true);
    this.currentPage.set(page);
    this.api.thread(ref, page).subscribe({
      next: (thread) => {
        this.thread.set(thread);
        this.loading.set(false);
        this.title.setTitle(`${thread.title} — Serenity`);
        const firstPost = thread.posts.items[0] as { content?: string } | undefined;
        this.seo.setDescription(firstPost?.content ?? thread.title, 'article');
        // Drafts are keyed by the numeric id, whichever way the URL named the thread.
        const draft = this.drafts.load('reply.' + thread.id);
        if (draft && !this.replyBox().trim()) {
          this.replyBox.set(draft);
          this.toast.info('Hemos recuperado el borrador que dejaste a medio escribir.');
        }
        this.scrollToHash();
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Hilo no encontrado.');
      },
    });
  }

  /**
   * Jumps to a message the thread map points at: a scroll when it sits on
   * this page, otherwise the page that holds it and then the scroll. The
   * address bar names the message either way, as a pasted permalink would.
   */
  jumpToPost(key: string): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const fragment = 'post-' + key;
    if (document.getElementById(fragment)) {
      void this.router.navigate([], { fragment, queryParamsHandling: 'preserve', replaceUrl: true });
      this.scrollToHash(fragment);
      return;
    }
    this.api.postLocation(key).subscribe({
      next: (location) => {
        void this.router.navigate([], {
          fragment,
          queryParams: { page: location.page > 0 ? location.page : null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
        this.load(current.publicKey || current.id, location.page);
      },
      error: () => this.toast.info('Ese mensaje ya no está disponible.'),
    });
  }

  private scrollToHash(anchor?: string): void {
    const hash = anchor ? '#' + anchor : window.location.hash;
    if (!hash.startsWith('#post-')) {
      return;
    }
    setTimeout(() => {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.add('post-highlight');
        setTimeout(() => target.classList.remove('post-highlight'), 2400);
      }
    }, 120);
  }

  private messageOf(error: unknown, fallback: string): string {
    return problemMessage(error, fallback);
  }
}
