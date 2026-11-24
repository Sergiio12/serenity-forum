import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { RecordAudit, RecordEntityOption, RecordRevision } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { problemMessage } from '../../core/problem-detail';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { StableImeSubmitDirective } from '../../shared/keyboard/stable-ime-submit.directive';

/**
 * «Registros» tab of the administration console: what was deleted, by whom
 * and when, and what changed inside a window, with the full revision card of
 * one row. It is a read-only sheet over the Envers trail —nothing is restored
 * or purged from here— and it loads itself the first time the tab shows it,
 * so the console pays nothing until an administrator opens it.
 */
@Component({
  selector: 'app-admin-records',
  standalone: true,
  imports: [BusyDirective, StableImeSubmitDirective, FormsModule, AppIconComponent, RelativeTimePipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-records.component.html',
  styleUrl: './admin-records.component.scss',
})
export class AdminRecordsComponent implements OnInit {

  private readonly i18n = inject(I18nService);

  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly requests = new LatestRequests(inject(DestroyRef));

  /** Whether the last load failed, for the panel to say so and offer a retry. */
  readonly failed = signal(false);
  readonly recordEntities = signal<RecordEntityOption[]>([]);
  readonly recordEntity = signal('');
  readonly recordMode = signal<'deleted' | 'changes'>('deleted');
  readonly recordRows = signal<RecordAudit[]>([]);
  readonly recordTotal = signal(0);
  readonly recordPage = signal(0);
  readonly recordLoading = signal(false);
  readonly recordActor = signal('');
  readonly recordSince = signal('');
  readonly recordDetail = signal<RecordAudit | null>(null);
  readonly recordDetailLoading = signal(false);
  readonly recordHistory = signal<RecordRevision[]>([]);
  private readonly recordSize = 20;

  ngOnInit(): void {
    this.loadRecordEntities();
  }

  /** Loads the selector of what can be inspected, then its first page. */
  loadRecordEntities(): void {
    this.failed.set(false);
    this.requests.run('entities', this.api.recordEntities(), {
      next: (entities) => {
        this.recordEntities.set(entities);
        if (!this.recordEntity() && entities.length > 0) {
          this.recordEntity.set(entities[0].entity);
        }
        this.loadRecords(0);
      },
      error: (error) => {
        this.failed.set(true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar qué se puede auditar.')));
      },
    });
  }

  /** Retries the records tab from wherever it stopped: the catalogue or the rows. */
  retryRecords(): void {
    if (this.recordEntities().length === 0) {
      this.loadRecordEntities();
    } else {
      this.loadRecords(this.recordPage());
    }
  }

  /**
   * Loads the rows of the selected entity: the deleted ones, or the ones modified
   * inside a window. Both are reads —there is nothing to restore or purge here—.
   */
  loadRecords(page = 0): void {
    const entity = this.recordEntity();
    if (!entity) {
      return;
    }
    this.recordLoading.set(true);
    this.recordPage.set(page);
    this.failed.set(false);
    const since = this.recordSinceIso();
    if (this.recordMode() === 'changes') {
      this.requests.run('rows', this.api.recordChanges(entity, since, this.recordSize), {
        next: (rows) => {
          this.recordRows.set(rows);
          this.recordTotal.set(rows.length);
          this.recordLoading.set(false);
        },
        error: (error) => {
          this.recordLoading.set(false);
          this.failed.set(true);
          this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar la ventana de cambios.')));
        },
      });
      return;
    }
    this.requests.run('rows', this.api.deletedRecords(entity, page, this.recordSize, this.recordActor().trim() || undefined, since), {
      next: (result) => {
        this.recordRows.set(result.items);
        this.recordTotal.set(result.totalElements);
        this.recordLoading.set(false);
      },
      error: (error) => {
        this.recordLoading.set(false);
        this.failed.set(true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar el contenido borrado.')));
      },
    });
  }

  /** Applies a filter change from page zero; a card from the old result no longer belongs here. */
  filterRecords(): void {
    this.closeRecordDetail();
    this.loadRecords(0);
  }

  /** Switches between the deleted rows and the window of changes. */
  selectRecordMode(mode: 'deleted' | 'changes'): void {
    if (this.recordMode() === mode) {
      return;
    }
    this.recordMode.set(mode);
    this.filterRecords();
  }

  /** Changes the entity being inspected. */
  selectRecordEntity(entity: string): void {
    this.recordEntity.set(entity);
    this.filterRecords();
  }

  /** Older or newer pages. The window of changes is a single page. */
  moveRecordPage(delta: number): void {
    if (this.recordMode() === 'changes') {
      return;
    }
    const next = this.recordPage() + delta;
    if (next < 0 || next * this.recordSize >= this.recordTotal()) {
      return;
    }
    this.closeRecordDetail();
    this.loadRecords(next);
  }

  /**
   * Opens the complete audit card of one row, with every version of it: the columns
   * remember the last hand and the revisions remember all of them.
   */
  openRecord(row: RecordAudit): void {
    this.closeRecordDetail();
    this.recordDetailLoading.set(true);
    this.requests.run('history', this.api.recordHistory(row.entity, row.id), {
      next: (revisions) => this.recordHistory.set(revisions),
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar el historial de revisiones.'))),
    });
    this.requests.run('card', this.api.recordCard(row.entity, row.id), {
      next: (card) => {
        this.recordDetail.set(card);
        this.recordDetailLoading.set(false);
      },
      error: (error) => {
        this.recordDetailLoading.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo abrir la ficha del registro.')));
      },
    });
  }

  /** Closes the card and invalidates its in-flight reads. */
  closeRecordDetail(): void {
    this.requests.cancel('card');
    this.requests.cancel('history');
    this.recordDetailLoading.set(false);
    this.recordDetail.set(null);
    this.recordHistory.set([]);
  }

  /** How many pages the current filter has. */
  recordPageCount(): number {
    return Math.max(1, Math.ceil(this.recordTotal() / this.recordSize));
  }

  /** Title of the entity being inspected, for the empty states. */
  recordEntityTitle(): string {
    const entity = this.recordEntity();
    return this.recordEntities().find((option) => option.entity === entity)?.title ?? entity;
  }

  /** The date filter as the instant the API expects, or undefined for «always». */
  private recordSinceIso(): string | undefined {
    const date = this.recordSince();
    return date ? `${date}T00:00:00Z` : undefined;
  }
}
