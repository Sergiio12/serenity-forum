import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { FormsModule } from '@angular/forms';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ConversationDetail } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';

/**
 * Private conversation view: the full exchange between the participants with a
 * reply composer, in the style of the XenForo conversation page.
 */
@Component({
  selector: 'app-conversation-detail',
  standalone: true,
  imports: [FormsModule, AvatarComponent, RankBadgeComponent, RelativeTimePipe, MemberHoverDirective, PostEditorComponent, AppIconComponent, BreadcrumbsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './conversation-detail.component.html',
  styleUrl: './conversation-detail.component.scss',
})
export class ConversationDetailComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(FeedbackService);

  readonly auth = inject(AuthStore);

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
          this.api.markConversationRead(conversation.id).subscribe();
          this.scrollToLatest(false);
        },
        error: () => {
          this.notFound.set(true);
          this.loading.set(false);
        },
      });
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
    if (!conversation || body.length === 0) {
      return;
    }
    this.sending.set(true);
    const before = this.conversation();
    this.api.replyConversation(conversation.id, body).subscribe({
      next: (message) => {
        // Instant: append the confirmed message; no refetch, no reload.
        if (before) {
          this.conversation.set({ ...before, messages: [...before.messages, message] });
        }
        this.replyBody.set('');
        this.sending.set(false);
        this.scrollToLatest(true);
      },
      error: (error) => {
        this.sending.set(false);
        const detail = (error as { error?: { detail?: string } })?.error?.detail;
        this.toast.error(detail ?? 'No se pudo enviar el mensaje. Comprueba tu sesión y vuelve a intentarlo.');
      },
    });
  }

  async leave(): Promise<void> {
    const conversation = this.conversation();
    if (!conversation) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: 'Abandonar conversación',
      message: 'Dejarás de recibir mensajes de «' + conversation.title + '», aunque podrás seguir leyendo la historia.',
      confirmLabel: 'Abandonar',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.api.leaveConversation(conversation.id).subscribe({
      next: () => {
        this.api.conversation(conversation.id).subscribe((fresh) => this.conversation.set(fresh));
      },
      error: () => this.toast.error('No se pudo abandonar la conversación.'),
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
  private scrollToLatest(smooth: boolean): void {
    setTimeout(() => {
      document.querySelector('.thread .bubble-row:last-child')
        ?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'end' });
    }, 60);
  }
}
