import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { FormsModule } from '@angular/forms';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ConversationDetail } from '../../core/models/api.models';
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
import { problemMessage } from '../../core/problem-detail';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';
import { BusyDirective } from '../../shared/busy/busy.directive';

/** Same ceiling as `ConversationMessageRequest` on the API. */
export const MESSAGE_MAX_LENGTH = 5000;

/**
 * Private conversation view: the exchange between the participants with a
 * reply composer, in the style of the XenForo conversation page. While it is
 * open, a live push of a new message refetches the conversation quietly, so
 * the other side's reply appears without a reload.
 */
@Component({
  selector: 'app-conversation-detail',
  standalone: true,
  imports: [BusyDirective, TPipe, FormsModule, AvatarComponent, RankBadgeComponent, RelativeTimePipe, MemberHoverDirective, PostEditorComponent, AppIconComponent, BreadcrumbsComponent, IllustrationComponent],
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

  readonly auth = inject(AuthStore);
  readonly render = renderRichText;
  readonly maxLength = MESSAGE_MAX_LENGTH;

  readonly conversation = signal<ConversationDetail | null>(null);
  readonly notFound = signal(false);
  readonly loading = signal(true);
  readonly replyBody = signal('');
  readonly sending = signal(false);

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      // The inbox links by public key (`/mensajes/<uuid>`); older links carry
      // the numeric id. The API resolves both, so the reference is passed as is.
      const ref = params.get('id');
      if (!ref) {
        this.notFound.set(true);
        this.loading.set(false);
        return;
      }
      this.api.conversation(ref).subscribe({
        next: (conversation) => {
          this.conversation.set(conversation);
          this.loading.set(false);
          this.markRead(conversation.id);
          this.scrollToLatest(false);
        },
        error: () => {
          this.notFound.set(true);
          this.loading.set(false);
        },
      });
    });
    // A push while reading: the other side may have written here.
    this.stream.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event === 'notification') {
        this.refreshQuiet();
      }
    });
  }

  /** Older messages exist beyond the window the API sends. */
  get hiddenOlder(): number {
    const conversation = this.conversation();
    return conversation ? Math.max(0, conversation.messageCount - conversation.messages.length) : 0;
  }

  /** The reply is longer than the API accepts; the button stays disabled. */
  get overLimit(): boolean {
    return this.replyBody().length > MESSAGE_MAX_LENGTH;
  }

  /**
   * Refetches the open conversation without touching the skeleton; new
   * messages are appended, and a page that already has them stays still.
   */
  private refreshQuiet(): void {
    const current = this.conversation();
    if (!current || this.hasLeft) {
      return;
    }
    this.api.conversation(current.id).subscribe({
      next: (fresh) => {
        const before = this.conversation();
        if (!before || before.id !== fresh.id || fresh.messages.length === before.messages.length) {
          return;
        }
        this.conversation.set(fresh);
        this.markRead(fresh.id);
        this.scrollToLatest(true);
      },
      error: () => undefined,
    });
  }

  /** True when the reader already left the conversation, so the composer hides. */
  get hasLeft(): boolean {
    const me = this.auth.user()?.username;
    const conversation = this.conversation();
    if (!me || !conversation) {
      return false;
    }
    return !conversation.participants.some((participant) => participant.username === me);
  }

  send(): void {
    const body = this.replyBody().trim();
    const conversation = this.conversation();
    if (!conversation || body.length === 0 || this.overLimit || this.sending()) {
      return; // Ctrl+Enter while a send is in flight must not send twice
    }
    this.sending.set(true);
    const before = this.conversation();
    this.api.replyConversation(conversation.id, body).subscribe({
      next: (message) => {
        // Instant: append the confirmed message; no refetch, no reload.
        if (before) {
          this.conversation.set({
            ...before, messages: [...before.messages, message], messageCount: before.messageCount + 1,
          });
        }
        this.replyBody.set('');
        this.sending.set(false);
        this.scrollToLatest(true);
      },
      error: (error) => {
        this.sending.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo enviar el mensaje. Comprueba tu sesión y vuelve a intentarlo.')));
      },
    });
  }

  async leave(): Promise<void> {
    const conversation = this.conversation();
    if (!conversation) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Abandonar conversación'),
      message: this.i18n.t('Dejarás de recibir mensajes de «{title}»; podrás seguir leyendo lo dicho hasta ahora, no lo que se diga después.', { title: conversation.title }),
      confirmLabel: this.i18n.t('Abandonar'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.api.leaveConversation(conversation.id).subscribe({
      next: () => {
        this.toast.info(this.i18n.t('Has abandonado la conversación: ya no recibirás sus mensajes.'));
        this.api.conversation(conversation.id).subscribe((fresh) => this.conversation.set(fresh));
      },
      error: () => this.toast.error(this.i18n.t('No se pudo abandonar la conversación.')),
    });
  }

  back(): void {
    void this.router.navigate(['/mensajes']);
  }

  /**
   * Carries the reader to the newest message, as a messaging view should:
   * instantly when the conversation opens and smoothly when their own reply
   * lands, so it never appears below the fold.
   */
  /**
   * Tells the API the conversation was read and then refreshes the header
   * badge, so «Mensajes 2» does not linger while the member is looking at
   * the very messages it counts.
   */
  private markRead(id: number): void {
    this.api.markConversationRead(id).subscribe({
      next: () => this.notifications.refreshConversations(),
      error: () => undefined,
    });
  }

  private scrollToLatest(smooth: boolean): void {
    setTimeout(() => {
      document.querySelector('.thread .bubble-row:last-child')
        ?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'end' });
    }, 60);
  }
}
