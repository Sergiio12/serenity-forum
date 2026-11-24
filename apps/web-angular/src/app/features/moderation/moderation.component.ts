import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, HostListener, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { reportCategory } from '../../shared/moderation-actions';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import { hasEscapeLayer } from '../../shared/focus-on-show/escape-layer';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';
import { Appeal, Ban, BulkReportAction, Isolation, RelatedAccount,
  QuarantinedPost, Report } from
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
import { moderationSession } from './moderation-session';
import { SafetyReviewCoordinator } from './safety-review-coordinator';
import { TeamActivityComponent } from './team-activity.component';
import { durationText, isExpired, liveSeconds, remainingLabel } from './sanction-duration';
import { NewBanDialogComponent, NewBanSubmission } from './new-ban-dialog.component';
import { BanDetailDialogComponent } from './ban-detail-dialog.component';
import { ModerationLogComponent } from './moderation-log.component';
import { NotificationStore } from '../../core/notification-store';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { PageTitleStrategy } from '../../core/i18n/page-title.strategy';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { QuarantineActions, quarantineKey } from './quarantine-actions';
import { AppealActions, appealKey } from './appeal-actions';
import { SanctionActions, sanctionKey } from './sanction-actions';
import { IsolationActions, isolationKey } from './isolation-actions';
import { BanTab, MODERATION_TABS, isQueue, revealCurrentSection, tabCount, visibleTabs } from './moderation-navigation';
import { QueueFilter, REPORT_FILTERS, REPORT_FILTER_LABELS } from './report-queue';
import { MemberDossiers } from './member-dossiers';
import { ModerationQueueSession, QueueActionAccess, QueueKey } from './moderation-queue-session';
import { ReportActions } from './report-actions';
import { ReportBatchPositionDirective } from './report-batch-position.directive';
import { ModerationOperations } from './moderation-operations';
import { ModerationOverviewReads } from './moderation-overview';
import { queueRecoveryPage } from './queue-page';
import { QueuePageStatusComponent } from './queue-page-status.component';

export { MODERATION_TABS, visibleTabs } from './moderation-navigation';
/**
 * Moderation command center: dashboard, report queue, ban book with timed
 * sanctions, appeals routed to the issuing moderator, profile isolation and
 * the audit trail.
 */
@Component({
  selector: 'app-moderation',
  standalone: true,
  imports: [BusyDirective, ReportBatchPositionDirective, NgTemplateOutlet, FormsModule, RouterLink, BreadcrumbsComponent, PaginationComponent, LoadErrorComponent,
    RelativeTimePipe, AppIconComponent, AvatarComponent, MemberHoverDirective,
    SafetyQueueComponent, NewBanDialogComponent, BanDetailDialogComponent, TeamActivityComponent, ModerationLogComponent,
    QueuePageStatusComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './moderation.component.html',
  styleUrls: ['./moderation-console.scss', './moderation.component.scss'],
})
export class ModerationComponent {
  private readonly i18n = inject(I18nService);
  private readonly pageTitle = inject(PageTitleStrategy);
  private readonly api = inject(ForumApi);
  private readonly moderationApi = inject(ModerationApi);
  private readonly toast = inject(FeedbackService);
  private readonly document = inject(DOCUMENT);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly requests = new LatestRequests(this.destroyRef);
  private readonly operations = inject(ModerationOperations);
  readonly queueActions = this.operations.pending;
  readonly sanctionCreating = computed(() => this.queueActions.busy('sanction:create'));
  readonly quarantineKey = quarantineKey;
  readonly appealKey = appealKey;
  readonly sanctionKey = sanctionKey;
  readonly isolationKey = isolationKey;

  /** When the last row vanishes, stay in the queue; other sections fall back to their navigation. */
  private readonly rowFocus = new RowFocus(() => {
    const tab = this.activeTab();
    return tab === 'reports' || tab === 'bans' || tab === 'appeals'
      ? `#moderation-${tab}-title` : '.console-side [aria-current="page"]';
  }, this.document, true);
  private readonly safetyApi = inject(SafetyApi);
  private readonly safetyReviews = inject(SafetyReviewCoordinator);
  private readonly notifications = inject(NotificationStore);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  private readonly auth = inject(AuthStore);
  private readonly queueSession = ModerationQueueSession.forAuth(this.requests, this.destroyRef, this.auth);
  private readonly queueVersion = this.queueSession.versions;

  /** Confidential probes (related accounts) answer administrators only. */
  readonly isAdmin = computed(() => this.auth.isAdmin());

  /** The tabs this member may open; each carries its own icon, so the template stays free of conditionals. */
  readonly tabs = computed(() => visibleTabs((key) => this.auth.can(key)));
  /** Whether the «sanction» shortcuts of the other tabs lead anywhere. */
  readonly canSanction = computed(() => this.auth.can('moderation.bans'));
  readonly canAudit = computed(() => this.auth.can('moderation.audit'));
  private logScope = moderationSession(this.auth);
  private logHadAudit = this.auth.can('moderation.audit');
  readonly canWarnings = computed(() => this.auth.can('moderation.warnings'));
  private readonly dossiers = new MemberDossiers(
    this.moderationApi, this.destroyRef, () => this.canAudit(), () => this.isAdmin(),
    () => moderationSession(this.auth),
  );
  /** Removing a reported message follows `moderation.posts` since B-74 (`PostService` asks the same key). */
  readonly canDeleteContent = computed(() => this.auth.canModerateContent());

  readonly activeTab = signal<BanTab>('overview');
  private readonly overviewReads = new ModerationOverviewReads(
    this.moderationApi, this.safetyApi, this.notifications, this.requests,
    () => this.canAudit(), () => this.auth.can('moderation.safety'), () => moderationSession(this.auth),
    () => this.toast.info(this.i18n.t('No se pudo actualizar el resumen de moderación.')),
  );
  readonly overview = this.overviewReads.overview;
  readonly overviewFailed = this.overviewReads.failed;
  readonly overviewAt = this.overviewReads.at;
  readonly overviewLoading = this.overviewReads.loading;
  readonly safetyOpen = this.overviewReads.safetyOpen;
  /** Queue figures share the latest ordered snapshot with the shell and staff bar. */
  readonly overviewForView = computed(() => {
    const snapshot = this.overview();
    if (!snapshot || !this.overviewReads.canShow()) { return null; }
    if (!this.notifications.moderationQueuesLoaded()) { return snapshot; }
    const queues = this.notifications.moderationQueues();
    return { ...snapshot, pending: this.notifications.moderationPending(),
      openReports: queues.reports, quarantined: queues.quarantined, openAppeals: queues.appeals };
  });
  private readonly teamActivity = viewChild(TeamActivityComponent);
  readonly dashboardLoading = computed(() => this.overviewLoading() || (this.teamActivity()?.loading() ?? false));
  private readonly overviewFocus = new RowFocus('.refresh-overview', this.document);
  /** Each read and draft belongs to the account and permission that opened it. */
  readonly failed = this.queueSession.failed;
  private readonly queueLoading = this.queueSession.loading;
  readonly loading = computed(() => this.queueLoading()[this.activeTab()] ?? false);
  readonly quarantine = this.queueSession.quarantine;
  readonly quarantineLoading = computed(() => this.queueLoading()['quarantine'] ?? false);
  readonly filters = REPORT_FILTERS;
  readonly appealFilters = ['PENDING', 'ACCEPTED', 'REJECTED', 'ALL'] as const;
  readonly filterLabels = REPORT_FILTER_LABELS;
  readonly filter = this.queueSession.filter;
  readonly reports = this.queueSession.reports;
  readonly bans = this.queueSession.bans;
  readonly banFilter = this.queueSession.banFilter;
  readonly appeals = this.queueSession.appeals;
  readonly appealFilter = this.queueSession.appealFilter;
  readonly isolations = this.queueSession.isolations;
  readonly warnings = this.queueSession.warnings;
  readonly warningLoading = this.queueSession.warningLoading;
  readonly warningFailed = this.queueSession.warningFailed;
  readonly reportPage = this.queueSession.reportPage;
  /** Action filter of the «Registro» tab; a summary card can preset it. */
  readonly logAction = signal('');
  readonly banPage = this.queueSession.banPage;
  readonly appealPage = this.queueSession.appealPage;
  readonly notes = this.queueSession.notes;
  readonly appealNotes = this.queueSession.appealNotes;
  readonly assignees = this.queueSession.assignees;

  /* Selección por lotes en la cola de denuncias */
  readonly selected = this.queueSession.selected;
  readonly bulkNote = this.queueSession.bulkNote;
  private lastReportPick: number | null = null;
  private readonly reportActions = new ReportActions({
    api: this.api, moderation: this.moderationApi, confirm: this.confirm, toast: this.toast, i18n: this.i18n,
    destroy: this.destroyRef, document: this.document, focus: this.rowFocus, session: this.queueSession, operations: this.operations,
    active: () => this.activeTab() === 'reports', canOpen: () => this.canOpen('reports'),
    canDelete: () => this.canDeleteContent(), version: () => this.queueVersion.reports ?? 0,
    filter: this.filter, page: this.reportPage, reports: this.reports, loading: this.queueLoading, failed: this.failed,
    notes: this.notes, selected: this.selected, bulkNote: this.bulkNote, clearSelection: () => this.clearSelection(),
    loadReports: (preserveSelection = false) => this.loadReports(false, preserveSelection), loadOverview: () => this.loadOverview(),
  });
  readonly bulkBusy = this.reportActions.bulkBusy;
  readonly reportDecisions = this.reportActions.decisions;
  readonly anyReportDecision = this.reportActions.anyDecision;
  readonly destroying = this.reportActions.destroying;
  readonly bulkBlocked = computed(() => this.loading() || !!this.failed()['reports'] || this.anyReportDecision()
    || (this.destroying() !== null && this.selected().has(this.destroying()!)));

  /* Reloj vivo de la consola: las cuentas atrás de las sanciones tic-tac. */
  protected readonly now = signal(Date.now());
  private readonly ticker = setInterval(() => this.now.set(Date.now()), 1000);

  /* Ficha detallada de una sanción */
  readonly banDetail = this.queueSession.banDetail;

  /* Fichas bajo demanda; las lecturas y la caché pertenecen a esta sesión. */
  readonly contexts = this.dossiers.contexts;
  readonly openContext = this.dossiers.openContext;
  readonly contextLoading = this.dossiers.contextLoading;
  readonly contextFailed = this.dossiers.contextFailed;

  /* Nueva sanción (diálogo) */
  readonly banDialogOpen = this.queueSession.banDialogOpen;
  readonly banTarget = this.queueSession.banTarget;
  readonly banDraft = this.queueSession.banDraft;

  /* Nuevo aislamiento */
  readonly isolationUser = this.queueSession.isolationUser;
  readonly isolationTarget = this.queueSession.isolationTarget;
  readonly isolationReason = this.queueSession.isolationReason;

  readonly reportCategory = reportCategory;

  /** Quarantined messages whose sensitive cover the reviewer lifted. */
  readonly revealedQuarantine = this.queueSession.revealedQuarantine;
  readonly revealedReports = this.queueSession.revealedReports;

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
    this.operations.changed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((key) => this.revalidateQueue(key));
    // A review can finish after its tab was closed; keep the independent
    // safety badge current without reviving the destroyed queue.
    this.safetyReviews.results.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ reviewed, stale }) => {
      if ((reviewed || stale) && this.activeTab() !== 'safety' && this.auth.can('moderation.safety')) {
        this.overviewReads.loadSafety();
      }
    });
    // «Sanciones · Moderación — Serenity»: the open tab names the page (U-69).
    effect(() => {
      const tab = MODERATION_TABS.find((entry) => entry.id === this.activeTab());
      this.pageTitle.setSection(tab ? { label: tab.label } : null);
    });
    // A permission or account change invalidates every sensitive in-memory read.
    effect(() => {
      const scope = moderationSession(this.auth);
      const audit = this.canAudit();
      this.auth.can('moderation.safety');
      this.auth.can('moderation.reports'); this.auth.can('moderation.bans');
      this.auth.can('moderation.warnings'); this.auth.can('moderation.isolation'); this.canDeleteContent();
      this.isAdmin();
      untracked(() => {
        // The log child can be removed by the permission gate before its own
        // cleanup runs. Do not reopen a previous account's preset afterward.
        if (scope !== this.logScope || (this.logHadAudit && !audit)) { this.logAction.set(''); }
        this.logScope = scope;
        this.logHadAudit = audit;
        this.dossiers.reconcileAccess();
        this.overviewReads.reconcile();
        const changed = this.queueSession.reconcile();
        if (changed.length) {
          this.rowFocus.cancel();
          const active = this.activeTab();
          if (changed.includes(active as QueueKey) && this.canShowQueue(active)) { this.openTab(active); }
          else if (active === 'bans' && changed.includes('warnings') && this.canShowQueue('warnings')) { this.loadRecentWarnings(); }
        }
      });
    });
    // Deep links and bell notifications may select a section beyond the visible
    // part of the horizontal mobile navigation. Only that strip should scroll.
    effect((onCleanup) => {
      this.activeTab(); this.overviewForView(); this.safetyOpen(); this.tabs(); this.i18n.locale();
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
      this.overviewReads.loadSafety();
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
        // Keep the URL in step with the automatic fallback. Otherwise a
        // later click on the original section can be a same-URL navigation
        // that the router skips, leaving the wrong panel open.
        untracked(() => this.selectTab(available[0].id));
      }
    });
  }

  /** The warnings-only link also works for colleagues whose warnings live under sanctions. */
  private resolveTab(slug: string | null): BanTab {
    if (slug === 'avisos' && this.canWarnings() && this.canSanction()) { return 'bans'; }
    return this.tabs().find((entry) => entry.slug === slug)?.id ?? this.tabs()[0]?.id ?? 'overview';
  }

  private injectorCleanup(): void {
    inject(DestroyRef).onDestroy(() => { clearInterval(this.ticker); this.overviewFocus.cancel(); });
  }

  tabCount(tab: BanTab): number {
    return tabCount(tab, this.overviewForView(),
      this.overviewReads.canShowSafety() ? this.safetyOpen() : 0);
  }
  readonly isQueue = isQueue;

  /** Whether a dashboard shortcut points to a section the member may actually open. */
  canOpen(tab: BanTab | null | undefined): boolean {
    return this.tabs().some((entry) => entry.id === tab);
  }

  /** Guard the view itself as well as its reads: effects run after signals change. */
  canShowQueue(tab: BanTab): boolean {
    if (tab === 'reports' || tab === 'quarantine' || tab === 'bans' || tab === 'appeals'
        || tab === 'isolations' || tab === 'warnings') { return this.queueSession.canShow(tab); }
    return true;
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

  /** Only the newest, still-authorized read of each queue can paint results or errors. */
  private loadQueue<T>(list: QueueKey, source: () => Observable<T>, apply: (result: T) => void,
    errorMessage: string, retry = false): void {
    const scope = this.queueSession.capture(list);
    if (!scope || (retry && this.queueLoading()[list])) { return; }
    const version = this.queueVersion[list] = (this.queueVersion[list] ?? 0) + 1;
    this.queueLoading.update((current) => ({ ...current, [list]: true }));
    if (!retry) { this.markFailed(list, false); }
    this.requests.run('queue:' + list, source(), {
      next: (result) => {
        if (!this.queueSession.current(list, scope)) { return; }
        this.queueLoading.update((current) => ({ ...current, [list]: false }));
        apply(result);
        // An out-of-range page can start another read, even one that finishes
        // synchronously. Only the final read may clear the error or settle focus.
        if (this.queueVersion[list] !== version) { return; }
        this.markFailed(list, false);
        if (this.activeTab() === list) { this.rowFocus.settle(); }
      },
      error: (error) => {
        if (!this.queueSession.current(list, scope)) { return; }
        this.queueLoading.update((current) => ({ ...current, [list]: false }));
        this.markFailed(list, true);
        if (this.activeTab() === list) {
          this.rowFocus.settle();
          this.toast.error(problemMessage(error, errorMessage));
        }
      },
    });
  }

  /** A previous session's POST may have reached the server: reread, without adopting its response. */
  private revalidateQueue(list: QueueKey): void {
    if (!this.queueSession.canShow(list)) { return; }
    if (this.activeTab() === list) {
      if (list === 'reports') { this.loadReports(false, true); } else { this.openTab(list); }
    }
    this.loadOverview();
  }

  /** Shows a tab and loads what it lists; the address bar is not touched. */
  private openTab(tab: BanTab): void {
    if (this.activeTab() !== tab) { this.rowFocus.cancel(); }
    this.activeTab.set(tab);
    switch (tab) {
      case 'overview': this.loadOverview(); break;
      case 'reports': this.loadReports(); break;
      case 'quarantine': this.loadQuarantine(); break;
      case 'bans': this.loadBans(); break;
      case 'warnings': this.loadRecentWarnings(); break;
      case 'appeals': this.loadAppeals(); break;
      case 'isolations': this.loadIsolations(); break;
    }
  }

  setFilter(filter: QueueFilter): void {
    this.rowFocus.cancel();
    this.filter.set(filter);
    this.reportPage.set(0);
    this.loadReports();
  }

  loadQuarantine(retry = false): void {
    this.loadQueue('quarantine', () => this.api.quarantineQueue(), (items) => this.quarantine.set(items),
      this.i18n.t('No se pudo cargar la cola de cuarentena.'), retry);
  }

  private readonly quarantineActions = new QuarantineActions({
    api: this.api, confirm: this.confirm, toast: this.toast, i18n: this.i18n, pending: this.queueActions,
    access: new QueueActionAccess(this.queueSession, 'quarantine', this.operations.invalidate.bind(this.operations, 'quarantine')),
    visible: () => this.activeTab() === 'quarantine',
    version: () => this.queueVersion.quarantine ?? 0,
    canAct: (id) => this.activeTab() === 'quarantine' && this.canOpen('quarantine') && this.canShowQueue('quarantine') && !this.queueLoading()['quarantine']
      && !this.failed()['quarantine'] && this.quarantine().some((item) => item.postId === id),
    applied: (id) => {
      if (this.activeTab() === 'quarantine') {
        this.rowFocus.rememberIfWithin(this.quarantine().map((item) => 'quarantine-' + item.postId), 'quarantine-' + id);
      }
      this.quarantine.update((items) => items.filter((item) => item.postId !== id));
      this.loadQuarantine(); this.loadOverview();
    },
  });

  approveQuarantine(postId: number): void { this.quarantineActions.approve(postId); }
  async rejectQuarantine(postId: number): Promise<void> { await this.quarantineActions.reject(postId); }

  loadReports(retry = false, preserveSelection = false): void {
    if (!this.queueSession.canShow('reports') || (retry && this.queueLoading()['reports'])) { return; }
    if (!preserveSelection) { this.clearSelection(); }
    this.loadQueue('reports', () => this.moderationApi.reports(this.filter(), this.reportPage()), (page) => {
      // A batch or another moderator can empty the last page. Keep the
      // selection and retry state until the actual destination has arrived.
      const lastPage = queueRecoveryPage(page, this.reportPage());
      if (lastPage !== null) {
        this.reportPage.set(lastPage);
        this.loadReports(retry, preserveSelection);
        return;
      }
      this.reports.set(page);
      if (preserveSelection) {
        const open = new Set(page.items.filter((item) => item.status === 'OPEN').map((item) => item.id));
        this.selected.update((selected) => new Set([...selected].filter((id) => open.has(id))));
        if (!this.selected().size) { this.bulkNote.set(''); }
      }
    }, this.i18n.t('No se pudieron cargar los reportes.'), retry);
  }

  /* ---------- Selección y cierre por lotes ---------- */

  /** Reports of the current page that can still be closed. */
  selectableReports(): Report[] {
    if (this.queueLoading()['reports'] || this.failed()['reports']) { return []; }
    return (this.reports()?.items ?? []).filter((report) => report.status === 'OPEN');
  }

  isSelected(reportId: number): boolean {
    return this.selected().has(reportId);
  }

  /** All/part of the open reports on this page, including the native mixed state. */
  allSelected(): boolean {
    const selectable = this.selectableReports();
    return selectable.length > 0 && selectable.every((report) => this.selected().has(report.id));
  }

  partiallySelected(): boolean {
    const selectable = this.selectableReports();
    return selectable.some((report) => this.selected().has(report.id))
      && selectable.some((report) => !this.selected().has(report.id));
  }

  toggleSelect(reportId: number, checked: boolean): void {
    this.lastReportPick = checked ? reportId : null;
    this.selected.update((current) => {
      const next = new Set(current);
      if (checked) { next.add(reportId); } else { next.delete(reportId); }
      return next;
    });
    if (!this.selected().size) { this.bulkNote.set(''); }
  }

  toggleSelectAll(checked: boolean): void {
    this.lastReportPick = null;
    this.selected.update((current) => {
      const next = new Set(current);
      for (const report of this.selectableReports()) {
        if (checked) { next.add(report.id); } else { next.delete(report.id); }
      }
      return next;
    });
    if (!this.selected().size) { this.bulkNote.set(''); }
  }

  clearSelection(): void {
    this.lastReportPick = null;
    this.selected.set(new Set());
    this.bulkNote.set('');
  }

  /** A disappearing toolbar must not leave a keyboard user on the document body. */
  clearReportSelection(): void {
    if (!this.queueSession.canShow('reports') || this.activeTab() !== 'reports' || this.bulkBusy() !== null) { return; }
    const root = this.host.nativeElement;
    const fromBar = !!root.querySelector('.bulk-bar')?.contains(this.document.activeElement);
    const picked = this.lastReportPick === null ? null
      : root.querySelector<HTMLInputElement>(`#report-${this.lastReportPick} .pick:not(:disabled)`);
    const all = root.querySelector<HTMLInputElement>('.select-all input:not(:disabled)');
    const other = [...this.selected()].reverse().map((id) =>
      root.querySelector<HTMLInputElement>(`#report-${id} .pick:not(:disabled)`)).find(Boolean);
    const fallback = root.querySelector<HTMLButtonElement>('.filter-row .chip.active');
    const target = picked ?? all ?? other ?? fallback;
    this.clearSelection();
    if (fromBar && target) {
      target.focus({ preventScroll: true });
      // The native checkbox is smaller than its framed touch target: reveal
      // the whole frame, not just the 20 px box inside it.
      (target.closest<HTMLElement>('.report-pick, .select-all') ?? target)
        .scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  onReportEscape(event: Event): void {
    if (this.activeTab() !== 'reports' || !this.selected().size || this.bulkBusy() !== null
        || !this.queueSession.canShow('reports') || this.confirm.current?.()
        || hasEscapeLayer(event, '[data-escape-layer="panel"]')) { return; }
    event.preventDefault();
    this.clearReportSelection();
  }

  async bulkClose(action: BulkReportAction): Promise<void> { await this.reportActions.bulkClose(action); }

  /* ---------- Ficha del autor ---------- */

  readonly inspectorQuery = this.dossiers.inspectorQuery;
  readonly inspector = this.dossiers.inspector;
  readonly inspectorRequested = this.dossiers.inspectorRequested;
  readonly inspectorLoading = this.dossiers.inspectorLoading;
  readonly inspectorFailed = this.dossiers.inspectorFailed;
  readonly inspectorNotFound = this.dossiers.inspectorNotFound;
  readonly related = this.dossiers.related;
  readonly relatedLoading = this.dossiers.relatedLoading;
  readonly relatedFailed = this.dossiers.relatedFailed;

  inspectMember(): void { this.dossiers.inspect(); }

  /** Keep focus near the result only if the person has not moved it meanwhile. */
  loadRelated(username: string, event?: Event): void {
    const button = event?.currentTarget as HTMLElement | null;
    const result = button?.closest<HTMLElement>('.related-block');
    this.dossiers.loadRelated(username, () => {
      if (button && result?.isConnected && this.document.activeElement === button) {
        result.focus({ preventScroll: true });
      }
    });
  }

  retryContext(username: string, event: Event): void {
    const button = event.currentTarget as HTMLElement;
    const toggle = button.closest('.member-context')?.previousElementSibling as HTMLElement | null;
    this.dossiers.retryContext(username, () => {
      if (toggle?.isConnected && toggle.classList.contains('context-toggle') && this.document.activeElement === button) {
        toggle.focus({ preventScroll: true });
      }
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
  toggleContext(username: string, location = username): void { this.dossiers.toggle(username, location); }

  loadOverview(): void { this.overviewReads.load(); }

  /** Refresh both independent dashboard reads without hiding the last good activity. */
  refreshDashboard(): void {
    this.loadOverview();
    this.teamActivity()?.load();
  }

  retryOverview(event: Event): void {
    const button = event.currentTarget as HTMLElement | null;
    this.overviewReads.load(() => {
      if (button && this.document.activeElement === button) {
        this.overviewFocus.rememberFallback();
        this.overviewFocus.settle();
      }
    });
  }

  updateSafetyCount(open: number): void { this.overviewReads.updateSafety(open); }

  loadBans(retry = false): void {
    if (!this.canShowQueue('bans')) { return; }
    this.loadBanPage(retry);
    if (!retry) { this.loadRecentWarnings(); }
  }

  /** Recovering a page must not reload the independent warnings panel twice. */
  private loadBanPage(retry: boolean): void {
    this.loadQueue('bans', () => this.moderationApi.bans(this.banFilter(), this.banPage()), (page) => {
      const lastPage = queueRecoveryPage(page, this.banPage());
      if (lastPage !== null) {
        this.banPage.set(lastPage);
        this.loadBanPage(retry);
        return;
      }
      this.bans.set(page);
    }, this.i18n.t('No se pudo cargar la lista de sanciones.'), retry);
  }

  /**
   * The "latest warnings" panel under the sanctions. It needs its own
   * permission: do not make a request that would record a refusal when the
   * moderator only handles bans.
   */
  loadRecentWarnings(retry = false): void {
    const scope = this.queueSession.capture('warnings');
    if (!scope || (retry && this.warningLoading())) { return; }
    this.warningLoading.set(true);
    if (!retry) { this.warningFailed.set(false); }
    this.requests.run('warnings', this.moderationApi.recentWarnings(), {
      next: (warnings) => {
        if (!this.queueSession.current('warnings', scope)) { return; }
        this.warnings.set(warnings); this.warningLoading.set(false); this.warningFailed.set(false);
      },
      error: () => {
        if (!this.queueSession.current('warnings', scope)) { return; }
        this.warnings.set([]); this.warningLoading.set(false); this.warningFailed.set(true);
      },
    });
  }

  setBanFilter(filter: 'active' | 'history'): void {
    this.rowFocus.cancel();
    this.banFilter.set(filter);
    this.banPage.set(0);
    this.loadBans();
  }

  loadAppeals(retry = false): void {
    this.loadQueue('appeals', () => this.moderationApi.appeals(this.appealFilter(), this.appealPage()), (page) => {
      const lastPage = queueRecoveryPage(page, this.appealPage());
      if (lastPage !== null) {
        this.appealPage.set(lastPage);
        this.loadAppeals(retry);
        return;
      }
      this.appeals.set(page);
    }, this.i18n.t('No se pudieron cargar las apelaciones.'), retry);
  }

  setAppealFilter(filter: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'ALL'): void {
    this.rowFocus.cancel();
    this.appealFilter.set(filter);
    this.appealPage.set(0);
    this.loadAppeals();
  }

  loadIsolations(retry = false): void {
    this.loadQueue('isolations', () => this.moderationApi.allIsolations(), (list) => this.isolations.set(list),
      this.i18n.t('No se pudieron cargar los aislamientos.'), retry);
  }

  goToReportPage(page: number): void {
    if (this.activeTab() !== 'reports' || !this.canShowQueue('reports') || !Number.isInteger(page) || page < 0) { return; }
    this.rowFocus.cancel();
    // The paginator disappears while loading. Move focus before that happens,
    // and let the browser reveal the heading below the sticky site header.
    this.host.nativeElement.querySelector<HTMLElement>('#moderation-reports-title')?.focus();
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
    if (this.activeTab() !== 'bans' || !this.canShowQueue('bans') || !Number.isInteger(page) || page < 0) { return; }
    this.rowFocus.cancel();
    this.host.nativeElement.querySelector<HTMLElement>('#moderation-bans-title')?.focus();
    this.banPage.set(page);
    this.loadBans();
  }

  goToAppealPage(page: number): void {
    if (this.activeTab() !== 'appeals' || !this.canShowQueue('appeals') || !Number.isInteger(page) || page < 0) { return; }
    this.rowFocus.cancel();
    this.host.nativeElement.querySelector<HTMLElement>('#moderation-appeals-title')?.focus();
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

  async resolve(report: Report): Promise<void> { await this.reportActions.decide(report, 'RESOLVE'); }
  async dismiss(report: Report): Promise<void> { await this.reportActions.decide(report, 'DISMISS'); }
  async deleteReported(report: Report): Promise<void> { await this.reportActions.deleteReported(report); }

  /* ---------- Sanciones ---------- */

  openBanDialog(target = ''): void {
    if (!this.canSanction() || !this.canShowQueue('bans')) { return; }
    if (this.sanctionCreating()) {
      this.toast.info(this.i18n.t('Ya se está aplicando una sanción. Espera la respuesta antes de iniciar otra.'));
      return;
    }
    const draft = this.banDraft();
    if (target && draft && target.trim() !== draft.target.trim()) { this.banDraft.set(null); }
    this.banTarget.set(target);
    this.banDialogOpen.set(true);
  }

  closeBanDialog(): void {
    this.banDialogOpen.set(false);
    if (!this.sanctionCreating()) { this.banDraft.set(null); }
  }

  /** The console keeps ownership of the POST even if its dialog closes. */
  createBan(submission: NewBanSubmission): void {
    if (!this.banDialogOpen() || !this.queueSession.sameSession()) { return; }
    if (!this.canSanction()) { this.toast.error(this.i18n.t('No tienes permiso para aplicar sanciones.')); return; }
    if (!this.canShowQueue('bans') || this.sanctionCreating()) { return; }
    this.banDraft.set(submission.draft);
    this.queueActions.run('sanction:create', 'create',
      () => this.moderationApi.banUser(submission.target, submission.reason, submission.duration),
      this.queueSession.guard('bans', this.operations.invalidate.bind(this.operations, 'bans'), {
        next: () => {
          this.banDialogOpen.set(false); this.banDraft.set(null);
          if (this.canOpen('bans')) { this.loadBans(); }
          this.loadOverview();
          this.toast.success(this.i18n.t('Sanción aplicada.'));
        },
        error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo aplicar la sanción.'))),
      }));
  }

  /** Table columns, ticking with the console clock (`sanction-duration.ts`). */
  liveSeconds(ban: Ban): number {
    return liveSeconds(ban, this.now());
  }

  remainingLabel(ban: Ban): string {
    return remainingLabel(ban, this.now());
  }

  isExpired(ban: Ban): boolean {
    return isExpired(ban, this.now());
  }

  readonly durationText = durationText;

  private readonly sanctionActions = new SanctionActions({
    api: this.moderationApi, confirm: this.confirm, toast: this.toast, i18n: this.i18n, pending: this.queueActions,
    access: new QueueActionAccess(this.queueSession, 'bans', this.operations.invalidate.bind(this.operations, 'bans')),
    visible: () => this.activeTab() === 'bans',
    canAct: (id) => {
      const current = this.bans()?.items.find((item) => item.id === id);
      return this.activeTab() === 'bans' && this.canOpen('bans') && this.canShowQueue('bans') && !this.queueLoading()['bans'] && !this.failed()['bans']
        && !!current && !current.liftedAt && liveSeconds(current, Date.now()) !== 0;
    },
    scope: () => this.banFilter() + ':' + this.banPage() + ':' + (this.queueVersion.bans ?? 0),
    lifted: (id) => {
      if (this.activeTab() === 'bans') {
        this.rowFocus.rememberIfWithin((this.bans()?.items ?? []).map((item) => 'ban-' + item.id), 'ban-' + id);
      }
      this.loadBans(); this.loadOverview();
    },
  });

  async liftBan(ban: Ban): Promise<void> { await this.sanctionActions.lift(ban); }

  /** Opens the detailed audit sheet of one sanction. */
  openBanDetail(ban: Ban): void {
    if (!this.canShowQueue('bans')) { return; }
    this.banDetail.set(ban);
  }

  closeBanDetail(): void {
    this.banDetail.set(null);
  }

  /* ---------- Apelaciones ---------- */

  private readonly appealActions = new AppealActions({
    api: this.moderationApi, confirm: this.confirm, toast: this.toast, i18n: this.i18n, pending: this.queueActions,
    access: new QueueActionAccess(this.queueSession, 'appeals', this.operations.invalidate.bind(this.operations, 'appeals')),
    visible: () => this.activeTab() === 'appeals',
    canAct: (id) => this.activeTab() === 'appeals' && this.canOpen('appeals') && this.canShowQueue('appeals') && !this.queueLoading()['appeals']
      && !this.failed()['appeals'] && !!this.appeals()?.items.some((item) => item.id === id && item.status === 'PENDING'),
    scope: () => this.appealFilter() + ':' + this.appealPage() + ':' + (this.queueVersion.appeals ?? 0),
    assigned: (id) => {
      if (this.activeTab() === 'appeals') {
        this.rowFocus.rememberIfWithin((this.appeals()?.items ?? []).map((item) => 'appeal-' + item.id), 'appeal-' + id);
      }
      this.loadAppeals();
    },
    decided: (id) => {
      if (this.activeTab() === 'appeals') {
        this.rowFocus.rememberIfWithin((this.appeals()?.items ?? []).map((item) => 'appeal-' + item.id), 'appeal-' + id);
      }
      this.loadAppeals(); this.loadOverview();
    },
  });

  assignToMe(appeal: Appeal): void { this.appealActions.assign(appeal, null, 'assign-me'); }
  assignToWritten(appeal: Appeal): void {
    const assignee = this.assignee(appeal.id).trim();
    if (assignee) { this.appealActions.assign(appeal, assignee, 'assign-written'); }
  }
  async resolveAppeal(appeal: Appeal, accept: boolean): Promise<void> {
    await this.appealActions.decide(appeal, accept, this.appealNote(appeal.id));
  }

  /* ---------- Aislamientos ---------- */

  private readonly isolationActions = new IsolationActions({
    api: this.moderationApi, confirm: this.confirm, toast: this.toast, i18n: this.i18n, pending: this.queueActions,
    access: new QueueActionAccess(this.queueSession, 'isolations', this.operations.invalidate.bind(this.operations, 'isolations')),
    visible: () => this.activeTab() === 'isolations',
    canCreate: () => this.activeTab() === 'isolations' && this.canOpen('isolations') && this.canShowQueue('isolations'),
    canRemove: (isolation) => this.activeTab() === 'isolations' && this.canOpen('isolations') && this.canShowQueue('isolations')
      && !this.queueLoading()['isolations'] && !this.failed()['isolations']
      && !!this.isolations()?.some((item) => item.id === isolation.id && item.username === isolation.username
        && item.targetUsername === isolation.targetUsername),
    version: () => this.queueVersion.isolations ?? 0,
    created: (draft) => {
      if (this.isolationUser() === draft.user && this.isolationTarget() === draft.target && this.isolationReason() === draft.reason) {
        this.isolationUser.set(''); this.isolationTarget.set(''); this.isolationReason.set('');
      }
      this.loadIsolations(); this.loadOverview();
    },
    removed: (id) => {
      if (this.activeTab() === 'isolations') {
        this.rowFocus.rememberIfWithin((this.isolations() ?? []).map((item) => 'isolation-' + item.id), 'isolation-' + id);
      }
      this.loadIsolations(); this.loadOverview();
    },
  });

  isolationFormKey(): string { return isolationKey(this.isolationUser(), this.isolationTarget()); }
  createIsolation(): void {
    this.isolationActions.create({ user: this.isolationUser(), target: this.isolationTarget(), reason: this.isolationReason() });
  }
  async removeIsolation(isolation: Isolation): Promise<void> { await this.isolationActions.remove(isolation); }
}