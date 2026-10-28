import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { AppNotification } from '../../core/models/api.models';
import { notificationKind } from '../../core/notification-kinds';
import { NotificationStore } from '../../core/notification-store';
import { TPipe } from '../../core/i18n/t.pipe';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';

/** The notice itself, for historical or removed content without another destination. */
@Component({
  selector: 'app-notification-detail',
  standalone: true,
  imports: [RouterLink, TPipe, BreadcrumbsComponent, LoadErrorComponent, RelativeTimePipe, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notification-detail.component.html',
  styleUrl: './notification-detail.component.scss',
})
export class NotificationDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ForumApi);
  private readonly store = inject(NotificationStore);
  private readonly destroyRef = inject(DestroyRef);
  private request = 0;
  private id: number | null = null;

  readonly notice = signal<AppNotification | null>(null);
  readonly loading = signal(true);
  readonly missing = signal(false);
  readonly failed = signal(false);
  readonly kind = notificationKind;

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const raw = params.get('id') ?? '';
      const value = /^\d+$/.test(raw) ? Number(raw) : NaN;
      this.id = Number.isSafeInteger(value) && value > 0 ? value : null;
      this.load();
    });
  }

  load(): void {
    const request = ++this.request;
    this.notice.set(null);
    this.missing.set(false);
    this.failed.set(false);
    if (this.id === null) {
      this.loading.set(false);
      this.missing.set(true);
      return;
    }
    this.loading.set(true);
    this.api.notification(this.id).subscribe({
      next: (notice) => {
        if (this.destroyRef.destroyed || request !== this.request) { return; }
        this.notice.set(notice);
        this.loading.set(false);
        if (!notice.read) {
          this.store.markRead(notice.id, { known: notice });
        }
      },
      error: (error: { status?: number }) => {
        if (this.destroyRef.destroyed || request !== this.request) { return; }
        this.loading.set(false);
        this.missing.set(error.status === 404);
        this.failed.set(error.status !== 404);
      },
    });
  }
}
