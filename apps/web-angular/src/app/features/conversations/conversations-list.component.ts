import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ConversationSummary, MemberCard, Page } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';

const PAGE_SIZE = 20;

/**
 * Inbox of private conversations, newest activity first.
 */
@Component({
  selector: 'app-conversations-list',
  standalone: true,
  imports: [TPipe, AppIconComponent, RouterLink, AvatarComponent, RelativeTimePipe, PaginationComponent,
    BreadcrumbsComponent, IllustrationComponent, LoadErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './conversations-list.component.html',
  styleUrl: './conversations-list.component.scss',
})
export class ConversationsListComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);
  private request: Subscription | null = null;
  private revision = 0;
  readonly auth = inject(AuthStore);

  readonly conversations = signal<ConversationSummary[]>([]);
  readonly page = signal<Page<ConversationSummary> | null>(null);
  readonly currentPage = signal(0);
  readonly loading = signal(true);
  readonly failed = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.request?.unsubscribe();
    const revision = ++this.revision;
    const requestedPage = this.currentPage();
    this.failed.set(false);
    this.loading.set(true);
    const request = this.api.conversations(requestedPage, PAGE_SIZE).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (page) => {
        if (revision !== this.revision) { return; }
        // If conversations disappeared in another tab, the requested page may
        // no longer exist. Go to the last real page rather than claim an empty inbox.
        const lastPage = Math.max(0, page.totalPages - 1);
        if (requestedPage > lastPage) {
          this.currentPage.set(lastPage);
          this.load();
          return;
        }
        this.page.set(page);
        this.conversations.set(page.items);
        this.loading.set(false);
      },
      error: () => {
        if (revision !== this.revision) { return; }
        this.loading.set(false);
        this.failed.set(true);
      },
    });
    // A synchronous source can start the fallback before subscribe returns.
    if (revision === this.revision) { this.request = request; } else { request.unsubscribe(); }
  }

  goToPage(page: number): void {
    this.currentPage.set(page);
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.load();
  }

  /** Unread conversations on the page shown, for the subtitle. */
  unreadRows(): number {
    return this.conversations().filter((conversation) => conversation.unread > 0).length;
  }

  /** The participants shown in the row: every member except the reader. */
  othersOf(conversation: ConversationSummary): MemberCard[] {
    const me = this.auth.user()?.username;
    return conversation.participants.filter((participant) => participant.username !== me);
  }

  /**
   * Preview text of the conversation, with a fallback for empty ones. Inbox
   * convention: own messages read «Tú: …»; in a one-to-one exchange the other
   * person is already named on the row, so their excerpt carries no prefix;
   * only group conversations name the author.
   */
  previewOf(conversation: ConversationSummary): string {
    const last = conversation.lastMessage;
    if (!last) {
      return this.i18n.t('Sin mensajes todavía.');
    }
    if (last.authorUsername === this.auth.user()?.username) {
      return this.i18n.t('Tú: {excerpt}', { excerpt: last.excerpt });
    }
    return this.othersOf(conversation).length > 1 ? `${last.authorUsername}: ${last.excerpt}` : last.excerpt;
  }
}
