import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';


import { ForumApi } from '../../core/forum-api.service';
import { CategoryGroup, MemberCard, SiteStats } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';

/**
 * Forum index: board tree with counters and latest-message previews, plus
 * the stats sidebar — the classic XenForo front page.
 */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, AvatarComponent, RelativeTimePipe, MemberHoverDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  private readonly api = inject(ForumApi);

  readonly groups = signal<CategoryGroup[]>([]);
  readonly stats = signal<SiteStats | null>(null);
  readonly online = signal<MemberCard[]>([]);
  readonly loading = signal(true);

  constructor() {
    this.api.categories().subscribe((groups) => {
      this.groups.set(groups);
      this.loading.set(false);
    });
    this.api.stats().subscribe((stats) => this.stats.set(stats));
    this.api.membersOnline().subscribe((members) => this.online.set(members));
  }
}
