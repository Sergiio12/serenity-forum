import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { Trophy } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';

/**
 * Trophy catalogue help page, mirroring XenForo's trophies screen.
 */
@Component({
  selector: 'app-trophies',
  standalone: true,
  imports: [AppIconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trophies.component.html',
  styleUrl: './trophies.component.scss',
})
export class TrophiesComponent implements OnInit {
  private readonly api = inject(ForumApi);

  readonly trophies = signal<Trophy[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.failed.set(false);
    this.loading.set(true);
    this.api.trophies().subscribe({
      next: (trophies) => {
        this.trophies.set(trophies);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  metricLabel(metric: Trophy['metric']): string {
    return metric === 'POSTS' ? 'mensajes publicados' : 'me gusta recibidos';
  }
}
