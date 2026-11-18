import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, computed, effect, inject, signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { Subscription, interval } from 'rxjs';
import { filter } from 'rxjs/operators';
import { FormsModule } from '@angular/forms';

import {
  Post,
  ThreadDetail,
  ReactionKind,
  ThreadListItem,
} from '../../core/models/api.models';
import { ConfirmService } from '../../core/confirm.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { SupportNudgeService } from '../../core/support-nudge.service';
import { MultiQuoteService } from '../../core/multi-quote.service';
import { sessionIdentity } from '../../core/session-identity';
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
import { ReturnFocusDirective } from '../../shared/focus-on-show/return-focus.directive';
import { restoreFocus } from '../../shared/focus-on-show/restore-focus';
import { revealAndFocus } from '../../shared/focus-on-show/reveal-focus';
import { MenuKeysDirective } from '../../shared/menu-keys/menu-keys.directive';
import { ActionLayoutService } from '../../shared/responsive-actions/action-layout.service';
import { ResponsiveActionsDirective } from '../../shared/responsive-actions/responsive-actions.directive';
import { KeepOnScreenDirective } from '../../shared/keep-on-screen/keep-on-screen.directive';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { problemMessage, problemStatus } from '../../core/problem-detail';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { REACTION_KINDS, reactionIcon, reactionLabel } from '../../core/reaction-kinds';
import { ReactorsDialogComponent } from './reactors-dialog.component';
import { ReportDialogComponent, ReportSubmission } from '../../shared/report-dialog/report-dialog.component';
import { WarnDialogComponent, WarnSubmission } from '../../shared/warn-dialog/warn-dialog.component';
import { ThreadDecorateDialogComponent, ThreadDecoration } from './thread-decorate-dialog.component';
import { ThreadStaffToolsComponent } from './thread-staff-tools.component';
import { ThreadInlineModComponent } from './thread-inline-mod.component';
import { InlineSelection } from '../../shared/inline-mod/inline-selection';
import {
  lastPageOf, medalsOf, pageFromQuery, postRefFromFragment, reactionCountOf, withoutPost, withPostReplaced, withQuote,
  withReplyAppended,
} from './thread-page';
import { CrisisLineComponent } from '../../shared/crisis-line/crisis-line.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { findPostByRef, focusAfterModerationReload, focusAfterReaction, focusPendingReply, focusPostFragment, focusPublishedPost, jumpToThreadPost, rememberThreadPage, threadReturnUrl } from './thread-post-navigation';
import { ThreadReportState } from './thread-report-state';
import { ThreadPostState } from './thread-post-state';
import { ThreadReplyState } from './thread-reply-state';
import { ThreadModerationView } from './thread-moderation-state';

/** Backup poll for new replies; the live channel is the fast path. */
const POLL_EVERY_MS = 60000;
/** `ReplyRequest` on the API: between 2 and 20000 characters. */
const REPLY_MAX_LENGTH = 20000;

/**
 * Thread page: chronological messages with author cards, likes, replies,
 * watching and staff moderation — the heart of the XenForo experience. The
 * dialogs (report, warn, prefix and tags, who reacted, edit history), the
 * staff strip (`thread-staff-tools.component.ts`) and the page arithmetic
 * (`thread-page.ts`) live in their own files.
 */
@Component({
  selector: 'app-thread',
  standalone: true,
  imports: [NgTemplateOutlet, ResponsiveActionsDirective, BusyDirective, TPipe, CrisisLineComponent, RouterLink, FormsModule, AvatarComponent, PaginationComponent, RankBadgeComponent, RelativeTimePipe,
    ThreadMapComponent, ReactorsDialogComponent, ReportDialogComponent, WarnDialogComponent,
    ThreadDecorateDialogComponent, ThreadStaffToolsComponent, ThreadInlineModComponent, MenuKeysDirective,
    KeepOnScreenDirective, ReturnFocusDirective, LoadErrorComponent,
    PresenceDotComponent, MemberHoverDirective,
    ThreadIconsComponent, PollBoxComponent, AppIconComponent, PostEditorComponent, PrefixBadgeComponent,
    TagChipComponent, EditHistoryDialogComponent, FocusOnShowDirective, BreadcrumbsComponent],
  providers: [ThreadReportState, ThreadPostState, ThreadReplyState, ThreadModerationView, MultiQuoteService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './thread.component.html',
  styleUrl: './thread.component.scss',
})
export class ThreadComponent implements OnDestroy, OnInit {

  private readonly title = inject(Title);
  private readonly i18n = inject(I18nService);
  private readonly seo = inject(SeoService);
  private readonly api = inject(ForumApi);
  private readonly moderationApi = inject(ModerationApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(FeedbackService);
  private readonly supportNudge = inject(SupportNudgeService);
  private readonly confirm = inject(ConfirmService);
  readonly reportState = inject(ThreadReportState);
  readonly postState = inject(ThreadPostState);
  private readonly replyState = inject(ThreadReplyState);
  private readonly moderationView = inject(ThreadModerationView);

  readonly auth = inject(AuthStore);
  readonly actionLayout = inject(ActionLayoutService);
  private readonly drafts = inject(DraftStore);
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
  /** A warning is on its way: the dialog button waits and a second Enter does nothing. */
  readonly warnSending = signal(false);

  /** The «prefijo y etiquetas» editor is open. */
  readonly decorateOpen = signal(false);
  readonly revealedIgnored = signal<ReadonlySet<number>>(new Set());
  readonly historyPostId = signal<number | null>(null);
  readonly historyCanRestore = signal(false);

  readonly thread = signal<ThreadDetail | null>(null);
  readonly canReply = computed(() => {
    const current = this.thread();
    return !!current && !current.locked && !current.deleted && !current.awaitingReview;
  });
  readonly currentPage = signal(0);
  readonly loading = signal(true);
  /** The last load failed for a reason other than «no such thread»: offer a retry. */
  readonly failed = signal(false);
  private lastRef: number | string | null = null;
  private composerThread: number | null = null;
  private replyFocusOrigin: Element | null = null;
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
  readonly sending = computed(() => {
    const thread = this.thread();
    return thread !== null && this.replyState.busy(thread.id);
  });
  readonly reportingPostId = computed(() => {
    const id = this.reportState.target();
    return id !== null && this.reportable(id) ? id : null;
  });
  /** Only this dialog's message determines whether its submit button is busy. */
  readonly reportSending = this.reportState.sending;
  protected readonly renderRichText = renderRichText;
  protected readonly medalsOf = medalsOf;
  protected readonly countOf = reactionCountOf;
  /** Icon and visible label of a reaction kind. */
  protected readonly iconOf = reactionIcon;
  protected readonly labelOf = reactionLabel;

  /** Poll that watches for answers published by other members. */
  private replyPoll: Subscription | null = null;
  /** Live push channel: a notification may be a reply to this very thread. */
  private streamSubscription: Subscription | null = null;
  /** Thread reference the poll and the push channel are watching. */
  private watchedRef: string | null = null;
  private navigationSubscription: Subscription | null = null;
  private locationRequest: Subscription | null = null;
  private threadRequest: Subscription | null = null;
  private activeIntent: string | null = null;

  constructor() {
    // A compact menu must not reopen unexpectedly after a wider layout is used.
    effect(() => { if (this.actionLayout.expanded()) { this.menuFor.set(null); } });
    this.postState.connect({
      thread: () => this.thread(), page: () => this.currentPage(), loading: () => this.loading(),
      replace: (post) => this.replacePost(post), sessionChanged: () => this.onSessionChanged(),
      refreshFailed: () => this.reload(),
    });
    this.moderationView.connect({ thread: () => this.thread(), page: () => this.currentPage(),
      loading: () => this.loading(), refresh: () => this.reload(), clearSelection: () => this.picked.clear() });
    this.replyState.connect({
      thread: () => this.thread(), loading: () => this.loading(), viewerCurrent: () => this.postState.viewerCurrent(),
      text: () => this.replyBox(), clear: () => this.clearReply(), published: (post) => {
        this.insertReply(post);
        if (post.supportOffered) { this.supportNudge.offer(); }
      },
      previousPublished: (cleared) => { this.newReplies.set(true); if (cleared) { focusPendingReply(); } },
    });
  }

  private clearReply(): void {
    const thread = this.thread();
    if (thread) { this.drafts.save('reply.' + thread.id, ''); }
    this.replyBox.set(''); this.replySensitive.set(false);
  }

  private onSessionChanged(): void {
    this.drafts.clearAll(); this.replyBox.set(''); this.replySensitive.set(false); this.composerThread = null;
    this.editingPostId.set(null); this.warningPost.set(null); this.reactionPickerFor.set(null);
    const ref = this.route.snapshot.paramMap.get('id');
    if (ref) { this.openAt(ref, this.requestedPage(), this.requestedPostRef()); }
  }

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
    // Angular reuses this component when a bell item opens a different message
    // in the same thread. paramMap alone does not emit for a new fragment.
    this.navigationSubscription = this.router.events.pipe(filter((event) => event instanceof NavigationEnd))
        .subscribe(() => this.openChangedAnchor());
  }

  ngOnDestroy(): void {
    this.replyPoll?.unsubscribe();
    this.streamSubscription?.unsubscribe();
    this.navigationSubscription?.unsubscribe();
    this.locationRequest?.unsubscribe();
    this.threadRequest?.unsubscribe();
  }

  /**
   * Opens the thread on the page the URL asks for. A permalink names its
   * page (`?page=N#post-key`); an older link, a notification or a report
   * only carry the anchor, so the page is asked to the server first —the
   * message may live on page 3 and an anchor is useless on page 0.
   */
  private openAt(ref: string, page: number | null, postRef: string | null): void {
    this.moderationView.resetContext();
    this.reportState.resetContext();
    this.postState.resetContext();
    this.replyState.resetContext();
    this.locationRequest?.unsubscribe();
    this.threadRequest?.unsubscribe();
    const intent = JSON.stringify([ref, page, postRef]);
    this.activeIntent = intent;
    if (page !== null || postRef === null) {
      this.load(ref, page ?? 0, intent);
      return;
    }
    this.loading.set(true);
    this.locationRequest = this.api.postLocation(postRef).subscribe({
      next: (location) => this.load(ref, location.page, intent),
      // Not found or not visible: the thread still opens, from the start.
      error: () => this.load(ref, 0, intent),
    });
  }

  /** Respond to an anchor navigation even when the router reuses this thread. */
  private openChangedAnchor(): void {
    const ref = this.route.snapshot.paramMap.get('id');
    const postRef = this.requestedPostRef();
    if (!ref || ref !== this.watchedRef || !postRef) { return; }
    const page = this.requestedPage();
    const intent = JSON.stringify([ref, page, postRef]);
    // The initial route or an in-thread jump may already have started this load.
    if (this.loading() && (intent === this.activeIntent || (page !== null && page === this.currentPage()))) { return; }
    if (!this.loading() && (page === null || page === this.currentPage())
        && findPostByRef(this.thread()?.posts.items ?? [], postRef)) {
      this.scrollToHash('post-' + postRef);
    } else {
      this.openAt(ref, page, postRef);
    }
  }

  /** `?page=N` of the current URL, or null when the URL does not name one. */
  private requestedPage(): number | null {
    return pageFromQuery(this.route.snapshot.queryParamMap.get('page'));
  }

  /** The message key of a `#post-<key>` anchor in the current URL, if any. */
  private requestedPostRef(): string | null {
    // The router knows the fragment it is navigating to; the address bar is
    // the fallback for a page opened straight from a pasted link.
    return postRefFromFragment(this.route.snapshot.fragment ?? window.location.hash.replace(/^#/, ''));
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
      rememberThreadPage(this.router, lastPageOf(current));
      this.load(current.id, lastPageOf(current));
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

  /** Each anchor keeps its own layer open, but closes the other one. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    const target = event.target instanceof Element ? event.target : null;
    if (!target?.closest('.menu-anchor')) { this.closePostMenu(); }
    if (!target?.closest('.picker-anchor')) { this.closePicker(); }
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event?: Event): void {
    const fromConfirmation = event?.composedPath().some((node) => node instanceof Element && node.matches('.confirm-dialog'));
    if (event?.defaultPrevented || fromConfirmation || this.confirm.current?.() || document.querySelector('.confirm-dialog')) { return; }
    if (this.menuFor() !== null || this.reactionPickerFor() !== null || this.decorateOpen()
        || this.reportingPostId() !== null || this.reactorsFor() !== null || this.warningPost() || this.historyPostId() !== null) {
      event?.preventDefault();
    }
    this.closePostMenu();
    this.closePicker();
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
    // The staff panel closes itself: `ThreadStaffToolsComponent` listens too.
  }

  /** Preserve the thread and page when a guest signs in to participate. */
  returnToThread(): string { return threadReturnUrl(this.router.url, this.thread()); }

  private signInForThread(): void {
    void this.router.navigate(['/login'], { queryParams: { returnUrl: this.returnToThread() } });
  }

  /** Focuses the composer to answer the thread (mobile-friendly shortcut). */
  focusComposer(): void {
    if (!this.auth.isAuthenticated()) { this.signInForThread(); return; }
    document.querySelector<HTMLTextAreaElement>('#reply-composer textarea')?.focus();
  }

  // ---- Advertencia desde el menú (staff) ----

  openWarn(post: Post): void {
    this.closePostMenu();
    this.warningPost.set(post);
  }

  cancelWarn(): void {
    this.warningPost.set(null);
  }

  /** The dialog has validated the warning; this page only knows who receives it. */
  sendWarn(warning: WarnSubmission): void {
    const post = this.warningPost();
    if (!post) {
      return;
    }
    if (this.warnSending()) {
      return;
    }
    this.warnSending.set(true);
    this.moderationApi.warnUser(post.author.username, warning.reason, warning.points).subscribe({
      next: () => {
        this.warnSending.set(false);
        this.warningPost.set(null);
        this.toast.info(this.i18n.t('Aviso enviado a {name}.', { name: post.author.username }));
      },
      error: (error) => {
        this.warnSending.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo enviar el aviso.')));
      },
    });
  }

  // ---- Prefijo y etiquetas del hilo (autor o equipo) ----

  /** Whether the viewer may change the prefix and the tags of the thread. */
  canDecorate(): boolean {
    const current = this.thread();
    return !!current && (this.auth.canModerateContent() || this.auth.user()?.username === current.author.username);
  }

  /** Opens the decoration editor; it seeds itself from the thread. */
  openDecorate(): void {
    if (this.thread()) {
      this.decorateOpen.set(true);
    }
  }

  /** The editor saved: the header shows the new prefix and tags at once. */
  onDecorated(decoration: ThreadDecoration): void {
    const current = this.thread();
    if (current) {
      this.thread.set({ ...current, prefix: decoration.prefix, tags: decoration.tags });
    }
    this.decorateOpen.set(false);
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
    this.onReplyInput(existing.trim().length > 0 ? existing + '\n' + quotes : quotes);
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
      title: this.i18n.t('Marcar como spam'),
      message: this.i18n.t('Se abrirá una denuncia automática y el mensaje quedará señalado para el equipo.'),
      confirmLabel: this.i18n.t('Marcar spam'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.moderationApi.flagPostAsSpam(post.id).subscribe({
      next: () => this.toast.info(this.i18n.t('Mensaje marcado como spam y enviado a la cola de revisión.')),
      error: () => this.toast.error(this.i18n.t('No se pudo marcar como spam.')),
    });
  }

  /** Reactions and thanks have independent locks, optimistic updates and session scopes. */
  react(post: Post, type: ReactionKind): void {
    if (!this.auth.isAuthenticated()) { this.signInForThread(); return; }
    if (this.postState.react(post, type)) { focusAfterReaction(post, type); this.closePicker(); }
  }

  toggleThanks(post: Post): void {
    if (!this.auth.isAuthenticated()) { this.signInForThread(); return; }
    this.postState.thank(post);
  }

  togglePicker(post: Post): void {
    if (!this.auth.isAuthenticated()) { this.signInForThread(); return; }
    this.reactionPickerFor.update((current) => current === post.id ? null : post.id);
  }

  /** Closes the reaction picker; focus goes back to its button when it was inside (Escape, pick). */
  closePicker(): void {
    if (this.reactionPickerFor() === null) {
      return;
    }
    restoreFocus('.picker-btn[aria-expanded="true"]', document.querySelector('.picker'));
    this.reactionPickerFor.set(null);
  }

  /** Fills the composer quoting the given message (a quote of a quote is dropped). */
  quotePost(post: Post): void {
    this.onReplyInput(withQuote(this.replyBox(), post));
    this.focusComposer();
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
    if (!this.auth.isAuthenticated()) { this.signInForThread(); return; }
    const content = this.replyBox().trim();
    const current = this.thread();
    if (!content || !current || !this.canReply() || this.replyTooLong() || this.sending()) { return; }
    this.replyFocusOrigin = document.activeElement;
    this.replyState.send(current.id, content, this.replySensitive());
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

  askReport(post: Post): void {
    if (!this.auth.isAuthenticated()) { this.signInForThread(); return; }
    if (this.reportable(post.id)) { this.reportState.open(post.id); }
  }

  cancelReport(): void { this.reportState.close(); }

  reportBusy(post: Post): boolean { return this.auth.isAuthenticated() && this.reportState.busy(post.id); }

  /** Recheck the account and the visible message immediately before sending. */
  sendReport(report: ReportSubmission): void {
    if (!this.auth.isAuthenticated()) { this.signInForThread(); return; }
    const id = this.reportingPostId();
    if (id === null) { this.reportState.close(); return; }
    this.reportState.send(report, () => this.reportable(id));
  }

  private reportable(id: number): boolean {
    const post = this.thread()?.posts.items.find((item) => item.id === id);
    const viewer = this.auth.user();
    return !this.loading() && !!post && !!viewer && !post.author.staff && post.author.username !== viewer.username;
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
    return this.auth.canModerateContent() || this.auth.user()?.username === current.author.username;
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
        this.toast.error(this.i18n.t('No se pudo marcar la solución.'));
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
        this.toast.error(this.i18n.t('No se pudo retirar la solución.'));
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
    this.toast.info(this.i18n.t('Enlace del mensaje copiado.'));
  }

  // ---- Borrador de respuesta ----
  onReplyInput(text: string): void {
    this.replyBox.set(text);
    const current = this.thread();
    if (current) {
      this.replyState.edited(current.id);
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
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo editar el mensaje.'))),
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
      title: this.i18n.t('Eliminar mensaje'),
      message: lastOne
          ? this.i18n.t('Es el único mensaje del hilo: el hilo completo se eliminará con él.')
          : this.i18n.t('El mensaje dejará de verse en el hilo. Esta acción se registra.'),
      confirmLabel: this.i18n.t('Eliminar'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.api.deletePost(post.publicKey || post.id).subscribe({
      next: () => {
        if (lastOne) {
          this.toast.info(this.i18n.t('El hilo se ha eliminado con su último mensaje.'));
          void this.router.navigate(['/c', current.categorySlug]);
          return;
        }
        this.dropPost(post);
        this.toast.info(this.i18n.t('Mensaje eliminado.'));
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo eliminar el mensaje.'))),
    });
  }

  canManage(post: Post): boolean {
    const user = this.auth.user();
    return this.auth.canModerateContent() || user?.username === post.author.username;
  }

  /** Inline moderation: messages the team ticked on this page (`thread-inline-mod.component.ts` acts on them). */
  readonly picked = new InlineSelection<number>();

  /** The last message left with the thread: back to the board, as the single deletion does. */
  leaveDeletedThread(): void {
    const current = this.thread();
    this.toast.info(this.i18n.t('El hilo se ha eliminado con su último mensaje.'));
    void this.router.navigate(['/c', current?.categorySlug ?? '']);
  }

  /**
   * Fetches the current page again (the staff tools moved, hid or restored the
   * thread). `focusId` names the control to focus once the page is back: the
   * strip is re-rendered with the page and the button pressed no longer exists.
   */
  reload(focusId: string | null = null): void {
    const current = this.thread();
    if (current) {
      this.pendingFocus = focusId ? { id: focusId, scroll: false, origin: document.activeElement } : null;
      this.load(current.id, this.currentPage());
    }
  }

  goToPage(page: number): void {
    const current = this.thread();
    if (current) {
      // Cambiar de página devuelve al principio del hilo, como una recarga de foro.
      window.scrollTo({ top: 0, behavior: 'auto' });
      rememberThreadPage(this.router, page);
      this.load(current.id, page);
    }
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
    const onLastPage = this.currentPage() >= lastPageOf(current);
    this.toast.success(this.i18n.t('Respuesta publicada.'));
    const anchor = 'post-' + (created.publicKey || created.id);
    if (!onLastPage && this.replyBox().trim()) { this.newReplies.set(true); return; }
    if (!onLastPage) {
      rememberThreadPage(this.router, lastPageOf(current));
      this.pendingFocus = { id: anchor, scroll: true };
      this.load(current.id, lastPageOf(current));
      return;
    }
    this.thread.set(withReplyAppended(current, created));
    this.newReplies.set(false);
    // Keep an active draft or a focus the reader moved while the request was in flight.
    focusPublishedPost(anchor, this.replyFocusOrigin, () => !!this.replyBox().trim());
  }

  /**
   * What to focus once the next page load has rendered: the message a reply
   * published from an earlier page (scrolled into view) or the strip button
   * that replaced the one pressed (deleted ↔ restored; already in view).
   */
  private pendingFocus: { id: string; scroll: boolean; origin?: Element | null } | null = null;

  /** Takes a deleted message out of the loaded page and of the counters that showed it. */
  private dropPost(removed: Post): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const next = withoutPost(current, removed);
    this.thread.set(next);
    if (next.posts.items.length === 0 && this.currentPage() > 0) {
      this.goToPage(this.currentPage() - 1);
    }
  }

  patchThread(fields: Partial<ThreadDetail>): void { this.thread.update((current) => current ? { ...current, ...fields } : null); }

  private replacePost(updated: Post): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    this.thread.set(withPostReplaced(current, updated));
  }

  /** Repeats the load that failed (network, server), same thread and page. */
  retry(): void {
    if (this.lastRef !== null) {
      this.load(this.lastRef, this.currentPage());
    }
  }

  private load(ref: number | string, page: number, intent: string | null = null): void {
    this.moderationView.resetContext();
    this.reportState.resetContext();
    this.postState.resetContext();
    this.replyState.resetContext();
    this.locationRequest?.unsubscribe();
    this.locationRequest = null;
    this.threadRequest?.unsubscribe();
    this.activeIntent = intent;
    this.loading.set(true);
    this.failed.set(false);
    this.lastRef = ref;
    this.currentPage.set(page);
    const session = sessionIdentity(this.auth);
    this.threadRequest = this.api.thread(ref, page).subscribe({
      next: (thread) => {
        if (session !== sessionIdentity(this.auth)) { return; }
        if (this.composerThread !== thread.id) {
          this.replyBox.set(''); this.replySensitive.set(false); this.editingPostId.set(null); this.newReplies.set(false);
          this.composerThread = thread.id;
        }
        this.multiQuote.selectThread(thread.id);
        this.thread.set(thread);
        this.picked.retain(thread.posts.items.map((post) => post.id));
        this.loading.set(false);
        this.postState.loaded();
        this.title.setTitle(`${thread.title} — Serenity`);
        const firstPost = thread.posts.items[0] as { content?: string } | undefined;
        this.seo.setDescription(firstPost?.content ?? thread.title, 'article');
        // Drafts are keyed by the numeric id, whichever way the URL named the thread.
        const draft = this.drafts.load('reply.' + thread.id);
        if (draft && !this.replyBox().trim()) {
          this.replyBox.set(draft);
          this.toast.info(this.i18n.t('Hemos recuperado el borrador que dejaste a medio escribir.'));
        }
        this.replyState.loaded();
        this.moderationView.loaded();
        if (this.loading()) { return; }
        if (this.pendingFocus) {
          const pending = this.pendingFocus;
          this.pendingFocus = null;
          setTimeout(() => pending.scroll ? revealAndFocus(pending.id) : focusAfterModerationReload(pending.id, pending.origin ?? null), 120);
          return;
        }
        this.scrollToHash();
      },
      error: (error) => {
        if (session !== sessionIdentity(this.auth)) { return; }
        this.loading.set(false);
        this.thread.set(null);
        const status = problemStatus(error);
        if (status === 404 || status === 410) {
          // The page itself says «Hilo no encontrado»; no toast on top.
          this.title.setTitle(this.i18n.t('Hilo no encontrado') + ' — Serenity');
          return;
        }
        this.failed.set(true);
        this.toast.error(problemMessage(error, this.i18n.t('No pudimos cargar el hilo.')));
      },
    });
  }

  /** Jump from the thread map, loading the target's page if needed. */
  jumpToPost(key: string): void {
    jumpToThreadPost(key, {
      thread: this.thread(), router: this.router, api: this.api,
      load: (ref, page) => this.load(ref, page),
      missing: () => this.toast.info(this.i18n.t('Ese mensaje ya no está disponible.')),
    });
  }

  private scrollToHash(anchor?: string): void {
    const fragment = anchor ?? this.route.snapshot.fragment ?? window.location.hash.replace(/^#/, '');
    focusPostFragment(fragment, this.thread()?.posts.items ?? []);
  }
}
