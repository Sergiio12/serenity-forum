import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';

import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { WordFilter, WordFilterAction } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';

/**
 * Word filters of the automoderation tab: the rules that screen every new
 * message before it reaches the community. The backend is the authority on
 * duplicates and limits; this panel only edits the list and shows how often
 * each rule has fired. The safety lexicon lives next door, in its own panel.
 */
@Component({
  selector: 'app-word-filters',
  standalone: true,
  imports: [AppIconComponent, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './word-filters.component.html',
  styleUrl: './word-filters.component.scss',
})
export class WordFiltersComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);

  readonly filters = signal<WordFilter[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  /** The last load failed: the panel says so instead of showing a false "no rules". */
  readonly failed = signal(false);
  readonly pattern = signal('');
  readonly action = signal<WordFilterAction>('QUARANTINE');
  readonly saving = signal(false);
  readonly busyId = signal<number | null>(null);

  ngOnInit(): void {
    this.load();
  }

  /** Loads the automoderation ruleset with how often each rule has fired. */
  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.wordFilters().subscribe({
      next: (list) => {
        this.filters.set(list);
        this.loading.set(false);
        this.loaded.set(true);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
        this.toast.error('No se pudo cargar la automoderación.');
      },
    });
  }

  /** Adds a rule. The backend is the authority on duplicates and on limits. */
  create(): void {
    const pattern = this.pattern().trim();
    if (pattern === '' || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.api.createWordFilter(pattern, this.action()).subscribe({
      next: (created) => {
        this.saving.set(false);
        this.pattern.set('');
        this.toast.success('Filtro añadido: ' + created.pattern);
        this.load();
      },
      error: () => {
        this.saving.set(false);
        this.toast.error('No se pudo añadir el filtro. Puede que ya exista.');
      },
    });
  }

  /** Switches a rule on or off, keeping its history of hits. */
  toggle(filter: WordFilter): void {
    this.busyId.set(filter.id);
    this.api.setWordFilterEnabled(filter.id, !filter.enabled).subscribe({
      next: () => {
        this.busyId.set(null);
        this.load();
      },
      error: () => {
        this.busyId.set(null);
        this.toast.error('No se pudo cambiar el filtro.');
      },
    });
  }

  /** Removes a rule after explicit confirmation. */
  async remove(filter: WordFilter): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Eliminar filtro',
      message: 'La expresión «' + filter.pattern + '» dejará de revisarse. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar',
    });
    if (!confirmed) {
      return;
    }
    this.busyId.set(filter.id);
    this.api.deleteWordFilter(filter.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.success('Filtro eliminado.');
        this.load();
      },
      error: () => {
        this.busyId.set(null);
        this.toast.error('No se pudo eliminar el filtro.');
      },
    });
  }

  /** What the rule does, in the words of the console. */
  actionLabel(action: WordFilterAction): string {
    return action === 'BLOCK' ? 'Rechazar el mensaje' : 'Retener para el equipo';
  }
}
