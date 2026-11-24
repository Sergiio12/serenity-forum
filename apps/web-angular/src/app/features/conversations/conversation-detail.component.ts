import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { FormsModule } from '@angular/forms';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ConversationDetail, ConversationMessage } from '../../core/models/api.models';
import { NotificationStore } from '../../core/notification-store';
import { NotificationStreamService } from '../../core/notification-stream.service';
import { renderRichText } from '../../shared/rich-text';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { revealAndFocus } from '../../shared/focus-on-show/reveal-focus';
import { problemMessage, problemStatus } from '../../core/problem-detail';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { PrivateConversationDrafts, PrivateSendResult } from './private-conversation-drafts';

/** Same ceiling as `ConversationMessageRequest` on the API. */
export const MESSAGE_MAX_LENGTH = 5000;

/**
 * Private conversation view. The router reuses it between conversation URLs:
 * all requests and confirmations therefore belong to one route revision, not
 * merely to the lifetime of this component.
 */
@Component({
  selector: 'app-conversation-detail',
  standalone: true,
  imports: [BusyDirective, TPipe, FormsModule, AvatarComponent, RankBadgeComponent, RelativeTimePipe, MemberHoverDirective,
    PostEditorComponent, AppIconComponent, BreadcrumbsComponent, IllustrationComponent, LoadErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './conversation-detail.component.html',
  styleUrl: './conversation-detail.component.scss',
})
export class ConversationDetailComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(FeedbackService);
  private readonly stream = inject(NotificationStreamService);
  private readonly notifications = inject(NotificationStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly drafts = inject(PrivateConversationDrafts);

  readonly auth = inject(AuthStore);
  private viewEpoch = this.auth.sessionEpoch();
  private viewToken = this.auth.token();
  readonly render = renderRichText;
  readonly maxLength = MESSAGE_MAX_LENGTH;

  readonly conversation = signal<ConversationDetail | null>(null);
  readonly notFound = signal(false);
  readonly failed = signal(false);
  readonly loading = signal(true);
  readonly replyBody = signal('');
  readonly sending = signal(false);
  readonly leaving = signal(false);
  readonly hasOlder = signal(false);
  readonly loadingOlder = signal(false);
  readonly olderFailed = signal(false);
  readonly newMessages = signal(false);
  readonly loadingNewMessages = signal(false);

  private currentRef = '';
  private routeRevision = 0;
  private loadSequence = 0;
  private refreshSequence = 0;
  private olderSequence = 0;
  private pendingLatest: ConversationDetail | null = null;
  private pendingLatestNeedsRefresh = false;
  private ownConfirmation: unknown = null;

  constructor() {
    effect(() => {
      const epoch = this.auth.sessionEpoch();
      const token = this.auth.token();
      if (epoch === this.viewEpoch && token === this.viewToken) { return; }
      this.viewEpoch = epoch;
      this.viewToken = token;
      this.routeRevision++;
      this.loadSequence++;
      this.refreshSequence++;
      this.olderSequence++;
      this.cancelOwnConfirmation();
      this.conversation.set(null);
      this.replyBody.set('');
      this.sending.set(false);
      this.leaving.set(false);
      this.hasOlder.set(false);
      this.loadingOlder.set(false);
      this.olderFailed.set(false);
      this.newMessages.set(false);
      this.loadingNewMessages.set(false);
      this.pendingLatest = null;
      this.pendingLatestNeedsRefresh = false;
      this.notFound.set(false);
      this.failed.set(false);
      this.loading.set(true);
      // A replacement session must prove membership before any content returns.
      if (token && this.currentRef) { this.load(this.currentRef); }
    });
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.saveCurrentDraft();
      this.routeRevision++;
      this.cancelOwnConfirmation();
    });
    this.drafts.results.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((result) => this.finishSend(result));
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const ref = params.get('id') ?? '';
      if (ref && ref === this.currentRef) {
        return;
      }
      this.saveCurrentDraft();
      this.cancelOwnConfirmation();
      this.routeRevision++;
      this.refreshSequence++;
      this.olderSequence++;
      this.currentRef = ref;
      this.conversation.set(null);
      this.notFound.set(false);
      this.failed.set(false);
      this.loading.set(true);
      this.replyBody.set('');
      this.sending.set(false);
      this.leaving.set(false);
      this.hasOlder.set(false);
      this.loadingOlder.set(false);
      this.olderFailed.set(false);
      this.newMessages.set(false);
      this.loadingNewMessages.set(false);
      this.pendingLatest = null;
      this.pendingLatestNeedsRefresh = false;
      if (!ref) {
        this.notFound.set(true);
        this.loading.set(false);
        return;
      }
      this.load(ref);
    });
    this.stream.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event === 'notification') {
        this.refreshQuiet();
      }
    });
  }

  /** Repeats the failed load of the current conversation, never the previous one. */
  retry(): void {
    if (this.currentRef) {
      this.load(this.currentRef, true);
    }
  }

  private load(ref: string, fromRetry = false): void {
    const revision = this.routeRevision;
    const sequence = ++this.loadSequence;
    this.loading.set(true);
    this.failed.set(false);
    this.notFound.set(false);
    this.api.conversation(ref).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (conversation) => {
        if (!this.isCurrent(revision) || sequence !== this.loadSequence) { return; }
        this.conversation.set(conversation);
        if (this.includesViewer(conversation)) {
          this.replyBody.set(this.drafts.load(conversation.id));
          this.sending.set(this.drafts.isSending(conversation.id));
          if (this.drafts.takeFailure(conversation.id)) {
            this.toast.error(this.i18n.t('No se pudo enviar el mensaje. Comprueba tu sesión y vuelve a intentarlo.'));
          }
        } else {
          this.drafts.clear(conversation.id);
          this.replyBody.set('');
          this.sending.set(false);
        }
        this.hasOlder.set(conversation.messageCount > conversation.messages.length);
        this.loading.set(false);
        this.markRead(conversation.id);
        // After a retry, app-load-error hands focus to the heading; scrolling
        // to the bottom would immediately hide that focused heading.
        if (!fromRetry) { this.scrollToLatest(false, revision); }
      },
      error: (error: unknown) => {
        if (!this.isCurrent(revision) || sequence !== this.loadSequence) { return; }
        this.loading.set(false);
        const status = problemStatus(error);
        if (status === 404 || status === 410) {
          this.notFound.set(true);
        } else {
          this.failed.set(true);
        }
      },
    });
  }

  /** Older messages exist beyond those already brought into view. */
  get hiddenOlder(): number {
    const conversation = this.conversation();
    return conversation ? Math.max(0, conversation.messageCount - conversation.messages.length) : 0;
  }

  /** The reply is longer than the API accepts; the button stays disabled. */
  get overLimit(): boolean {
    return this.replyBody().length > MESSAGE_MAX_LENGTH;
  }

  /** Brings in a bounded older page, preserving messages received in the meantime. */
  loadOlder(): void {
    const current = this.conversation();
    const before = current?.messages[0]?.id;
    if (!current || !before || !this.hasOlder() || this.loadingOlder() || this.leaving()) { return; }
    const revision = this.routeRevision;
    const sequence = ++this.olderSequence;
    this.loadingOlder.set(true);
    this.olderFailed.set(false);
    this.api.olderConversationMessages(current.id, before).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (page) => {
        if (!this.isCurrent(revision, current.id) || sequence !== this.olderSequence) { return; }
        const latest = this.conversation()!;
        const trigger = this.host.nativeElement.querySelector<HTMLButtonElement>('.older-load');
        const restoreFocus = !!trigger && this.document.activeElement === trigger;
        this.conversation.set({ ...latest, messages: mergeMessages(latest.messages, page.messages) });
        this.hasOlder.set(page.hasMore && page.messages.length > 0);
        this.loadingOlder.set(false);
        if (restoreFocus && page.messages.length > 0) {
          this.focusMessageAfterRender(page.messages[0].id, revision, trigger);
        }
      },
      error: () => {
        if (!this.isCurrent(revision, current.id) || sequence !== this.olderSequence) { return; }
        this.loadingOlder.set(false);
        this.olderFailed.set(true);
      },
    });
  }

  /**
   * Refetches the newest window quietly. Merge by id rather than by array
   * length: a full 200-message window also changes when a new message arrives,
   * and a reply or an older page may have landed while this request was away.
   */
  private refreshQuiet(): void {
    const current = this.conversation();
    if (!current || this.hasLeft || this.leaving() || this.pendingLatestNeedsRefresh || this.loadingNewMessages()) { return; }
    const revision = this.routeRevision;
    const sequence = ++this.refreshSequence;
    this.api.conversation(current.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (fresh) => {
        if (!this.isCurrent(revision, current.id) || sequence !== this.refreshSequence || this.leaving()) { return; }
        const before = this.conversation()!;
        const previousLast = before.messages[before.messages.length - 1]?.id ?? 0;
        const freshLast = fresh.messages[fresh.messages.length - 1]?.id ?? 0;
        const arrived = freshLast > previousLast;
        const wasNearLatest = this.isNearLatest();
        const stillParticipant = this.includesViewer(fresh);
        if (stillParticipant && this.pendingLatest && fresh.messageCount < this.pendingLatest.messageCount) { return; }
        const participantsChanged = fresh.participants.map((p) => p.username).join('\0')
          !== before.participants.map((p) => p.username).join('\0');
        if (!arrived && fresh.messageCount === before.messageCount && !participantsChanged) { return; }
        const newInWindow = fresh.messages.filter((message) => message.id > previousLast).length;
        if (stillParticipant && arrived && fresh.messageCount - before.messageCount > newInWindow) {
          // More messages arrived than fit in the latest window. Keeping both
          // disconnected pieces would hide the gap from backward pagination.
          if (wasNearLatest) {
            this.adoptLatest(fresh);
            this.newMessages.set(false);
            this.markRead(fresh.id);
            this.scrollToLatest(true, revision);
          } else {
            // Let the reader finish their place before replacing it with the
            // contiguous newest window; its older pages remain reachable.
            this.pendingLatest = fresh;
            this.newMessages.set(true);
          }
          return;
        }
        this.pendingLatest = null;
        // If the member left in another tab, do not retain anything beyond
        // the server's frozen cutoff even if it was in a concurrent response.
        const retained = stillParticipant ? before.messages : before.messages.filter((message) => message.id <= freshLast);
        const messages = mergeMessages(retained, fresh.messages);
        const messageCount = stillParticipant
          ? Math.max(before.messageCount, fresh.messageCount, messages.length)
          : fresh.messageCount;
        this.conversation.set({ ...fresh, messages, messageCount });
        if (!stillParticipant) {
          this.olderSequence++;
          this.loadingOlder.set(false);
          this.olderFailed.set(false);
          this.drafts.clear(fresh.id);
          this.replyBody.set('');
          this.sending.set(false);
          this.hasOlder.set(messageCount > messages.length);
          this.newMessages.set(false);
          return;
        }
        if (arrived) {
          if (wasNearLatest) {
            this.newMessages.set(false);
            this.markRead(fresh.id);
            this.scrollToLatest(true, revision);
          } else {
            // Do not mark messages read while the reader is looking at older ones.
            this.newMessages.set(true);
          }
        }
      },
      error: () => undefined,
    });
  }

  /** True when the reader already left the conversation, so the composer hides. */
  get hasLeft(): boolean {
    const conversation = this.conversation();
    return !!conversation && !this.includesViewer(conversation);
  }

  private includesViewer(conversation: ConversationDetail): boolean {
    const me = this.auth.user()?.username;
    return !me || conversation.participants.some((participant) => participant.username === me);
  }

  /** Keep one memory-only draft per confirmed conversation and session. */
  changeReply(text: string): void {
    this.replyBody.set(text);
    this.saveCurrentDraft();
  }

  private saveCurrentDraft(): void {
    const current = this.conversation();
    if (current && !this.hasLeft && this.isViewSession()) { this.drafts.save(current.id, this.replyBody()); }
  }

  send(): void {
    const draft = this.replyBody();
    const body = draft.trim();
    const current = this.conversation();
    if (!current || this.hasLeft || this.leaving() || this.ownConfirmation || body.length === 0 || this.overLimit || this.sending()) {
      return;
    }
    const drafts = this.drafts;
    const ticket = drafts.begin(current.id, draft);
    if (!ticket) { return; }
    this.sending.set(true);
    // The request may finish after this view is destroyed. Its session-bound
    // ticket updates the original draft, never the next conversation's editor.
    this.api.replyConversation(current.id, body).subscribe({
      next: (message) => drafts.finish(ticket, { message }),
      error: (error: unknown) => drafts.finish(ticket, { error }),
    });
  }

  private finishSend(result: PrivateSendResult): void {
    const current = this.conversation();
    if (!current || !this.isViewSession() || current.id !== result.conversationId || this.hasLeft || this.leaving()) { return; }
    this.sending.set(false);
    if ('error' in result) {
      this.drafts.takeFailure(current.id);
      this.toast.error(problemMessage(result.error, this.i18n.t('No se pudo enviar el mensaje. Comprueba tu sesión y vuelve a intentarlo.')));
      return;
    }
    const trigger = this.host.nativeElement.querySelector<HTMLButtonElement>('.send-message');
    const nearLatest = this.isNearLatest();
    const clearDraft = result.cleared && this.replyBody() === result.submittedText;
    const restoreFocus = clearDraft && !!trigger && this.document.activeElement === trigger;
    if (clearDraft) {
      this.replyBody.set('');
    } else if (result.cleared) {
      // Defensive sync if a caller changed the signal without the editor event.
      this.saveCurrentDraft();
    }
    this.toast.success(this.i18n.t('Mensaje enviado.'));

    if (this.pendingLatest) {
      // A disconnected window may be older than this reply. Appending it could
      // hide intervening messages, and adopting the window would move the reader.
      // Fetch a fresh contiguous window only when they choose to see it.
      this.refreshSequence++;
      const reloadWasRunning = this.loadingNewMessages();
      this.loadingNewMessages.set(false);
      this.pendingLatestNeedsRefresh = true;
      this.newMessages.set(true);
      if (restoreFocus && trigger) { this.focusNewMessagesAfterRender(this.routeRevision, trigger); }
      if (reloadWasRunning) { this.reloadNewMessages(current.id); }
      return;
    }

    const latest = this.conversation()!;
    const message = result.message;
    const alreadyIncluded = latest.messages.some((candidate) => candidate.id === message.id);
    const messages = mergeMessages(latest.messages, [message]);
    this.conversation.set({
      ...latest, messages,
      messageCount: Math.max(messages.length, latest.messageCount + (alreadyIncluded ? 0 : 1)),
    });
    // A reply must not dismiss unseen messages while the reader is elsewhere.
    if (restoreFocus || (clearDraft && nearLatest)) { this.newMessages.set(false); }
    if (restoreFocus && trigger) {
      this.focusMessageAfterRender(message.id, this.routeRevision, trigger);
    } else if (clearDraft && nearLatest) {
      this.scrollToLatest(true, this.routeRevision);
    }
  }

  async leave(): Promise<void> {
    const current = this.conversation();
    if (!current || !this.isViewSession() || this.hasLeft || this.leaving() || this.sending() || this.ownConfirmation) { return; }
    const revision = this.routeRevision;
    const answer = this.confirm.confirm({
      title: this.i18n.t('Abandonar conversación'),
      message: this.i18n.t('Dejarás de recibir mensajes de «{title}»; podrás seguir leyendo lo dicho hasta ahora, no lo que se diga después.', { title: current.title }),
      confirmLabel: this.i18n.t('Abandonar'),
      danger: true,
    });
    const pending = this.confirm.current();
    this.ownConfirmation = pending;
    let confirmed: boolean;
    try { confirmed = await answer; }
    finally { if (this.ownConfirmation === pending) { this.ownConfirmation = null; } }
    if (!confirmed || !this.isCurrent(revision, current.id) || this.hasLeft) { return; }
    this.leaving.set(true);
    // Ignore responses started before the departure; they may contain a
    // newer snapshot than the history the server will allow after leaving.
    this.refreshSequence++;
    this.olderSequence++;
    this.loadingNewMessages.set(false);
    this.loadingOlder.set(false);
    this.olderFailed.set(false);
    this.api.leaveConversation(current.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (!this.isCurrent(revision, current.id)) { return; }
        const latest = this.conversation()!;
        const me = this.auth.user()?.username;
        this.conversation.set({ ...latest, participants: latest.participants.filter((p) => p.username !== me) });
        this.drafts.clear(current.id);
        this.replyBody.set('');
        this.leaving.set(false);
        this.pendingLatest = null;
        this.pendingLatestNeedsRefresh = false;
        this.newMessages.set(false);
        this.toast.info(this.i18n.t('Has abandonado la conversación: ya no recibirás sus mensajes.'));
        // Refresh the authoritative frozen view, keeping older pages already read.
        this.api.conversation(current.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: (fresh) => {
            if (!this.isCurrent(revision, current.id)) { return; }
            const visible = this.conversation()!;
            const last = fresh.messages[fresh.messages.length - 1]?.id ?? 0;
            const messages = mergeMessages(visible.messages.filter((message) => message.id <= last), fresh.messages);
            this.conversation.set({ ...fresh, messages });
            this.hasOlder.set(fresh.messageCount > messages.length);
          },
          error: () => undefined,
        });
      },
      error: () => {
        if (!this.isCurrent(revision, current.id)) { return; }
        this.leaving.set(false);
        this.toast.error(this.i18n.t('No se pudo abandonar la conversación.'));
      },
    });
  }

  back(): void {
    void this.router.navigate(['/mensajes']);
  }

  showNewMessages(): void {
    const current = this.conversation();
    if (!current || this.leaving() || this.loadingNewMessages()) { return; }
    if (this.pendingLatestNeedsRefresh) {
      this.reloadNewMessages(current.id);
      return;
    }
    if (this.pendingLatest) { this.adoptLatest(this.pendingLatest); }
    const latest = this.conversation()?.messages.at(-1);
    this.newMessages.set(false);
    if (latest) {
      this.markRead(current.id);
      this.focusMessageAfterRender(latest.id, this.routeRevision, this.document.activeElement as HTMLElement | null);
    }
  }

  /** Refresh a window made stale by a confirmed reply without losing the reader's place on failure. */
  private reloadNewMessages(id: number): void {
    const revision = this.routeRevision;
    const sequence = ++this.refreshSequence;
    const trigger = this.document.activeElement as HTMLElement | null;
    this.loadingNewMessages.set(true);
    this.api.conversation(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (fresh) => {
        if (!this.isCurrent(revision, id) || sequence !== this.refreshSequence) { return; }
        this.loadingNewMessages.set(false);
        this.adoptLatest(fresh);
        this.newMessages.set(false);
        if (this.includesViewer(fresh)) {
          this.markRead(id);
        } else {
          this.drafts.clear(id);
          this.replyBody.set('');
          this.sending.set(false);
        }
        const latest = fresh.messages.at(-1);
        if (latest) { this.focusMessageAfterRender(latest.id, revision, trigger); }
        // A live event may have arrived while this snapshot was in flight.
        this.refreshQuiet();
      },
      error: () => {
        if (!this.isCurrent(revision, id) || sequence !== this.refreshSequence) { return; }
        this.loadingNewMessages.set(false);
        this.toast.error(this.i18n.t('No pudimos cargar los mensajes nuevos. Inténtalo de nuevo.'));
      },
    });
  }

  /** Switch to a contiguous newest window; older pages can then fill its entire history. */
  private adoptLatest(fresh: ConversationDetail): void {
    this.pendingLatest = null;
    this.pendingLatestNeedsRefresh = false;
    this.olderSequence++;
    this.loadingOlder.set(false);
    this.olderFailed.set(false);
    this.conversation.set(fresh);
    this.hasOlder.set(fresh.messageCount > fresh.messages.length);
  }

  private cancelOwnConfirmation(): void {
    if (this.ownConfirmation && this.confirm.current() === this.ownConfirmation) { this.confirm.settle(false); }
    this.ownConfirmation = null;
  }

  private isViewSession(): boolean {
    return this.auth.sessionEpoch() === this.viewEpoch && this.auth.token() === this.viewToken && this.viewToken !== null;
  }

  private isCurrent(revision: number, id?: number): boolean {
    return revision === this.routeRevision && !this.destroyRef.destroyed && this.isViewSession()
      && (id === undefined || this.conversation()?.id === id);
  }

  /** Tells the API what was read, then refreshes the global inbox badge. */
  private markRead(id: number): void {
    this.api.markConversationRead(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.notifications.refreshConversations(),
      error: () => undefined,
    });
  }

  private isNearLatest(): boolean {
    const last = this.host.nativeElement.querySelector<HTMLElement>('.thread .bubble-row:last-child');
    return !last || last.getBoundingClientRect().bottom <= window.innerHeight + 80;
  }

  private scrollToLatest(smooth: boolean, revision: number): void {
    setTimeout(() => {
      if (!this.isCurrent(revision)) { return; }
      this.host.nativeElement.querySelector('.thread .bubble-row:last-child')
        ?.scrollIntoView?.({ behavior: this.scrollBehavior(smooth), block: 'end' });
    }, 60);
  }

  private scrollBehavior(smooth: boolean): ScrollBehavior {
    const reduce = this.document.documentElement.classList.contains('calm-mode')
      || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return smooth && !reduce ? 'smooth' : 'auto';
  }

  /** A sent reply can replace its disabled button with the existing new-messages action. */
  private focusNewMessagesAfterRender(revision: number, trigger: HTMLElement): void {
    setTimeout(() => {
      if (!this.isCurrent(revision)) { return; }
      const active = this.document.activeElement;
      if (active !== trigger && active !== this.document.body) { return; }
      this.host.nativeElement.querySelector<HTMLButtonElement>('.new-message-banner button')?.focus();
    }, 60);
  }

  /** Move focus only if the person has not moved it elsewhere while content rendered. */
  private focusMessageAfterRender(id: number, revision: number, trigger: HTMLElement | null): void {
    setTimeout(() => {
      if (!this.isCurrent(revision)) { return; }
      const active = this.document.activeElement;
      if (active !== trigger && active !== this.document.body) { return; }
      const target = revealAndFocus('conversation-message-' + id, { doc: this.document, scroll: false });
      target?.scrollIntoView?.({ behavior: this.scrollBehavior(true), block: 'center' });
    }, 60);
  }
}

/** Keep the chronological conversation intact when overlapping requests finish in either order. */
function mergeMessages(existing: readonly ConversationMessage[], incoming: readonly ConversationMessage[]): ConversationMessage[] {
  const messages = new Map<number, ConversationMessage>();
  for (const message of [...existing, ...incoming]) { messages.set(message.id, message); }
  return [...messages.values()].sort((a, b) => a.id - b.id);
}
