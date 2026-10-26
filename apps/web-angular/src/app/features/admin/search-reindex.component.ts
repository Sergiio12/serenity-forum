import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { ForumApi } from '../../core/forum-api.service';
import { SearchReindexReport } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { BusyDirective } from '../../shared/busy/busy.directive';

/**
 * «Índice de búsqueda», inside the configuration tab of the administration
 * console (ADR 0025): one button that rebuilds the forum's own search index
 * from the threads and messages and shows what it did. The index follows
 * every write on its own; this is for after a restore from backup or when a
 * search looks wrong.
 */
@Component({
  selector: 'app-search-reindex',
  standalone: true,
  imports: [BusyDirective, AppIconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="config-block search-reindex">
      <h3><app-icon name="search" [size]="14" /> {{ 'Índice de búsqueda' | t }}</h3>
      <p class="panel-hint">
        {{ 'El buscador usa un índice propio que se actualiza con cada hilo, mensaje, etiqueta o foro que cambia. Reconstruirlo lo rehace entero desde el contenido, por lotes y sin cortar el servicio; sirve tras restaurar una copia de seguridad o si una búsqueda no encuentra lo que debería.' | t }}
      </p>
      <div class="search-reindex-actions">
        <button class="btn btn-ghost" type="button" [appBusy]="running()" (click)="run()">
          <app-icon name="search" [size]="13" /> {{ running() ? ('Reconstruyendo…' | t) : ('Reconstruir el índice' | t) }}
        </button>
        @if (report(); as result) {
          <span class="search-reindex-report" role="status">
            {{ '{n} hilos' | t: { n: result.threads } }} · {{ '{n} mensajes' | t: { n: result.posts } }} ·
            {{ '{n} ms' | t: { n: result.durationMillis } }} · {{ 'analizador v{version}' | t: { version: result.analyzerVersion } }}
          </span>
        }
      </div>
      @if (error(); as message) {
        <p class="form-error" role="alert">{{ message }}</p>
      }
    </div>
  `,
  styles: [`
    .search-reindex-actions { display: flex; align-items: center; gap: .8rem; flex-wrap: wrap; }
    .search-reindex-report { font-size: .82rem; color: var(--text-muted); }
    .form-error { margin: .6rem 0 0; color: var(--danger, #b42318); font-size: .78rem; }
  `],
})
export class SearchReindexComponent {
  private readonly i18n = inject(I18nService);
  private readonly api = inject(ForumApi);

  readonly running = signal(false);
  readonly report = signal<SearchReindexReport | null>(null);
  readonly error = signal<string | null>(null);

  run(): void {
    if (this.running()) {
      return;
    }
    this.running.set(true);
    this.error.set(null);
    this.api.reindexSearch().subscribe({
      next: (report) => {
        this.running.set(false);
        this.report.set(report);
      },
      error: (err: unknown) => {
        this.running.set(false);
        this.error.set(problemMessage(err, this.i18n.t('No se pudo reconstruir el índice.')));
      },
    });
  }
}
