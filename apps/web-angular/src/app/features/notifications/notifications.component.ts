import { AppIconComponent } from '../../shared/icon/icon.component';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { NotificationStore } from '../../core/notification-store';
import { AppNotification, Page } from '../../core/models/api.models';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';

/** Icon and label per notification type. */
const TYPE_META: Record<string, { icon: string; label: string }> = {
  REPLY: { icon: 'reply', label: 'Respuesta' },
  LIKE: { icon: 'heart', label: 'Me gusta' },
  MESSAGE: { icon: 'mail', label: 'Mensaje privado' },
  PROFILE_POST: { icon: 'message', label: 'Tu perfil' },
  THREAD_MODERATED: { icon: 'shield', label: 'Moderación' },
  SANCTION: { icon: 'lock', label: 'Sanción' },
  SANCTION_LIFTED: { icon: 'unlock', label: 'Sanción levantada' },
  ROLE_CHANGE: { icon: 'medal', label: 'Rol' },
  REPORT_CLOSED: { icon: 'flag', label: 'Denuncia' },
  MENTION: { icon: 'at', label: 'Mención' },
  FOLLOW: { icon: 'users', label: 'Seguidor' },
  WARNING: { icon: 'warn', label: 'Aviso' },
  APPEAL_FILED: { icon: 'restore', label: 'Apelación' },
  APPEAL_RESOLVED: { icon: 'check', label: 'Apelación resuelta' },
};

/**
 * Full notifications page: chronological list with read markers, bulk
 * actions and per-item deletion. Every write is optimistic through the
 * NotificationStore (the badge updates instantly and rolls back on error).
 */
@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [AppIconComponent, BreadcrumbsComponent, PaginationComponent, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notifications.component.html',
  styleUrl: './notifications.component.scss',
})
export class NotificationsComponent {
  private readonly api = inject(ForumApi);
  private readonly router = inject(Router);
  private readonly toast = inject(FeedbackService);
  private readonly store = inject(NotificationStore);

  readonly page = signal<Page<AppNotification> | null>(null);
  readonly currentPage = signal(0);
  readonly loading = signal(true);

  /** Contador del store compartido: la acción masiva solo tiene sentido con algo sin leer. */
  get unreadCount(): number {
    return this.store.unread();
  }



  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.notifications(this.currentPage(), 15).subscribe({
      next: (page) => {
        this.page.set(page);
        this.loading.set(false);
        this.store.refresh();
      },
      error: () => {
        this.toast.error('No se pudieron cargar las notificaciones.');
        this.loading.set(false);
      },
    });
  }

  /** Color family of the disc, shared with the bell dropdown. */
  tone(type: string): string {
    if (type === 'LIKE') { return 'tone-like'; }
    if (type === 'REPLY' || type === 'MENTION' || type === 'PROFILE_POST') { return 'tone-reply'; }
    if (type === 'MESSAGE') { return 'tone-message'; }
    if (type === 'THREAD_MODERATED' || type === 'SANCTION' || type === 'WARNING') { return 'tone-mod'; }
    if (type === 'SANCTION_LIFTED' || type === 'APPEAL_RESOLVED' || type === 'REPORT_CLOSED') { return 'tone-ok'; }
    if (type === 'ROLE_CHANGE' || type === 'FOLLOW') { return 'tone-social'; }
    return 'tone-neutral';
  }

  meta(type: string): { icon: string; label: string } {
    return TYPE_META[type] ?? { icon: 'bell', label: 'Aviso' };
  }

  open(notification: AppNotification): void {
    if (!notification.read) {
      // Optimistic: the badge drops now; the list refreshes after navigation.
      this.store.markRead(notification.id);
    }
    if (notification.threadId !== null) {
      if (notification.type === 'MESSAGE') {
        void this.router.navigate(['/mensajes', notification.threadKey ?? notification.threadId]);
      } else {
        void this.router.navigate(['/t', notification.threadKey ?? notification.threadId]);
      }
    }
  }

  remove(notification: AppNotification, event: Event): void {
    event.stopPropagation();
    this.store.remove(notification.id);
    const current = this.page();
    if (current) {
      this.page.set({
        ...current,
        items: current.items.filter((item) => item.id !== notification.id),
        totalElements: Math.max(0, current.totalElements - 1),
      });
    }
  }

  markAll(): void {
    this.store.markAllRead();
    const current = this.page();
    if (current) {
      this.page.set({
        ...current,
        items: current.items.map((item) => ({ ...item, read: true })),
      });
    }
  }

  goToPage(page: number): void {
    // Cambiar de página devuelve al principio del listado, como una recarga de foro.
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.currentPage.set(page);
    this.load();
  }
}
