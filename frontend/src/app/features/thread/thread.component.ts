import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ToastService } from '../../core/toast.service';
import { Post, ThreadDetail } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { ThreadIconsComponent } from '../../shared/thread-icons/thread-icons.component';

/**
 * Thread page: chronological messages with author cards, likes, replies,
 * watching and staff moderation — the heart of the XenForo experience.
 */
@Component({
  selector: 'app-thread',
  standalone: true,
  imports: [RouterLink, FormsModule, AvatarComponent, PaginationComponent, RankBadgeComponent, RelativeTimePipe,
    ThreadIconsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './thread.component.html',
  styleUrl: './thread.component.scss',
})
export class ThreadComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly auth = inject(AuthStore);

  readonly thread = signal<ThreadDetail | null>(null);
  readonly currentPage = signal(0);
  readonly loading = signal(true);
  readonly replyBox = signal('');
  readonly editingPostId = signal<number | null>(null);
  readonly editBox = signal('');
  readonly sending = signal(false);

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const id = Number(params.get('id'));
      if (Number.isFinite(id) && id > 0) {
        this.load(id, 0);
      }
    });
  }

  like(post: Post): void {
    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login']);
      return;
    }
    this.api.like(post.id).subscribe({
      next: (result) => {
        post.likedByMe = result.liked;
        post.likeCount = result.likeCount;
      },
      error: () => this.toast.error('No se pudo registrar el me gusta.'),
    });
  }

  sendReply(): void {
    const content = this.replyBox().trim();
    const current = this.thread();
    if (!content || !current) {
      return;
    }
    this.sending.set(true);
    this.api.reply(current.id, content).subscribe({
      next: () => {
        this.replyBox.set('');
        this.sending.set(false);
        this.toast.info('Mensaje publicado.');
        this.load(current.id, this.lastPage());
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
    this.api.toggleWatch(current.id).subscribe({
      next: (result) => {
        current.watching = result.watching;
        this.toast.info(result.watching ? 'Hilo vigilado. Te avisaremos en "Vigilados".' : 'Vigilancia retirada.');
      },
      error: () => this.toast.error('No se pudo cambiar la vigilancia.'),
    });
  }

  moderate(sticky: boolean, locked: boolean): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    this.api.moderate(current.id, sticky, locked).subscribe({
      next: () => this.load(current.id, this.currentPage()),
      error: () => this.toast.error('Acción de moderación rechazada.'),
    });
  }

  startEdit(post: Post): void {
    this.editingPostId.set(post.id);
    this.editBox.set(post.content);
  }

  saveEdit(): void {
    const id = this.editingPostId();
    const content = this.editBox().trim();
    if (id === null || !content) {
      return;
    }
    this.api.editPost(id, content).subscribe({
      next: (updated) => {
        this.editingPostId.set(null);
        this.toast.info('Mensaje editado.');
        this.replacePost(updated);
      },
      error: () => this.toast.error('No se pudo editar el mensaje.'),
    });
  }

  cancelEdit(): void {
    this.editingPostId.set(null);
  }

  removePost(post: Post): void {
    const current = this.thread();
    if (!current || !confirm('¿Eliminar este mensaje? Si es el único, se borrará el hilo completo.')) {
      return;
    }
    this.api.deletePost(post.id).subscribe({
      next: () => {
        this.toast.info('Mensaje eliminado.');
        void this.router.navigate(['/c', current.categorySlug]);
      },
      error: () => this.toast.error('No se pudo eliminar el mensaje.'),
    });
  }

  canManage(post: Post): boolean {
    const user = this.auth.user();
    return this.auth.isStaff() || user?.username === post.author.username;
  }

  goToPage(page: number): void {
    const current = this.thread();
    if (current) {
      this.load(current.id, page);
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

  private load(id: number, page: number): void {
    this.loading.set(true);
    this.currentPage.set(page);
    this.api.thread(id, page).subscribe({
      next: (thread) => {
        this.thread.set(thread);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Hilo no encontrado.');
      },
    });
  }

  private messageOf(error: unknown, fallback: string): string {
    const detail = (error as { error?: { detail?: string } }).error?.detail;
    return detail ?? fallback;
  }
}
