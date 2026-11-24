import { AppIconComponent } from '../../shared/icon/icon.component';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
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
import { RowFocus } from '../../shared/focus-on-show/row-focus';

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
  private readonly auth = inject(AuthStore);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly toast = inject(FeedbackService);
  private readonly store = inject(NotificationStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly rowFocus = new RowFocus('.segmented button.active');
  private loadSequence = 0;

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
    const request = ++this.loadSequence;
    this.loading.set(true);
    this.failed.set(false);
    this.api.notifications(this.currentPage(), PAGE_SIZE, this.unreadOnly()).subscribe({
      next: (page) => {
        if (this.destroyRef.destroyed || request !== this.loadSequence) { return; }
        this.page.set(page);
        this.loading.set(false);
        this.store.refresh();
      },
      error: () => {
        if (this.destroyRef.destroyed || request !== this.loadSequence) { return; }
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
  readonly destination = (notification: AppNotification) => notificationLink(notification, this.auth.user()?.username);

  open(notification: AppNotification): void {
    const link = this.destination(notification);
    if (!notification.read) {
      const current = this.page();
      const pageIndex = this.currentPage();
      const unreadOnly = this.unreadOnly();
      const request = this.loadSequence;
      const wasLoading = this.loading();
      if (current) {
        if (unreadOnly) {
          this.page.set(this.without(current, notification.id));
        } else {
          this.page.set({ ...current, items: current.items.map((item) =>
            item.id === notification.id ? { ...item, read: true } : item) });
        }
      }
      this.store.markRead(notification.id, {
        known: notification,
        onError: () => this.reloadAfterFailure(),
        onSuccess: () => this.afterWriteSuccess(request, wasLoading, pageIndex, unreadOnly),
      });
    }
    void this.router.navigate(link.commands, link.extras);
  }

  remove(notification: AppNotification, event: Event): void {
    event.stopPropagation();
    const current = this.page();
    const pageIndex = this.currentPage();
    const unreadOnly = this.unreadOnly();
    const request = this.loadSequence;
    const wasLoading = this.loading();
    if (current) {
      this.rememberRow(current, notification.id);
      this.page.set(this.without(current, notification.id));
    }
    this.store.remove(notification.id, {
      known: notification,
      onError: () => this.reloadAfterFailure(),
      onSuccess: () => this.afterWriteSuccess(request, wasLoading, pageIndex, unreadOnly),
    });
    this.rowFocus.settle();
  }

  markAll(): void {
    const request = this.loadSequence;
    const wasLoading = this.loading();
    const current = this.page();
    if (current) {
      // Under «solo no leídas» nothing is left to show; otherwise rows lose their mark.
      this.page.set(this.unreadOnly()
        ? { ...current, items: [], totalElements: 0, totalPages: 0 }
        : { ...current, items: current.items.map((item) => ({ ...item, read: true })) });
    }
    // The bulk button disappears when the shared unread count reaches zero.
    this.rowFocus.rememberFallback();
    this.store.markAllRead({
      onError: () => this.reloadAfterFailure(),
      onSuccess: () => this.afterWriteSuccess(request, wasLoading),
    });
    this.rowFocus.settle();
  }

  private rememberRow(page: Page<AppNotification>, id: number): void {
    this.rowFocus.remember(page.items.map((item) => `notification-${item.id}`), `notification-${id}`);
  }

  private without(page: Page<AppNotification>, id: number): Page<AppNotification> {
    const totalElements = Math.max(0, page.totalElements - 1);
    return {
      ...page,
      items: page.items.filter((item) => item.id !== id),
      totalElements,
      totalPages: Math.ceil(totalElements / Math.max(1, page.size)),
    };
  }

  /** A failed optimistic write reloads the surface as well as the shared bell store. */
  private reloadAfterFailure(): void {
    if (!this.destroyRef.destroyed) {
      this.load();
    }
  }

  /** A filter/page read made during a write can contain the pre-write server state. */
  private afterWriteSuccess(request: number, wasLoading: boolean, pageIndex?: number, unreadOnly?: boolean): void {
    if (this.destroyRef.destroyed) { return; }
    if (wasLoading || request !== this.loadSequence) {
      this.load();
    } else if (pageIndex !== undefined && unreadOnly !== undefined) {
      this.backfillEmptyPage(pageIndex, unreadOnly);
    }
  }

  /** Removing the last item of a later page should not strand the reader on an empty page. */
  private backfillEmptyPage(pageIndex: number, unreadOnly: boolean): void {
    if (this.destroyRef.destroyed || pageIndex === 0 || this.currentPage() !== pageIndex
        || this.unreadOnly() !== unreadOnly || (this.page()?.items.length ?? 0) > 0) {
      return;
    }
    this.currentPage.set(pageIndex - 1);
    this.load();
  }

  goToPage(page: number): void {
    // Cambiar de página devuelve al principio del listado, como una recarga de foro.
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.currentPage.set(page);
    this.load();
  }
}
