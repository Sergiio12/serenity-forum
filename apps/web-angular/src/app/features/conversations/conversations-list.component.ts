import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ConversationSummary, MemberCard } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';

/**
 * Inbox of private conversations, newest activity first.
 */
@Component({
  selector: 'app-conversations-list',
  standalone: true,
  imports: [AppIconComponent, RouterLink, AvatarComponent, RankBadgeComponent, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './conversations-list.component.html',
  styleUrl: './conversations-list.component.scss',
})
export class ConversationsListComponent implements OnInit {
  private readonly api = inject(ForumApi);
  readonly auth = inject(AuthStore);

  readonly conversations = signal<ConversationSummary[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.failed.set(false);
    this.loading.set(true);
    this.api.conversations().subscribe({
      next: (page) => {
        this.conversations.set(page.items);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  /** The participants shown in the row: every member except the reader. */
  othersOf(conversation: ConversationSummary): MemberCard[] {
    const me = this.auth.user()?.username;
    return conversation.participants.filter((participant) => participant.username !== me);
  }

  /** Preview text of the conversation, with a fallback for empty ones. */
  previewOf(conversation: ConversationSummary): string {
    return conversation.lastMessage
      ? `${conversation.lastMessage.authorUsername}: ${conversation.lastMessage.excerpt}`
      : 'Sin mensajes todavía.';
  }
}
