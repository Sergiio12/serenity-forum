import { AppIconComponent } from '../../shared/icon/icon.component';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { NotificationStore } from '../../core/notification-store';
import { AppNotification, Page } from '../../core/models/api.models';
import { notificationKind, splitActor } from '../../core/notification-kinds';
import { notificationLink } from '../../core/notification-link';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';

const PAGE_SIZE = 15;

const DAY_MS = 86_400_000;

/** «Hoy», «Ayer», then the weekday inside the week, then the date. */
function dayLabel(iso: string, i18n: I18nService): string {
  const date = new Date(iso);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(new Date()) - startOf(date)) / DAY_MS);
  if (days <= 0) {
    return i18n.t('Hoy');
  }
  if (days === 1) {
    return i18n.t('Ayer');
  }
  const options: Intl.DateTimeFormatOptions = days < 7
    ? { weekday: 'long' }
    : { day: 'numeric', month: 'long', ...(date.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) };
  const label = new Intl.DateTimeFormat(i18n.locale(), options).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Full notifications page: chronological list grouped by day with read
 * markers, an unread-only filter, bulk actions and per-item deletion. Every
 * write is optimistic through the NotificationStore (the badge updates
 * instantly and rolls back on error).
 */
@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [TPipe, AppIconComponent, BreadcrumbsComponent, PaginationComponent, RelativeTimePipe, IllustrationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notifications.component.html',
  styleUrl: './notifications.component.scss',
})
export class NotificationsComponent {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly toast = inject(FeedbackService);
  private readonly store = inject(NotificationStore);

  readonly page = signal<Page<AppNotification> | null>(null);
  readonly currentPage = signal(0);
  readonly loading = signal(true);
  readonly failed = signal(false);
  /** «Solo no leídas»: the list narrows to what is left to read. */
  readonly unreadOnly = signal(false);

  /** Rows of the current page grouped by day, newest day first. */
  readonly groups = computed<ReadonlyArray<{ label: string; items: AppNotification[] }>>(() => {
    const items = this.page()?.items ?? [];
    const groups: { label: string; items: AppNotification[] }[] = [];
    for (const item of items) {
      const label = dayLabel(item.createdAt, this.i18n);
      const last = groups[groups.length - 1];
      if (last && last.label === label) {
        last.items.push(item);
      } else {
        groups.push({ label, items: [item] });
      }
    }
    return groups;
  });

  /** Contador del store compartido: la acción masiva solo tiene sentido con algo sin leer. */
  get unreadCount(): number {
    return this.store.unread();
  }



  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.notifications(this.currentPage(), PAGE_SIZE, this.unreadOnly()).subscribe({
      next: (page) => {
        this.page.set(page);
        this.loading.set(false);
        this.store.refresh();
      },
      error: () => {
        this.toast.error(this.i18n.t('No se pudieron cargar las notificaciones.'));
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  /** Switches between everything and the unread ones, back on the first page. */
  setUnreadOnly(unreadOnly: boolean): void {
    if (unreadOnly === this.unreadOnly()) {
      return;
    }
    this.unreadOnly.set(unreadOnly);
    this.currentPage.set(0);
    this.load();
  }

  /** Icon, label and colour family of a type, shared with the bell dropdown. */
  readonly kind = notificationKind;
  readonly parts = splitActor;

  open(notification: AppNotification): void {
    if (!notification.read) {
      // Optimistic: the badge drops now; the list refreshes after navigation.
      this.store.markRead(notification.id);
    }
    const link = notificationLink(notification);
    if (link) {
      void this.router.navigate(link.commands, link.extras);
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
    if (!current) {
      return;
    }
    // Under «solo no leídas» nothing is left to show; otherwise the rows just lose their mark.
    this.page.set(this.unreadOnly()
      ? { ...current, items: [], totalElements: 0, totalPages: 0 }
      : { ...current, items: current.items.map((item) => ({ ...item, read: true })) });
  }

  goToPage(page: number): void {
    // Cambiar de página devuelve al principio del listado, como una recarga de foro.
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.currentPage.set(page);
    this.load();
  }
}
