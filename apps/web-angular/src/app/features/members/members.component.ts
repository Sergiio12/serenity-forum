import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { MemberCard, Page } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { PresenceDotComponent } from '../../shared/presence-dot/presence-dot.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';

const SORTS = [
  { key: 'points', label: 'Puntos de trofeo' },
  { key: 'posts', label: 'Mensajes' },
  { key: 'likes', label: 'Me gusta' },
  { key: 'newest', label: 'Más nuevos' },
] as const;

/**
 * Member directory with sortable rankings, like the XenForo members page.
 */
@Component({
  selector: 'app-members',
  standalone: true,
  imports: [RouterLink, AvatarComponent, PaginationComponent, RankBadgeComponent, RelativeTimePipe,
    PresenceDotComponent, MemberHoverDirective, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './members.component.html',
  styleUrl: './members.component.scss',
})
export class MembersComponent implements OnInit {
  private readonly api = inject(ForumApi);

  readonly sorts = SORTS;
  readonly activeSort = signal<string>('points');
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly members = signal<Page<MemberCard>>({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
  readonly currentPage = signal(0);

  ngOnInit(): void {
    this.load(0);
  }

  sortBy(sort: string): void {
    this.activeSort.set(sort);
    this.load(0);
  }

  goToPage(page: number): void {
    // Cambiar de página devuelve al principio del listado, como una recarga de foro.
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.load(page);
  }

  load(page: number): void {
    this.failed.set(false);
    this.loading.set(true);
    this.currentPage.set(page);
    this.api.members(page, 20, this.activeSort()).subscribe({
      next: (members) => {
        this.members.set(members);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
