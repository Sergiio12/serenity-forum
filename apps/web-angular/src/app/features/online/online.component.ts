import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { MemberCard, PresenceSummary } from '../../core/models/api.models';
import { PresenceService } from '../../core/presence.service';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';

/**
 * The who-is-online page, XenForo style: staff first, then every member
 * seen inside the online window.
 */
@Component({
  selector: 'app-online',
  standalone: true,
  imports: [RouterLink, AppIconComponent, BreadcrumbsComponent, AvatarComponent, MemberHoverDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './online.component.html',
  styleUrl: './online.component.scss',
})
export class OnlineComponent implements OnInit {
  private readonly presence = inject(PresenceService);

  readonly summary = signal<PresenceSummary | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);

  readonly staffOnline = computed<MemberCard[]>(() => {
    const current = this.summary();
    return current ? this.presence.staffOf(current) : [];
  });

  readonly membersOnline = computed<MemberCard[]>(() => {
    const current = this.summary();
    return current ? this.presence.membersOf(current) : [];
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.failed.set(false);
    this.loading.set(true);
    this.presence.online(120).subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
