import { LowerCasePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { ACTION_LABELS, actionLabel, actionTone } from '../../shared/moderation-actions';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';
import { Appeal, Ban, BulkReportAction, Isolation, LogEntry, MemberContext, ModerationOverview, Page,
         RelatedAccount,
  QuarantinedPost, Report, ReportStatus, Warning } from
  '../../core/models/api.models';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { problemMessage } from '../../core/problem-detail';
import { SafetyApi } from '../../core/safety-api.service';
import { SafetyQueueComponent } from './safety-queue.component';
import { NotificationStore } from '../../core/notification-store';

type QueueFilter = ReportStatus | 'ALL';
type BanTab = 'overview' | 'reports' | 'quarantine' | 'safety' | 'bans' | 'appeals' | 'isolations' | 'log';

/**
 * Tabs of the console. Declared outside the class so tests can check every
 * icon against the icon set without instantiating the component.
 */
/** Console tabs; `slug` is the value of `?pestana=` in the address bar. */
export const MODERATION_TABS = [
  { id: 'overview', slug: 'resumen', label: 'Resumen', icon: 'chart' },
  { id: 'reports', slug: 'denuncias', label: 'Denuncias', icon: 'flag' },
  { id: 'quarantine', slug: 'cuarentena', label: 'Cuarentena', icon: 'shield' },
  { id: 'safety', slug: 'senales', label: 'Señales', icon: 'heart' },
  { id: 'bans', slug: 'sanciones', label: 'Sanciones', icon: 'lock' },
  { id: 'appeals', slug: 'apelaciones', label: 'Apelaciones', icon: 'reply' },
  { id: 'isolations', slug: 'aislamientos', label: 'Aislamientos', icon: 'users' },
  { id: 'log', slug: 'registro', label: 'Registro', icon: 'list' },
] as const;


/**
 * Moderation command center: dashboard, report queue, ban book with timed
 * sanctions, appeals routed to the issuing moderator, profile isolation and
 * the audit trail.
 */
@Component({
  selector: 'app-moderation',
  standalone: true,
  imports: [NgTemplateOutlet, LowerCasePipe, FormsModule, RouterLink, BreadcrumbsComponent, PaginationComponent,
    RelativeTimePipe, AppIconComponent, AvatarComponent, MemberHoverDirective, FocusOnShowDirective,
    SafetyQueueComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './moderation.component.html',
  styleUrl: './moderation.component.scss',
})
export class ModerationComponent {
  private readonly api = inject(ForumApi);
  private readonly moderationApi = inject(ModerationApi);
  private readonly toast = inject(FeedbackService);
  private readonly safetyApi = inject(SafetyApi);
  /** Open safety signals, for the badge of the tab. */
  readonly safetyOpen = signal(0);
  private readonly notifications = inject(NotificationStore);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  private readonly auth = inject(AuthStore);

  /** Confidential probes (related accounts) answer administrators only. */
  readonly isAdmin = computed(() => this.auth.isAdmin());

  /** Each tab carries its own icon, so the template stays free of conditionals. */
  readonly tabs = MODERATION_TABS;

  readonly activeTab = signal<BanTab>('overview');

  /** Anti-spam quarantine queue (first posts of new accounts). */
  readonly quarantine = signal<QuarantinedPost[]>([]);
  readonly filters: QueueFilter[] = ['OPEN', 'RESOLVED', 'DISMISSED', 'ALL'];
  readonly appealFilters = ['PENDING', 'ACCEPTED', 'REJECTED', 'ALL'] as const;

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
  /** The dashboard could not be read and there is nothing cached to show. */
  readonly overviewFailed = signal(false);
  /** When the counters were last read, for the «Actualizar» control. */
  readonly overviewAt = signal<string | null>(null);
  readonly overviewLoading = signal(false);
  readonly bans = signal<Page<Ban> | null>(null);
  readonly banFilter = signal<'active' | 'history'>('active');
  readonly appeals = signal<Page<Appeal> | null>(null);
  readonly appealFilter = signal<'PENDING' | 'ACCEPTED' | 'REJECTED' | 'ALL'>('PENDING');
  readonly isolations = signal<Isolation[] | null>(null);
  readonly warnings = signal<Warning[]>([]);
  readonly loading = signal(true);
  readonly reportPage = signal(0);
  readonly logPage = signal(0);
  readonly logAction = signal('');
  readonly logModerator = signal('');
  /** Every audited action is filterable: the list is the label table itself. */
  readonly logActions = [
    { value: '', label: 'Todas las acciones' },
    ...Object.entries(ACTION_LABELS)
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es')),
  ];
  readonly banPage = signal(0);
  readonly appealPage = signal(0);
  readonly notes = signal<Record<number, string>>({});
  readonly appealNotes = signal<Record<number, string>>({});
  readonly assignees = signal<Record<number, string>>({});

  /* Selección por lotes en la cola de denuncias */
  readonly selected = signal<ReadonlySet<number>>(new Set());
  readonly bulkNote = signal('');
  readonly bulkBusy = signal(false);

  /* Reloj vivo de la consola: las cuentas atrás de las sanciones tic-tac. */
  private readonly now = signal(Date.now());
  private readonly ticker = setInterval(() => this.now.set(Date.now()), 1000);

  /* Ficha detallada de una sanción */
  readonly banDetail = signal<Ban | null>(null);

  /* Mensaje denunciado que se está eliminando (0 = ninguno) */
  readonly destroying = signal<number | null>(null);

  /* Ficha del autor de lo denunciado, cargada a demanda y cacheada */
  readonly contexts = signal<Record<string, MemberContext>>({});
  readonly openContext = signal<string | null>(null);
  readonly contextLoading = signal<string | null>(null);

  /* Nueva sanción (diálogo) */
  readonly banDialogOpen = signal(false);
  readonly banTarget = signal('');
  readonly banReason = signal('');
  /** Quick durations for the sanction dialog; the fields stay editable. */
  readonly durationPresets = [
    { label: '1 h', days: 0, hours: 1, minutes: 0, seconds: 0 },
    { label: '24 h', days: 1, hours: 0, minutes: 0, seconds: 0 },
    { label: '7 días', days: 7, hours: 0, minutes: 0, seconds: 0 },
    { label: '30 días', days: 30, hours: 0, minutes: 0, seconds: 0 },
  ] as const;

  readonly banPermanent = signal(true);
  readonly banDays = signal(0);
  readonly banHours = signal(0);
  readonly banMinutes = signal(0);
  readonly banSeconds = signal(0);
  readonly banning = signal(false);

  /* Nuevo aislamiento */
  readonly isolationUser = signal('');
  readonly isolationTarget = signal('');
  readonly isolationReason = signal('');

  readonly actionLabel = actionLabel;
  readonly actionTone = actionTone;

  /** Quarantined messages whose sensitive cover the reviewer lifted. */
  readonly revealedQuarantine = signal<ReadonlySet<number>>(new Set());

  isQuarantineCovered(item: QuarantinedPost): boolean {
    return item.sensitiveContent === true && !this.revealedQuarantine().has(item.postId);
  }

  revealQuarantine(item: QuarantinedPost): void {
    this.revealedQuarantine.update((current) => new Set(current).add(item.postId));
  }

  constructor() {
    this.injectorCleanup();
    this.loadOverview();
    const query = inject(ActivatedRoute).snapshot.queryParamMap;
    // `/moderacion?pestana=denuncias` opens that tab: the navigation badge,
    // a refresh and a link pasted to a colleague land on the queue, not on
    // the dashboard.
    const tab = MODERATION_TABS.find((entry) => entry.slug === query.get('pestana'));
    if (tab && tab.id !== 'overview') {
      this.selectTab(tab.id);
    }
    // `/moderacion?miembro=nombre` opens the dossier straight away: profiles
    // and the admin console link here instead of asking the staff to retype.
    const requested = query.get('miembro')?.trim();
    if (requested) {
      this.inspectorQuery.set(requested);
      this.inspectMember();
    }
  }

  private injectorCleanup(): void {
    inject(DestroyRef).onDestroy(() => clearInterval(this.ticker));
  }

  selectTab(tab: BanTab): void {
    this.activeTab.set(tab);
    const slug = MODERATION_TABS.find((entry) => entry.id === tab)?.slug ?? null;
    void this.router.navigate([], {
      queryParams: { pestana: tab === 'overview' ? null : slug },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (tab === 'log') {
      this.loadLog();
    }
    if (tab === 'reports') {
      this.loadReports();
    }
    if (tab === 'quarantine') {
      this.loadQuarantine();
    }
    if (tab === 'bans') {
      this.loadBans();
    }
    if (tab === 'appeals') {
      this.loadAppeals();
    }
    if (tab === 'isolations') {
      this.loadIsolations();
    }
  }

  setFilter(filter: QueueFilter): void {
    this.filter.set(filter);
    this.reportPage.set(0);
    this.loadReports();
  }

  /** Removes one report from the local queue without refetching. */
  private dropReport(id: number): void {
    const page = this.reports();
    if (!page) {
      return;
    }
    this.reports.set({
      ...page,
      items: page.items.filter((item) => item.id !== id),
      totalElements: Math.max(0, page.totalElements - 1),
    });
  }

  loadQuarantine(): void {
    this.api.quarantineQueue().subscribe({
      next: (items) => this.quarantine.set(items),
      error: () => this.toast.error('No se pudo cargar la cola de cuarentena.'),
    });
  }

  /** Publishes a quarantined message: the author did pass the review. */
  approveQuarantine(postId: number): void {
    this.api.approveQuarantined(postId).subscribe({
      next: () => {
        this.quarantine.update((items) => items.filter((item) => item.postId !== postId));
        this.loadOverview();
        this.toast.success('Mensaje aprobado y publicado.');
      },
      error: () => this.toast.error('No se pudo aprobar el mensaje.'),
    });
  }

  /** Rejects a quarantined message: removed, and the author is notified. */
  async rejectQuarantine(postId: number): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Rechazar mensaje',
      message: 'El mensaje se eliminará y su autor recibirá un aviso del equipo. Esta acción no se puede deshacer.',
      confirmLabel: 'Rechazar mensaje',
      danger: true,
    });
    if (!ok) {
      return;
    }
    this.api.rejectQuarantined(postId).subscribe({
      next: () => {
        this.quarantine.update((items) => items.filter((item) => item.postId !== postId));
        this.loadOverview();
        this.toast.success('Mensaje rechazado.');
      },
      error: () => this.toast.error('No se pudo rechazar el mensaje.'),
    });
  }

  loadReports(): void {
    this.loading.set(true);
    // A new page or filter means a new queue: nothing stays selected.
    this.clearSelection();
    this.moderationApi.reports(this.filter(), this.reportPage()).subscribe({
      next: (page) => {
        this.reports.set(page);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('No se pudieron cargar los reportes.');
      },
    });
  }

  /* ---------- Selección y cierre por lotes ---------- */

  /** Reports of the current page that can still be closed. */
  selectableReports(): Report[] {
    return (this.reports()?.items ?? []).filter((report) => report.status === 'OPEN');
  }

  isSelected(reportId: number): boolean {
    return this.selected().has(reportId);
  }

  /** All selectable reports of the page are ticked. */
  allSelected(): boolean {
    const selectable = this.selectableReports();
    return selectable.length > 0 && selectable.every((report) => this.selected().has(report.id));
  }

  toggleSelect(reportId: number, checked: boolean): void {
    this.selected.update((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(reportId);
      } else {
        next.delete(reportId);
      }
      return next;
    });
  }

  toggleSelectAll(checked: boolean): void {
    this.selected.update((current) => {
      const next = new Set(current);
      for (const report of this.selectableReports()) {
        if (checked) {
          next.add(report.id);
        } else {
          next.delete(report.id);
        }
      }
      return next;
    });
  }

  clearSelection(): void {
    this.selected.set(new Set());
    this.bulkNote.set('');
  }

  /** Closes every selected report with one verdict; skipped ones are reported back. */
  async bulkClose(action: BulkReportAction): Promise<void> {
    const ids = [...this.selected()];
    if (ids.length === 0) {
      this.toast.error('Selecciona al menos una denuncia.');
      return;
    }
    const resolve = action === 'RESOLVE';
    const ok = await this.confirm.confirm({
      title: resolve ? 'Resolver en lote' : 'Descartar en lote',
      message: `${ids.length} ${ids.length === 1 ? 'denuncia se cerrará' : 'denuncias se cerrarán'} como `
        + (resolve ? 'contenido que rompió las normas.' : 'archivadas sin sanción.'),
      confirmLabel: resolve ? 'Resolver' : 'Descartar',
    });
    if (!ok) {
      return;
    }
    this.bulkBusy.set(true);
    this.moderationApi.bulkReports(ids, action, this.bulkNote().trim() || undefined).subscribe({
      next: (result) => {
        this.bulkBusy.set(false);
        this.clearSelection();
        this.loadReports();
        this.loadOverview();
        if (result.skipped > 0) {
          this.toast.info(`${result.processed} cerradas; ${result.skipped} ya estaban revisadas.`);
        } else {
          this.toast.success(`${result.processed} ${result.processed === 1 ? 'denuncia cerrada'
            : 'denuncias cerradas'}.`);
        }
      },
      error: (error) => {
        this.bulkBusy.set(false);
        this.toast.error(problemMessage(error, 'No se pudo cerrar el lote de denuncias.'));
      },
    });
  }

  /* ---------- Ficha del autor ---------- */

  /** Quick member inspector on the overview tab. */
  readonly inspectorQuery = signal('');
  readonly inspector = signal<string | null>(null);
  readonly inspectorLoading = signal(false);
  readonly inspectorFailed = signal(false);

  /** Looks up a member dossier by username and keeps it in the shared cache. */
  inspectMember(): void {
    const username = this.inspectorQuery().trim();
    if (!username || this.inspectorLoading()) {
      return;
    }
    this.inspectorLoading.set(true);
    this.inspectorFailed.set(false);
    this.moderationApi.memberContext(username).subscribe({
      next: (context) => {
        this.contexts.update((current) => ({ ...current, [username]: context }));
        this.inspector.set(username);
        this.inspectorLoading.set(false);
      },
      error: () => {
        this.inspector.set(null);
        this.inspectorFailed.set(true);
        this.inspectorLoading.set(false);
      },
    });
  }

  /** Staff-only: possibly related accounts per dossier username, fetched on demand. */
  readonly related = signal<Record<string, RelatedAccount[]>>({});
  readonly relatedLoading = signal<string | null>(null);

  /** Loads the admin-only related-accounts hint for an open dossier. */
  loadRelated(username: string): void {
    if (!this.isAdmin() || this.related()[username] || this.relatedLoading() === username) {
      return;
    }
    this.relatedLoading.set(username);
    this.moderationApi.relatedAccounts(username).subscribe({
      next: (list) => {
        this.related.update((current) => ({ ...current, [username]: list }));
        this.relatedLoading.set(null);
      },
      error: () => {
        this.related.update((current) => ({ ...current, [username]: [] }));
        this.relatedLoading.set(null);
      },
    });
  }

  /** Short human-readable confidence hint for a related-account candidate. */
  relatedHint(candidate: RelatedAccount): string {
    if (candidate.sharesLastAddress) {
      return 'Posible cuenta relacionada · mismo último acceso';
    }
    const count = candidate.sharedAccesses ?? 0;
    return `Posible cuenta relacionada · ${count} ${count === 1 ? 'acceso compartido' : 'accesos compartidos'}`;
  }

  /** Opens the author dossier, fetching it the first time it is asked for. */
  toggleContext(username: string): void {
    if (this.openContext() === username) {
      this.openContext.set(null);
      return;
    }
    this.openContext.set(username);
    if (!this.contexts()[username]) {
      this.contextLoading.set(username);
      this.moderationApi.memberContext(username).subscribe({
        next: (context) => {
          this.contextLoading.set(null);
          this.contexts.update((current) => ({ ...current, [username]: context }));
        },
        error: () => {
          this.contextLoading.set(null);
          this.toast.error('No se pudo cargar la ficha de ' + username + '.');
        },
      });
    }
  }

  loadLog(): void {
    this.loading.set(true);
    this.moderationApi.moderationLog(this.logPage(), 15, this.logAction() || undefined,
      this.logModerator().trim() || undefined).subscribe({
      next: (page) => {
        this.log.set(page);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('No se pudo cargar el registro de auditoría.');
      },
    });
  }

  loadOverview(): void {
    this.overviewLoading.set(true);
    this.safetyApi.overview().subscribe({
      next: (counters) => this.safetyOpen.set(counters.open),
      error: () => undefined,
    });
    this.moderationApi.moderationOverview().subscribe({
      next: (snapshot) => {
        this.overview.set(snapshot);
        this.overviewFailed.set(false);
        this.overviewAt.set(new Date().toISOString());
        this.overviewLoading.set(false);
        // The badge of the navigation link reads the same figure: after a
        // verdict here it must drop at once, not at the next poll.
        if (snapshot) {
          this.notifications.moderationPending.set(snapshot.pending);
        }
      },
      error: () => {
        this.overviewLoading.set(false);
        // A refresh that fails keeps the last good counters on screen; only a
        // console with nothing to show yet enters the failed state with its
        // retry, instead of a toast and an empty dashboard.
        if (this.overview() === null) {
          this.overviewFailed.set(true);
        } else {
          this.toast.info('No se pudo actualizar el resumen de moderación.');
        }
      },
    });
  }

  loadBans(): void {
    this.loading.set(true);
    this.moderationApi.bans(this.banFilter(), this.banPage()).subscribe({
      next: (page) => {
        this.bans.set(page);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('No se pudo cargar la lista de sanciones.');
      },
    });
    this.loadRecentWarnings();
  }

  /**
   * The "latest warnings" panel under the sanctions. It needs its own
   * permission, so a refusal just leaves the panel out instead of nagging a
   * moderator who only handles bans.
   */
  loadRecentWarnings(): void {
    this.moderationApi.recentWarnings().subscribe({
      next: (warnings) => this.warnings.set(warnings),
      error: () => this.warnings.set([]),
    });
  }

  setBanFilter(filter: 'active' | 'history'): void {
    this.banFilter.set(filter);
    this.banPage.set(0);
    this.loadBans();
  }

  loadAppeals(): void {
    this.loading.set(true);
    this.moderationApi.appeals(this.appealFilter(), this.appealPage()).subscribe({
      next: (page) => {
        this.appeals.set(page);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('No se pudieron cargar las apelaciones.');
      },
    });
  }

  setAppealFilter(filter: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'ALL'): void {
    this.appealFilter.set(filter);
    this.appealPage.set(0);
    this.loadAppeals();
  }

  loadIsolations(): void {
    this.loading.set(true);
    this.moderationApi.allIsolations().subscribe({
      next: (list) => {
        this.isolations.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('No se pudieron cargar los aislamientos.');
      },
    });
  }

  goToReportPage(page: number): void {
    // Cambiar de página devuelve al principio del listado, como una recarga de foro.
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.reportPage.set(page);
    this.loadReports();
  }

  goToLogPage(page: number): void {
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.logPage.set(page);
    this.loadLog();
  }

  /** Applies the audit filters from the beginning. */
  applyLogFilters(): void {
    this.logPage.set(0);
    this.loadLog();
  }

  /** From a summary card straight to the audit trail, already filtered. */
  openLogFor(action: string): void {
    this.logAction.set(action);
    this.logModerator.set('');
    this.logPage.set(0);
    this.selectTab('log');
  }

  /** Clears the audit filters. */
  clearLogFilters(): void {
    this.logAction.set('');
    this.logModerator.set('');
    this.applyLogFilters();
  }

  goToBanPage(page: number): void {
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.banPage.set(page);
    this.loadBans();
  }

  goToAppealPage(page: number): void {
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.appealPage.set(page);
    this.loadAppeals();
  }

  note(reportId: number): string {
    return this.notes()[reportId] ?? '';
  }

  writeNote(reportId: number, value: string): void {
    this.notes.update((current) => ({ ...current, [reportId]: value }));
  }

  appealNote(appealId: number): string {
    return this.appealNotes()[appealId] ?? '';
  }

  writeAppealNote(appealId: number, value: string): void {
    this.appealNotes.update((current) => ({ ...current, [appealId]: value }));
  }

  assignee(appealId: number): string {
    return this.assignees()[appealId] ?? '';
  }

  writeAssignee(appealId: number, value: string): void {
    this.assignees.update((current) => ({ ...current, [appealId]: value }));
  }

  async resolve(report: Report): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Resolver denuncia',
      message: 'La denuncia de «' + report.threadTitle + '» se cerrará como contenido que rompió las normas.',
      confirmLabel: 'Resolver',
    });
    if (!ok) {
      return;
    }
    // Instant: the report leaves the queue now; the overview refreshes after.
    this.dropReport(report.id);
    this.moderationApi.resolveReport(report.id, this.note(report.id)).subscribe({
      next: () => this.loadOverview(),
      error: () => {
        this.loadReports();
        this.toast.error('No se pudo resolver la denuncia.');
      },
    });
  }

  /** Removes the reported message itself, after explicit confirmation. The
   * report stays open so the resolution can still be registered with a note. */
  async deleteReported(report: Report): Promise<void> {
    if (!report.postId || this.destroying() !== null) {
      return;
    }
    const ok = await this.confirm.confirm({
      title: 'Eliminar mensaje denunciado',
      message: 'El mensaje desaparecerá del hilo. La denuncia seguirá abierta para que puedas registrar su resolución.',
      confirmLabel: 'Eliminar mensaje',
      danger: true,
    });
    if (!ok) {
      return;
    }
    this.destroying.set(report.id);
    this.api.deletePost(report.postId).subscribe({
      next: () => {
        this.destroying.set(null);
        this.toast.success('Mensaje eliminado.');
        this.loadReports();
      },
      error: () => {
        this.destroying.set(null);
        this.toast.error('No se pudo eliminar el mensaje.');
      },
    });
  }

  async dismiss(report: Report): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Descartar denuncia',
      message: 'La denuncia de «' + report.threadTitle + '» se archivará sin sanción.',
      confirmLabel: 'Descartar',
    });
    if (!ok) {
      return;
    }
    // Instant: the report leaves the queue now; the overview refreshes after.
    this.dropReport(report.id);
    this.moderationApi.dismissReport(report.id, this.note(report.id)).subscribe({
      next: () => this.loadOverview(),
      error: () => {
        this.loadReports();
        this.toast.error('No se pudo descartar la denuncia.');
      },
    });
  }

  /* ---------- Sanciones ---------- */

  applyDuration(preset: (typeof this.durationPresets)[number]): void {
    this.banPermanent.set(false);
    this.banDays.set(preset.days);
    this.banHours.set(preset.hours);
    this.banMinutes.set(preset.minutes);
    this.banSeconds.set(preset.seconds);
  }

  openBanDialog(target = ''): void {
    this.banTarget.set(target);
    this.banReason.set('');
    this.banPermanent.set(true);
    this.banDays.set(0);
    this.banHours.set(0);
    this.banMinutes.set(0);
    this.banSeconds.set(0);
    this.banDialogOpen.set(true);
  }

  /**
   * A click on the shade around the dialog closes it; a click inside the
   * card bubbles up to the same element and is ignored, so nothing inside
   * needs to swallow events. Escape closes it too, from wherever the focus is.
   */
  dismissBanDialog(event: Event): void {
    if (event.target === event.currentTarget) {
      this.closeBanDialog();
    }
  }

  closeBanDialog(): void {
    this.banDialogOpen.set(false);
  }

  /** 0 = permanente; suma de d/h/m/s en segundos. */
  computedDurationSeconds(): number | null {
    if (this.banPermanent()) {
      return null;
    }
    const total = this.banDays() * 86_400 + this.banHours() * 3_600 + this.banMinutes() * 60 + this.banSeconds();
    return total > 0 ? total : null;
  }

  createBan(): void {
    const target = this.banTarget().trim();
    const reason = this.banReason().trim();
    if (!target || !reason) {
      this.toast.error('Indica el usuario y el motivo de la sanción.');
      return;
    }
    const duration = this.computedDurationSeconds();
    if (!this.banPermanent() && duration === null) {
      this.toast.error('Con duración limitada, indica días, horas, minutos o segundos.');
      return;
    }
    this.banning.set(true);
    this.moderationApi.banUser(target, reason, duration).subscribe({
      next: () => {
        this.banning.set(false);
        this.banDialogOpen.set(false);
        this.loadBans();
        this.loadOverview();
      },
      error: (error) => {
        this.banning.set(false);
        this.toast.error(error?.error?.message ?? 'No se pudo aplicar la sanción.');
      },
    });
  }

  async liftBan(ban: Ban): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Levantar sanción',
      message: '¿Levantar la sanción de ' + ban.username + '? Podrá participar de nuevo.',
      confirmLabel: 'Levantar',
    });
    if (!ok) {
      return;
    }
    this.moderationApi.liftBan(ban.id, 'Levantada desde el panel de sanciones').subscribe({
      next: () => {
        this.loadBans();
        this.loadOverview();
      },
      error: () => this.toast.error('No se pudo levantar la sanción.'),
    });
  }

  /** Live remaining seconds of a sanction, ticking with the console clock. */
  liveSeconds(ban: Ban): number {
    if (ban.remainingSeconds < 0) {
      return -1;
    }
    if (ban.liftedAt || ban.remainingSeconds === 0) {
      return 0;
    }
    if (ban.expiresAt) {
      return Math.max(0, Math.floor((new Date(ban.expiresAt).getTime() - this.now()) / 1000));
    }
    return ban.remainingSeconds;
  }

  remainingLabel(ban: Ban): string {
    if (ban.remainingSeconds < 0) {
      return 'Permanente';
    }
    if (ban.liftedAt) {
      return 'Levantada';
    }
    const seconds = this.liveSeconds(ban);
    const days = Math.floor(seconds / 86_400);
    const hours = Math.floor(seconds % 86_400 / 3_600);
    const minutes = Math.floor(seconds % 3_600 / 60);
    if (days > 0) {
      return days + 'd ' + hours + 'h';
    }
    if (hours > 0) {
      return hours + 'h ' + minutes + 'm';
    }
    return minutes + 'm ' + (seconds % 60) + 's';
  }

  /** Duration in «2d 5h 12m 43s» style, every unit present and live-ticking. */
  durationText(seconds: number): string {
    if (seconds <= 0) {
      return '0s';
    }
    const days = Math.floor(seconds / 86_400);
    const hours = Math.floor(seconds % 86_400 / 3_600);
    const minutes = Math.floor(seconds % 3_600 / 60);
    const rest = Math.floor(seconds % 60);
    if (days > 0) {
      return `${days}d ${hours}h ${minutes}m ${rest}s`;
    }
    if (hours > 0) {
      return `${hours}h ${minutes}m ${rest}s`;
    }
    if (minutes > 0) {
      return `${minutes}m ${rest}s`;
    }
    return `${rest}s`;
  }

  /** Duration of the sanction as it was issued. */
  originalDuration(ban: Ban): string {
    if (!ban.expiresAt || ban.remainingSeconds < 0) {
      return 'Permanente';
    }
    const span = Math.floor((new Date(ban.expiresAt).getTime() - new Date(ban.createdAt).getTime()) / 1000);
    return this.durationText(Math.max(0, span));
  }

  /** Share (0–100) of the sanction window already served, ticking live. */
  banProgress(ban: Ban): number {
    if (!ban.expiresAt || ban.remainingSeconds < 0) {
      return 100;
    }
    const start = new Date(ban.createdAt).getTime();
    const end = new Date(ban.expiresAt).getTime();
    if (end <= start) {
      return 100;
    }
    const served = Math.min(Math.max(this.now() - start, 0), end - start);
    return Math.round((served / (end - start)) * 1000) / 10;
  }

  /** Exact date with time (seconds included) for the sanction audit detail. */
  longDateTime(iso: string | null): string {
    if (!iso) {
      return '—';
    }
    return new Intl.DateTimeFormat('es-ES',
        { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
          second: '2-digit' }).format(new Date(iso));
  }

  /** Opens the detailed audit sheet of one sanction. */
  openBanDetail(ban: Ban): void {
    this.banDetail.set(ban);
  }

  /** Same shade rule as the sanction dialog. */
  dismissBanDetail(event: Event): void {
    if (event.target === event.currentTarget) {
      this.closeBanDetail();
    }
  }

  closeBanDetail(): void {
    this.banDetail.set(null);
  }

  /* ---------- Apelaciones ---------- */

  assignToMe(appeal: Appeal): void {
    this.moderationApi.assignAppeal(appeal.id, null).subscribe({
      next: () => {
        this.loadAppeals();
      },
      error: () => this.toast.error('No se pudo asignar la apelación.'),
    });
  }

  assignToWritten(appeal: Appeal): void {
    const assignee = this.assignee(appeal.id).trim();
    if (!assignee) {
      return;
    }
    this.moderationApi.assignAppeal(appeal.id, assignee).subscribe({
      next: () => {
        this.loadAppeals();
      },
      error: (error) => this.toast.error(error?.error?.message ?? 'No se pudo asignar la apelación.'),
    });
  }

  async resolveAppeal(appeal: Appeal, accept: boolean): Promise<void> {
    const ok = await this.confirm.confirm({
      title: accept ? 'Aceptar apelación' : 'Rechazar apelación',
      message: accept
        ? 'Se levantará la sanción de ' + appeal.username + ' y quedará registrada la decisión.'
        : 'La sanción de ' + appeal.username + ' seguirá en vigor.',
      confirmLabel: accept ? 'Aceptar' : 'Rechazar',
      danger: !accept,
    });
    if (!ok) {
      return;
    }
    this.moderationApi.resolveAppeal(appeal.id, accept, this.appealNote(appeal.id)).subscribe({
      next: () => {
        this.loadAppeals();
        this.loadOverview();
      },
      error: (error) => this.toast.error(error?.error?.message ?? 'No se pudo resolver la apelación.'),
    });
  }

  /* ---------- Aislamientos ---------- */

  createIsolation(): void {
    const user = this.isolationUser().trim();
    const target = this.isolationTarget().trim();
    if (!user || !target) {
      this.toast.error('Indica el miembro aislado y el perfil de destino.');
      return;
    }
    this.moderationApi.isolateUser(user, target, this.isolationReason().trim() || null).subscribe({
      next: () => {
        this.isolationUser.set('');
        this.isolationTarget.set('');
        this.isolationReason.set('');
        this.loadIsolations();
        this.loadOverview();
      },
      error: (error) => this.toast.error(error?.error?.message ?? 'No se pudo crear el aislamiento.'),
    });
  }

  async removeIsolation(isolation: Isolation): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Retirar aislamiento',
      message: isolation.username + ' volverá a poder interactuar con ' + isolation.targetUsername + '.',
      confirmLabel: 'Retirar',
    });
    if (!ok) {
      return;
    }
    this.moderationApi.liftIsolation(isolation.username, isolation.targetUsername).subscribe({
      next: () => {
        this.loadIsolations();
        this.loadOverview();
      },
      error: () => this.toast.error('No se pudo retirar el aislamiento.'),
    });
  }
}