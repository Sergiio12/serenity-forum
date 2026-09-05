import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { ForumApi } from '../../core/forum-api.service';
import { SearchResults as SearchResultsModel } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';

/**
 * Search results across threads, messages and members.
 */
@Component({
  selector: 'app-search',
  standalone: true,
  imports: [RouterLink, FormsModule, AvatarComponent, RelativeTimePipe, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './search.component.html',
  styleUrl: './search.component.scss',
})
export class SearchComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);

  readonly query = signal('');
  readonly results = signal<SearchResultsModel | null>(null);
  readonly loading = signal(false);
  readonly searched = signal(false);

  ngOnInit(): void {
    this.route.queryParamMap.subscribe((params) => {
      const query = params.get('q') ?? '';
      this.query.set(query);
      if (query.length >= 2) {
        this.run(query);
      }
    });
  }

  submit(): void {
    const term = this.query().trim();
    if (term.length >= 2) {
      this.run(term);
    }
  }

  private run(query: string): void {
    this.loading.set(true);
    this.searched.set(true);
    this.api.search(query).subscribe({
      next: (results) => {
        this.results.set(results);
        this.loading.set(false);
      },
      error: () => {
        this.results.set(null);
        this.loading.set(false);
      },
    });
  }
}
