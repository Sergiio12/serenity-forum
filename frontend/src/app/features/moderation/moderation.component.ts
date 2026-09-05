import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { ToastService } from '../../core/toast.service';
import { LogEntry, ModerationOverview, Page, Report, ReportStatus } from '../../core/models/api.models';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';

type QueueFilter = ReportStatus | 'ALL';

/** Labels for every audited staff action shown in the log. */
const ACTION_LABELS: Record<string, string> = {
  BAN: 'Suspensión',
  UNBAN: 'Levantó suspensión',
  MUTE: 'Silencio',
  UNMUTE: 'Levantó silencio',
  CHANGE_ROLE: 'Cambio de rol',
  RENAME_THREAD: 'Hilo renombrado',
  MOVE_THREAD: 'Hilo movido',
  DELETE_THREAD: 'Hilo eliminado',
  RESTORE_THREAD: 'Hilo restaurado',
  STICKY_THREAD: 'Fijar/cerrar hilo',
  LOCK_THREAD: 'Cerrar hilo',
  DELETE_POST: 'Mensaje eliminado',
  RESOLVE_REPORT: 'Denuncia resuelta',
  DISMISS_REPORT: 'Denuncia descartada',
  CREATE_CATEGORY: 'Categoría creada',
  CREATE_FORUM: 'Foro creado',
  UPDATE_FORUM: 'Foro actualizado',
};

/**
 * Staff area: report queue, audit trail and moderation dashboard.
 */
@Component({
  selector: 'app-moderation',
  standalone: true,
  imports: [FormsModule, RouterLink, BreadcrumbsComponent, PaginationComponent, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './moderation.component.html',
  styleUrl: './moderation.component.scss',
})
export class ModerationComponent {
  private readonly api = inject(ForumApi);
  private readonly toast = inject(ToastService);

  readonly tabs = [
    { id: 'reports', label: 'Denuncias' },
    { id: 'log', label: 'Registro' },
    { id: 'overview', label: 'Resumen' },
  ] as const;

  readonly activeTab = signal<(typeof this.tabs)[number]['id']>('reports');
  readonly filters: QueueFilter[] = ['OPEN', 'RESOLVED', 'DISMISSED', 'ALL'];
  readonly filterLabels: Record<QueueFilter, string> = {
    OPEN: 'Abiertas',
    RESOLVED: 'Resueltas',
    DISMISSED: 'Descartadas',
    ALL: 'Todas',
  };

  readonly filter = signal<QueueFilter>('OPEN');
  readonly reports = signal<Page<Report> | null>(null);
  readonly log = signal<Page<LogEntry> | null>(null);
  readonly overview = signal<ModerationOverview | null>(null);
  readonly loading = signal(true);
  readonly reportPage = signal(0);
  readonly logPage = signal(0);
  readonly notes = signal<Record<number, string>>({});

  readonly actionLabel = (action: string): string => ACTION_LABELS[action] ?? action;

  constructor() {
    this.loadReports();
    this.loadOverview();
  }

  selectTab(tab: (typeof this.tabs)[number]['id']): void {
    this.activeTab.set(tab);
    if (tab === 'log') {
      this.loadLog();
    }
    if (tab === 'overview') {
      this.loadOverview();
    }
  }

  setFilter(filter: QueueFilter): void {
    this.filter.set(filter);
    this.reportPage.set(0);
    this.loadReports();
  }

  loadReports(): void {
    this.loading.set(true);
    this.api.reports(this.filter(), this.reportPage()).subscribe({
      next: (page) => {
        this.reports.set(page);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  loadLog(): void {
    this.loading.set(true);
    this.api.moderationLog(this.logPage()).subscribe({
      next: (page) => {
        this.log.set(page);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  loadOverview(): void {
    this.api.moderationOverview().subscribe((snapshot) => this.overview.set(snapshot));
  }

  goToReportPage(page: number): void {
    this.reportPage.set(page);
    this.loadReports();
  }

  goToLogPage(page: number): void {
    this.logPage.set(page);
    this.loadLog();
  }

  note(reportId: number): string {
    return this.notes()[reportId] ?? '';
  }

  writeNote(reportId: number, value: string): void {
    this.notes.update((current) => ({ ...current, [reportId]: value }));
  }

  resolve(report: Report): void {
    this.api.resolveReport(report.id, this.note(report.id)).subscribe({
      next: () => {
        this.toast.info('Denuncia marcada como resuelta.');
        this.loadReports();
        this.loadOverview();
      },
      error: () => this.toast.error('No se pudo resolver la denuncia.'),
    });
  }

  dismiss(report: Report): void {
    this.api.dismissReport(report.id, this.note(report.id)).subscribe({
      next: () => {
        this.toast.info('Denuncia descartada.');
        this.loadReports();
        this.loadOverview();
      },
      error: () => this.toast.error('No se pudo descartar la denuncia.'),
    });
  }
}
