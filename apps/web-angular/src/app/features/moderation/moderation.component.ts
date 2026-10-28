import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { reportCategory } from '../../shared/moderation-actions';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';
import { Appeal, Ban, BulkReportAction, Isolation, MemberContext, ModerationOverview, Page,
         RelatedAccount,
  QuarantinedPost, Report, ReportStatus, Warning } from
  '../../core/models/api.models';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { problemMessage } from '../../core/problem-detail';
import { SafetyApi } from '../../core/safety-api.service';
import { SafetyQueueComponent } from './safety-queue.component';
import { TeamActivityComponent } from './team-activity.component';
import { durationText, liveSeconds, remainingLabel } from './sanction-duration';
import { NewBanDialogComponent } from './new-ban-dialog.component';
import { BanDetailDialogComponent } from './ban-detail-dialog.component';
import { ModerationLogComponent } from './moderation-log.component';
import { NotificationStore } from '../../core/notification-store';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService, tk } from '../../core/i18n/i18n.service';
import { PageTitleStrategy } from '../../core/i18n/page-title.strategy';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { BanTab, MODERATION_TABS, revealCurrentSection, visibleTabs } from './moderation-navigation';

export { MODERATION_TABS, visibleTabs } from './moderation-navigation';

type QueueFilter = ReportStatus | 'ALL';
/**
 * Moderation command center: dashboard, report queue, ban book with timed
 * sanctions, appeals routed to the issuing moderator, profile isolation and
 * the audit trail.
 */
@Component({
  selector: 'app-moderation',
  standalone: true,
  imports: [BusyDirective, NgTemplateOutlet, FormsModule, RouterLink, BreadcrumbsComponent, PaginationComponent, LoadErrorComponent,
    RelativeTimePipe, AppIconComponent, AvatarComponent, MemberHoverDirective,
    SafetyQueueComponent, NewBanDialogComponent, BanDetailDialogComponent, TeamActivityComponent, ModerationLogComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './moderation.component.html',
  styleUrl: './moderation.component.scss',
})
export class ModerationComponent {
  private readonly i18n = inject(I18nService);
  private readonly pageTitle = inject(PageTitleStrategy);
  private readonly api = inject(ForumApi);
  private readonly moderationApi = inject(ModerationApi);
  private readonly toast = inject(FeedbackService);
  private readonly document = inject(DOCUMENT);

  /**
   * Después de resolver, descartar, levantar o retirar, la fila desaparece o se vuelve a pintar y el
   * botón que tenía el foco deja de existir: sin esto el foco caería a <body>. Respaldo: la pestaña activa.
   */
  private readonly rowFocus = new RowFocus('.console-side [aria-current="page"]', this.document);
  private readonly safetyApi = inject(SafetyApi);
  /** Open safety signals, for the badge of the tab. */
  readonly safetyOpen = signal(0);
  private readonly notifications = inject(NotificationStore);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  private readonly auth = inject(AuthStore);

  /** Confidential probes (related accounts) answer administrators only. */
  readonly isAdmin = computed(() => this.auth.isAdmin());

  /** The tabs this member may open; each carries its own icon, so the template stays free of conditionals. */
  readonly tabs = computed(() => visibleTabs((key) => this.auth.can(key)));
  /** Whether the «sanction» shortcuts of the other tabs lead anywhere. */
  readonly canSanction = computed(() => this.auth.can('moderation.bans'));
  readonly canAudit = computed(() => this.auth.can('moderation.audit'));
  readonly canWarnings = computed(() => this.auth.can('moderation.warnings'));
  /** Removing a reported message follows `moderation.posts` since B-74 (`PostService` asks the same key). */
  readonly canDeleteContent = computed(() => this.auth.canModerateContent());

  readonly activeTab = signal<BanTab>('overview');
  /** Lists whose last load failed (network, server): the tab shows «Reintentar» instead of staying blank. */
  readonly failed = signal<Readonly<Record<string, boolean>>>({});

  /** Anti-spam quarantine queue (first posts of new accounts). */
  readonly quarantine = signal<QuarantinedPost[]>([]);
  readonly quarantineLoading = signal(false);
  readonly filters: QueueFilter[] = ['OPEN', 'RESOLVED', 'DISMISSED', 'ALL'];
  readonly appealFilters = ['PENDING', 'ACCEPTED', 'REJECTED', 'ALL'] as const;

  readonly filterLabels: Record<QueueFilter, string> = {
    OPEN: tk('Abiertas'),
    RESOLVED: tk('Resueltas'),
    DISMISSED: tk('Descartadas'),
    ALL: tk('Todas'),
  };

  readonly filter = signal<QueueFilter>('OPEN');
  readonly reports = signal<Page<Report> | null>(null);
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
  readonly warningLoading = signal(false);
  readonly warningFailed = signal(false);
  readonly loading = signal(true);
  readonly reportPage = signal(0);
  /** Action filter of the «Registro» tab; a summary card can preset it. */
  readonly logAction = signal('');
  readonly banPage = signal(0);
  readonly appealPage = signal(0);
  readonly notes = signal<Record<number, string>>({});
  readonly appealNotes = signal<Record<number, string>>({});
  readonly assignees = signal<Record<number, string>>({});

  /* Selección por lotes en la cola de denuncias */
  readonly selected = signal<ReadonlySet<number>>(new Set());
  readonly bulkNote = signal('');
  /** Bulk action in flight (`RESOLVE` or `DISMISS`), or null. */
  readonly bulkBusy = signal<BulkReportAction | null>(null);

  /* Reloj vivo de la consola: las cuentas atrás de las sanciones tic-tac. */
  protected readonly now = signal(Date.now());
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
  /** Username the «Nueva sanción» dialog starts with (a report's author, or blank). */
  readonly banTarget = signal('');

  /* Nuevo aislamiento */
  readonly isolationUser = signal('');
  readonly isolationTarget = signal('');
  readonly isolationReason = signal('');

  readonly reportCategory = reportCategory;

  /** Quarantined messages whose sensitive cover the reviewer lifted. */
  readonly revealedQuarantine = signal<ReadonlySet<number>>(new Set());
  readonly revealedReports = signal<ReadonlySet<number>>(new Set());

  toggleReportText(id: number): void {
    this.revealedReports.update((current) => {
      const next = new Set(current);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
  }

  isQuarantineCovered(item: QuarantinedPost): boolean {
    return item.sensitiveContent === true && !this.revealedQuarantine().has(item.postId);
  }

  revealQuarantine(item: QuarantinedPost): void {
    this.revealedQuarantine.update((current) => new Set(current).add(item.postId));
  }

  constructor() {
    this.injectorCleanup();
    // «Sanciones · Moderación — Serenity»: the open tab names the page (U-69).
    effect(() => {
      const tab = MODERATION_TABS.find((entry) => entry.id === this.activeTab());
      this.pageTitle.setSection(tab ? { label: tab.label } : null);
    });
    // Deep links and bell notifications may select a section beyond the visible
    // part of the horizontal mobile navigation. Only that strip should scroll.
    effect((onCleanup) => {
      this.activeTab(); this.overview(); this.safetyOpen(); this.tabs(); this.i18n.locale();
      const view = this.document.defaultView;
      const frame = view?.requestAnimationFrame(() =>
        revealCurrentSection(this.document.querySelector<HTMLElement>('.moderation-navigation')));
      onCleanup(() => { if (frame !== undefined) { view?.cancelAnimationFrame(frame); } });
    });
    // The dashboard reads the audit: a delegate without that key lands on
    // the first tab they hold instead of a 403 (B-72).
    if (this.auth.can('moderation.audit')) {
      this.loadOverview();
    } else if (this.auth.can('moderation.safety')) {
      this.safetyApi.overview().subscribe({ next: (c) => this.safetyOpen.set(c.open), error: () => undefined });
    }
    const route = inject(ActivatedRoute);
    const query = route.snapshot.queryParamMap;
    // `/moderacion?pestana=denuncias` opens that tab: the navigation badge,
    // a refresh and a link pasted to a colleague land on the queue, not on
    // the dashboard. A tab the member cannot open falls back to the landing.
    // Set directly, without `selectTab`: a navigation started while this page
    // is being activated supersedes the one that opened it, and when the URL
    // is the same it is skipped, so the original never ends (no NavigationEnd:
    // no title, no focus, no meta description) (U-69).
    const opening = this.resolveTab(query.get('pestana'));
    if (opening !== 'overview') {
      this.openTab(opening);
    }
    // `/moderacion?miembro=nombre` opens the dossier straight away: profiles
    // and the admin console link here instead of asking the staff to retype.
    const requested = query.get('miembro')?.trim();
    if (requested && this.canAudit()) {
      this.inspectorQuery.set(requested);
      this.inspectMember();
    }
    // The bell can target another queue while this console is already open.
    // Reflect query changes without starting a second navigation or bypassing permissions.
    route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const selected = this.resolveTab(params.get('pestana'));
      if (selected !== this.activeTab()) {
        this.openTab(selected);
      }
    });
    // Permissions may be refreshed while the page is open: stop showing a
    // section that is no longer allowed and switch to the first available one.
    effect(() => {
      const available = this.tabs();
      if (available.length && !available.some((entry) => entry.id === this.activeTab())) {
        untracked(() => this.openTab(available[0].id));
      }
    });
  }

  /** The warnings-only link also works for colleagues whose warnings live under sanctions. */
  private resolveTab(slug: string | null): BanTab {
    if (slug === 'avisos' && this.canWarnings() && this.canSanction()) { return 'bans'; }
    return this.tabs().find((entry) => entry.slug === slug)?.id ?? this.tabs()[0]?.id ?? 'overview';
  }

  private injectorCleanup(): void {
    inject(DestroyRef).onDestroy(() => clearInterval(this.ticker));
  }

  /** Counter shown next to a section in the side navigation; 0 hides it. */
  tabCount(tab: BanTab): number {
    const snapshot = this.overview();
    switch (tab) {
      case 'reports': return snapshot?.openReports ?? 0;
      case 'quarantine': return snapshot?.quarantined ?? 0;
      case 'appeals': return snapshot?.openAppeals ?? 0;
      case 'bans': return snapshot?.activeBans ?? 0;
      case 'safety': return this.safetyOpen();
      default: return 0;
    }
  }

  /** Queues wait for a verdict: a count there asks for attention, a count of sanctions does not. */
  isQueue(tab: BanTab): boolean {
    return tab === 'reports' || tab === 'quarantine' || tab === 'appeals' || tab === 'safety';
  }

  /** Whether a dashboard shortcut points to a section the member may actually open. */
  canOpen(tab: BanTab | null | undefined): boolean {
    return this.tabs().some((entry) => entry.id === tab);
  }

  /** Opens a tab from a click: the address bar follows (`?pestana=`). */
  selectTab(tab: BanTab): void {
    if (!this.canOpen(tab)) { return; }
    this.openTab(tab);
    const slug = MODERATION_TABS.find((entry) => entry.id === tab)?.slug ?? null;
    void this.router.navigate([], {
      queryParams: { pestana: tab === 'overview' ? null : slug },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private markFailed(list: string, failed: boolean): void {
    this.failed.update((current) => (current[list] === failed ? current : { ...current, [list]: failed }));
  }

  /** Shows a tab and loads what it lists; the address bar is not touched. */
  private openTab(tab: BanTab): void {
    this.activeTab.set(tab);
    if (tab === 'overview') {
      this.loadOverview();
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
    if (tab === 'warnings') {
      this.loadRecentWarnings();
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
  private reportRowIds(): string[] {
    return (this.reports()?.items ?? []).map((item) => 'report-' + item.id);
  }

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
    this.quarantineLoading.set(true);
    this.markFailed('quarantine', false);
    this.api.quarantineQueue().subscribe({
      next: (items) => { this.quarantine.set(items); this.quarantineLoading.set(false); },
      error: (error) => {
        this.quarantineLoading.set(false);
        this.markFailed('quarantine', true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar la cola de cuarentena.')));
      },
    });
  }

  /** Publishes a quarantined message: the author did pass the review. */
  approveQuarantine(postId: number): void {
    this.api.approveQuarantined(postId).subscribe({
      next: () => {
        this.rowFocus.remember(this.quarantine().map((item) => 'quarantine-' + item.postId), 'quarantine-' + postId);
        this.quarantine.update((items) => items.filter((item) => item.postId !== postId));
        this.loadQuarantine();
        this.loadOverview();
        this.toast.success(this.i18n.t('Mensaje aprobado y publicado.'));
        this.rowFocus.settle();
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo aprobar el mensaje.'))),
    });
  }

  /** Rejects a quarantined message: removed, and the author is notified. */
  async rejectQuarantine(postId: number): Promise<void> {
    const ok = await this.confirm.confirm({
      title: this.i18n.t('Rechazar mensaje'),
      message: this.i18n.t('El mensaje se eliminará y su autor recibirá un aviso del equipo. Esta acción no se puede deshacer.'),
      confirmLabel: this.i18n.t('Rechazar mensaje'),
      danger: true,
    });
    if (!ok) {
      return;
    }
    this.api.rejectQuarantined(postId).subscribe({
      next: () => {
        this.rowFocus.remember(this.quarantine().map((item) => 'quarantine-' + item.postId), 'quarantine-' + postId);
        this.quarantine.update((items) => items.filter((item) => item.postId !== postId));
        this.loadQuarantine();
        this.loadOverview();
        this.toast.success(this.i18n.t('Mensaje rechazado.'));
        this.rowFocus.settle();
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo rechazar el mensaje.'))),
    });
  }

  loadReports(): void {
    this.loading.set(true);
    this.markFailed('reports', false);
    // A new page or filter means a new queue: nothing stays selected.
    this.clearSelection();
    this.moderationApi.reports(this.filter(), this.reportPage()).subscribe({
      next: (page) => {
        this.reports.set(page);
        this.loading.set(false);
        this.rowFocus.settle();
      },
      error: (error) => {
        this.loading.set(false);
        this.markFailed('reports', true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudieron cargar los reportes.')));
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
      this.toast.error(this.i18n.t('Selecciona al menos una denuncia.'));
      return;
    }
    const resolve = action === 'RESOLVE';
    const ok = await this.confirm.confirm({
      title: resolve ? this.i18n.t('Resolver en lote') : this.i18n.t('Descartar en lote'),
      message: (ids.length === 1 ? this.i18n.t('1 denuncia se cerrará como') : this.i18n.t('{n} denuncias se cerrarán como', { n: ids.length }))
        + ' ' + (resolve ? this.i18n.t('contenido que rompió las normas.') : this.i18n.t('archivadas sin sanción.')),
      confirmLabel: resolve ? this.i18n.t('Resolver') : this.i18n.t('Descartar'),
    });
    if (!ok) {
      return;
    }
    this.bulkBusy.set(action);
    this.moderationApi.bulkReports(ids, action, this.bulkNote().trim() || undefined).subscribe({
      next: (result) => {
        this.bulkBusy.set(null);
        this.clearSelection();
        this.rowFocus.rememberFallback();
        this.loadReports();
        this.loadOverview();
        if (result.skipped > 0) {
          this.toast.info(this.i18n.t('{n} cerradas; {skipped} ya estaban revisadas.', { n: result.processed, skipped: result.skipped }));
        } else {
          this.toast.success(result.processed === 1 ? this.i18n.t('1 denuncia cerrada.')
            : this.i18n.t('{n} denuncias cerradas.', { n: result.processed }));
        }
      },
      error: (error) => {
        this.bulkBusy.set(null);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cerrar el lote de denuncias.')));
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
    if (!this.canAudit() || !username || this.inspectorLoading()) {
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
  readonly relatedFailed = signal<Record<string, boolean>>({});

  /** Loads the admin-only related-accounts hint for an open dossier. */
  loadRelated(username: string): void {
    if (!this.isAdmin() || this.related()[username] || this.relatedLoading() === username) {
      return;
    }
    this.relatedLoading.set(username);
    this.relatedFailed.update((current) => ({ ...current, [username]: false }));
    this.moderationApi.relatedAccounts(username).subscribe({
      next: (list) => {
        this.related.update((current) => ({ ...current, [username]: list }));
        if (this.relatedLoading() === username) { this.relatedLoading.set(null); }
      },
      error: () => {
        this.relatedFailed.update((current) => ({ ...current, [username]: true }));
        if (this.relatedLoading() === username) { this.relatedLoading.set(null); }
      },
    });
  }

  /** Short human-readable confidence hint for a related-account candidate. */
  relatedHint(candidate: RelatedAccount): string {
    if (candidate.sharesLastAddress) {
      return this.i18n.t('Posible cuenta relacionada · mismo último acceso');
    }
    const count = candidate.sharedAccesses ?? 0;
    return count === 1 ? this.i18n.t('Posible cuenta relacionada · 1 acceso compartido')
      : this.i18n.t('Posible cuenta relacionada · {n} accesos compartidos', { n: count });
  }

  /** Opens the author dossier, fetching it the first time it is asked for. */
  toggleContext(username: string, location = username): void {
    if (!this.canAudit()) { return; }
    if (this.openContext() === location) {
      this.openContext.set(null);
      return;
    }
    this.openContext.set(location);
    if (!this.contexts()[username] && this.contextLoading() !== username) {
      this.contextLoading.set(username);
      this.moderationApi.memberContext(username).subscribe({
        next: (context) => {
          if (this.contextLoading() === username) { this.contextLoading.set(null); }
          this.contexts.update((current) => ({ ...current, [username]: context }));
        },
        error: (error) => {
          if (this.contextLoading() === username) { this.contextLoading.set(null); }
          this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar la ficha de {name}.', { name: username })));
        },
      });
    }
  }

  loadOverview(): void {
    if (!this.canAudit()) { return; }
    this.overviewLoading.set(true);
    if (this.auth.can('moderation.safety')) {
      this.safetyApi.overview().subscribe({
        next: (counters) => this.safetyOpen.set(counters.open),
        error: () => undefined,
      });
    }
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
          this.notifications.moderationQueues.set({
            reports: snapshot.openReports, quarantined: snapshot.quarantined, appeals: snapshot.openAppeals,
          });
          this.notifications.moderationQueuesLoaded.set(true);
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
          this.toast.info(this.i18n.t('No se pudo actualizar el resumen de moderación.'));
        }
      },
    });
  }

  loadBans(): void {
    this.loading.set(true);
    this.markFailed('bans', false);
    this.moderationApi.bans(this.banFilter(), this.banPage()).subscribe({
      next: (page) => {
        this.bans.set(page);
        this.loading.set(false);
        this.rowFocus.settle();
      },
      error: (error) => {
        this.loading.set(false);
        this.markFailed('bans', true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar la lista de sanciones.')));
      },
    });
    this.loadRecentWarnings();
  }

  /**
   * The "latest warnings" panel under the sanctions. It needs its own
   * permission: do not make a request that would record a refusal when the
   * moderator only handles bans.
   */
  loadRecentWarnings(): void {
    if (!this.canWarnings()) { this.warnings.set([]); return; }
    this.warningLoading.set(true);
    this.warningFailed.set(false);
    this.moderationApi.recentWarnings().subscribe({
      next: (warnings) => { this.warnings.set(warnings); this.warningLoading.set(false); },
      error: () => { this.warnings.set([]); this.warningLoading.set(false); this.warningFailed.set(true); },
    });
  }

  setBanFilter(filter: 'active' | 'history'): void {
    this.banFilter.set(filter);
    this.banPage.set(0);
    this.loadBans();
  }

  loadAppeals(): void {
    this.loading.set(true);
    this.markFailed('appeals', false);
    this.moderationApi.appeals(this.appealFilter(), this.appealPage()).subscribe({
      next: (page) => {
        this.appeals.set(page);
        this.loading.set(false);
        this.rowFocus.settle();
      },
      error: (error) => {
        this.loading.set(false);
        this.markFailed('appeals', true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudieron cargar las apelaciones.')));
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
    this.markFailed('isolations', false);
    this.moderationApi.allIsolations().subscribe({
      next: (list) => {
        this.isolations.set(list);
        this.loading.set(false);
        this.rowFocus.settle();
      },
      error: (error) => {
        this.loading.set(false);
        this.markFailed('isolations', true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudieron cargar los aislamientos.')));
      },
    });
  }

  goToReportPage(page: number): void {
    // Cambiar de página devuelve al principio del listado, como una recarga de foro.
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.reportPage.set(page);
    this.loadReports();
  }

  /** From a summary card straight to the audit trail, already filtered. */
  openLogFor(action: string): void {
    if (!this.canOpen('log')) { return; }
    this.logAction.set(action);
    this.selectTab('log');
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
      title: this.i18n.t('Resolver denuncia'),
      message: this.i18n.t('La denuncia de «{title}» se cerrará como contenido que rompió las normas.', { title: report.threadTitle }),
      confirmLabel: this.i18n.t('Resolver'),
    });
    if (!ok) {
      return;
    }
    // Instant: the report leaves the queue now; the overview refreshes after.
    this.rowFocus.remember(this.reportRowIds(), 'report-' + report.id);
    this.dropReport(report.id);
    this.toast.success(this.i18n.t('Denuncia resuelta.'));
    this.rowFocus.settle();
    this.moderationApi.resolveReport(report.id, this.note(report.id)).subscribe({
      next: () => this.loadOverview(),
      error: (error) => {
        this.loadReports();
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo resolver la denuncia.')));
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
      title: this.i18n.t('Eliminar mensaje denunciado'),
      message: this.i18n.t('El mensaje desaparecerá del hilo. La denuncia seguirá abierta para que puedas registrar su resolución.'),
      confirmLabel: this.i18n.t('Eliminar mensaje'),
      danger: true,
    });
    if (!ok) {
      return;
    }
    this.destroying.set(report.id);
    this.api.deletePost(report.postId).subscribe({
      next: () => {
        this.destroying.set(null);
        this.toast.success(this.i18n.t('Mensaje eliminado.'));
        this.loadReports();
      },
      error: (error) => {
        this.destroying.set(null);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo eliminar el mensaje.')));
      },
    });
  }

  async dismiss(report: Report): Promise<void> {
    const ok = await this.confirm.confirm({
      title: this.i18n.t('Descartar denuncia'),
      message: this.i18n.t('La denuncia de «{title}» se archivará sin sanción.', { title: report.threadTitle }),
      confirmLabel: this.i18n.t('Descartar'),
    });
    if (!ok) {
      return;
    }
    // Instant: the report leaves the queue now; the overview refreshes after.
    this.rowFocus.remember(this.reportRowIds(), 'report-' + report.id);
    this.dropReport(report.id);
    this.toast.success(this.i18n.t('Denuncia descartada.'));
    this.rowFocus.settle();
    this.moderationApi.dismissReport(report.id, this.note(report.id)).subscribe({
      next: () => this.loadOverview(),
      error: (error) => {
        this.loadReports();
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo descartar la denuncia.')));
      },
    });
  }

  /* ---------- Sanciones ---------- */

  openBanDialog(target = ''): void {
    this.banTarget.set(target);
    this.banDialogOpen.set(true);
  }

  closeBanDialog(): void {
    this.banDialogOpen.set(false);
  }

  /** The dialog applied the sanction: the list and the counters are stale. */
  onBanCreated(): void {
    this.banDialogOpen.set(false);
    this.loadBans();
    this.loadOverview();
  }

  /** Table columns, ticking with the console clock (`sanction-duration.ts`). */
  liveSeconds(ban: Ban): number {
    return liveSeconds(ban, this.now());
  }

  remainingLabel(ban: Ban): string {
    return remainingLabel(ban, this.now());
  }

  readonly durationText = durationText;

  async liftBan(ban: Ban): Promise<void> {
    const ok = await this.confirm.confirm({
      title: this.i18n.t('Levantar sanción'),
      message: this.i18n.t('¿Levantar la sanción de {name}? Podrá participar de nuevo.', { name: ban.username }),
      confirmLabel: this.i18n.t('Levantar'),
    });
    if (!ok) {
      return;
    }
    this.moderationApi.liftBan(ban.id, 'Levantada desde el panel de sanciones').subscribe({
      next: () => {
        this.rowFocus.remember((this.bans()?.items ?? []).map((item) => 'ban-' + item.id), 'ban-' + ban.id);
        this.toast.success(this.i18n.t('Sanción levantada.'));
        this.loadBans();
        this.loadOverview();
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo levantar la sanción.'))),
    });
  }

  /** Opens the detailed audit sheet of one sanction. */
  openBanDetail(ban: Ban): void {
    this.banDetail.set(ban);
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
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo asignar la apelación.'))),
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
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo asignar la apelación.'))),
    });
  }

  async resolveAppeal(appeal: Appeal, accept: boolean): Promise<void> {
    const ok = await this.confirm.confirm({
      title: accept ? this.i18n.t('Aceptar apelación') : this.i18n.t('Rechazar apelación'),
      message: accept
        ? this.i18n.t('Se levantará la sanción de {name} y quedará registrada la decisión.', { name: appeal.username })
        : this.i18n.t('La sanción de {name} seguirá en vigor.', { name: appeal.username }),
      confirmLabel: accept ? this.i18n.t('Aceptar') : this.i18n.t('Rechazar'),
      danger: !accept,
    });
    if (!ok) {
      return;
    }
    this.moderationApi.resolveAppeal(appeal.id, accept, this.appealNote(appeal.id)).subscribe({
      next: () => {
        this.rowFocus.remember((this.appeals()?.items ?? []).map((item) => 'appeal-' + item.id), 'appeal-' + appeal.id);
        this.toast.success(accept ? this.i18n.t('Apelación aceptada: sanción levantada.') : this.i18n.t('Apelación rechazada.'));
        this.loadAppeals();
        this.loadOverview();
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo resolver la apelación.'))),
    });
  }

  /* ---------- Aislamientos ---------- */

  createIsolation(): void {
    const user = this.isolationUser().trim();
    const target = this.isolationTarget().trim();
    if (!user || !target) {
      this.toast.error(this.i18n.t('Indica el miembro aislado y el perfil de destino.'));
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
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo crear el aislamiento.'))),
    });
  }

  async removeIsolation(isolation: Isolation): Promise<void> {
    const ok = await this.confirm.confirm({
      title: this.i18n.t('Retirar aislamiento'),
      message: this.i18n.t('{name} volverá a poder interactuar con {target}.', { name: isolation.username, target: isolation.targetUsername }),
      confirmLabel: this.i18n.t('Retirar'),
    });
    if (!ok) {
      return;
    }
    this.moderationApi.liftIsolation(isolation.username, isolation.targetUsername).subscribe({
      next: () => {
        this.rowFocus.remember((this.isolations() ?? []).map((item) => 'isolation-' + item.id), 'isolation-' + isolation.id);
        this.toast.success(this.i18n.t('Aislamiento retirado.'));
        this.loadIsolations();
        this.loadOverview();
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo retirar el aislamiento.'))),
    });
  }
}