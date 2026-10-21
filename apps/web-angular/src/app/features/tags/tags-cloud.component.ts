import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Tag } from '../../core/models/api.models';
import { TagService } from '../../core/tag.service';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * The popular-tags cloud, XenForo style: the bigger and bluer a tag, the
 * more threads wear it.
 */
@Component({
  selector: 'app-tags-cloud',
  standalone: true,
  imports: [TPipe, RouterLink, AppIconComponent, BreadcrumbsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tags-cloud.component.html',
  styleUrl: './tags-cloud.component.scss',
})
export class TagsCloudComponent implements OnInit {
  private readonly tags = inject(TagService);

  readonly cloud = signal<Tag[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.failed.set(false);
    this.loading.set(true);
    this.tags.cloud(60).subscribe({
      next: (tags) => {
        this.cloud.set(tags);
        this.loading.set(false);
      },
      error: () => {
        // A failed request is not an empty forum: say so and offer a retry.
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  /** Font size of a tag in the cloud, scaled by its use count. */
  scaleOf(tag: Tag, max: number): number {
    if (max <= 1) {
      return 1;
    }
    return 0.85 + 0.65 * (tag.useCount / max);
  }

  /** The heaviest use count of the cloud, for the scale. */
  maxUse(tags: Tag[]): number {
    return tags.reduce((max, tag) => Math.max(max, tag.useCount), 1);
  }
}
