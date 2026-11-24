import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, HostListener, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { IgnoreService } from '../../core/ignore.service';
import { SeoService } from '../../core/seo.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { BAN_DURATIONS, actionLabel, actionTone, banDurationLabel } from '../../shared/moderation-actions';
import { ladderProgress, titleStep } from '../../core/member-titles';
import {
  MemberCard, MemberProfile, RecentPost, RecentThread,
} from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { PresenceDotComponent } from '../../shared/presence-dot/presence-dot.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { FeedbackService } from '../../core/feedback.service';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { ActionLayoutService } from '../../shared/responsive-actions/action-layout.service';
import { ResponsiveActionsDirective } from '../../shared/responsive-actions/responsive-actions.directive';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { ReturnFocusDirective } from '../../shared/focus-on-show/return-focus.directive';
import { restoreFocus } from '../../shared/focus-on-show/restore-focus';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import { WarnDialogComponent, WarnSubmission } from '../../shared/warn-dialog/warn-dialog.component';
import { StaffNotesComponent } from './staff-notes.component';
import { ProfileWallComponent } from './profile-wall.component';
import { clockTime, dayLabel, shortDate, xenDate } from './profile-format';
import { PagedHistory } from './profile-history';
import { ProfileAboutComponent } from './profile-about.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { problemMessage, problemStatus } from '../../core/problem-detail';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { I18nService, tk } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { moderationSession } from '../moderation/moderation-session';
import { ProfileAccess } from './profile-moderation-scope';
import { ProfileModerationReads } from './profile-moderation-reads';
import { ProfileModerationExecutor, ProfileModerationOperations, profileAccountKey, profileIsolationKey,
  profileMuteAction, profileWarningKey } from './profile-moderation-operations';

const MUTE_OPTIONS = [
  { hours: 1, label: tk('Silenciar 1 hora'), short: '1 h' },
  { hours: 24, label: tk('Silenciar 24 horas'), short: '24 h' },
  { hours: 168, label: tk('Silenciar 7 días'), short: '7 d' },
  { hours: 720, label: tk('Silenciar 30 días'), short: '30 d' },
];

type ProfileTab = 'muro' | 'actividad' | 'mensajes' | 'info';
const PROFILE_TABS: ReadonlyArray<string> = ['muro', 'actividad', 'mensajes', 'info'];

/**
 * Member profile in the style of the CubeCraft member page: banner with an
 * overlay rank line, stats row, join/last-seen info, quick actions with
 * dropdown menus and tabs (wall, activity, trophies, about). The public wall
 * is `profile-wall.component.ts`; the dates and like lines, `profile-format.ts`.
 */
@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [ResponsiveActionsDirective, BusyDirective, TPipe, AppIconComponent, RouterLink, FormsModule, AvatarComponent, RankBadgeComponent, RelativeTimePipe, PresenceDotComponent,
    LoadErrorComponent,
    MemberHoverDirective, FocusOnShowDirective, ReturnFocusDirective, BreadcrumbsComponent, WarnDialogComponent,
    ProfileAboutComponent, StaffNotesComponent, ProfileWallComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.scss', './profile-moderation.scss'],
})
export class ProfileComponent implements OnInit {

  private readonly title = inject(Title);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly retryFocus = {
    warnings: new RowFocus('.profile-warnings-toggle', this.document),
    isolation: new RowFocus('.profile-isolation-toggle', this.document),
    audit: new RowFocus('.profile-history-title', this.document),
  };
  private readonly isolationFailureFocus = new RowFocus('#profile-isolation-retry', this.document);
  private readonly pointsRetryFocus = new RowFocus('.side-stats', this.document);
  private readonly i18n = inject(I18nService);
  private readonly seo = inject(SeoService);
  private readonly api = inject(ForumApi);
  private readonly moderationApi = inject(ModerationApi);
  private readonly ignore = inject(IgnoreService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(FeedbackService);

  readonly auth = inject(AuthStore);
  readonly actionLayout = inject(ActionLayoutService);
  private readonly confirm = inject(ConfirmService);
  private readonly requests = new LatestRequests(this.destroyRef);
  private readonly profileData = signal<MemberProfile | null>(null);
  private readonly profileOwner = signal(this.viewerKey());
  /** The payload includes viewer-specific flags and private fields, not just public information. */
  readonly profile = computed(() => this.profileOwner() === this.viewerKey() ? this.profileData() : null);
  /** Where the member stands on the title ladder and what the next step costs. */
  readonly ladder = computed(() => ladderProgress(this.profile()?.member.trophyPoints ?? 0));
  /** The directory filter listing the member's peers: the team, or the step of the ladder. */
  readonly rankFilter = computed(() => {
    const member = this.profile()?.member;
    return member?.staff ? 'team' : titleStep(member?.title).slug;
  });
  readonly notFound = signal(false);
  /** The profile did not arrive for a reason other than «no such member». */
  readonly failed = signal(false);
  private lastUsername = '';
  readonly isOwnProfile = computed(() => {
    const member = this.profile()?.member.username.toLowerCase();
    return !!member && member === this.auth.user()?.username.toLowerCase();
  });

  readonly tab = signal<ProfileTab>('muro');
  readonly activityFilter = signal<'hilos' | 'mensajes'>('hilos');
  /** Full history behind the five-item previews of the «Mensajes» tab (B-111). */
  readonly threadHistory = new PagedHistory<RecentThread>();
  readonly postHistory = new PagedHistory<RecentPost>();

  // ---- Sidebar social previews (avatar grids) ----
  readonly followersPreview = signal<MemberCard[]>([]);

  readonly contentMenuOpen = signal(false);
  readonly modMenuOpen = signal(false);
  readonly staffPanelOpen = signal(false);
  private profileRevision = 0;
  private readonly profileContext = signal(0);
  private readonly reads = new ProfileModerationReads(this.api, this.moderationApi, this.auth, this.destroyRef,
    () => this.profile()?.member.username ?? null, () => this.profileContext(),
    (keys, contextChanged) => this.resetModeration(keys, contextChanged), (key) => this.restoreRetryFocus(key),
    (key) => this.restoreFailureFocus(key));
  private readonly operations = inject(ProfileModerationOperations);
  private readonly executor = new ProfileModerationExecutor(this.reads.scope, this.operations, this.confirm);
  readonly pending = this.operations.pending;
  readonly accountKey = profileAccountKey;
  readonly warningKey = profileWarningKey;
  readonly isolationKey = profileIsolationKey;
  readonly muteAction = profileMuteAction;
  readonly history = this.reads.history;
  readonly historyLoading = this.reads.historyLoading;
  readonly historyFailed = this.reads.historyFailed;
  /** Same words and colours as the moderation log. */
  readonly actionLabel = actionLabel;
  readonly actionTone = actionTone;
  readonly muteOptions = MUTE_OPTIONS;
  readonly muteHours = signal(24);
  readonly staffReason = signal('');
  /** Suspension dialog: same lengths as the admin console; 24 h by default. */
  readonly banDurations = BAN_DURATIONS;
  readonly banDialogOpen = signal(false);
  readonly banSeconds = signal<number | null>(BAN_DURATIONS[1].seconds);
  readonly staffRole = signal<'MEMBER' | 'STAFF' | 'ADMIN'>('MEMBER');

  readonly editing = signal(false);
  readonly editBio = signal('');
  readonly editLocation = signal('');
  readonly editSignature = signal('');

  /** Only show the profile tools for permissions that actually have actions here. */
  readonly canManage = computed(() => this.profile() !== null && !this.isOwnProfile()
    && (this.canSanctionTarget() || this.canChangeRole()
      || (['isolation', 'warnings', 'audit'] as const).some((permission) => this.canProfile(permission))));
  /** Sanctions on a member of the team are reserved for administrators. */
  readonly canSanctionTarget = computed(() => !!this.profile() && !this.isOwnProfile() && this.canProfile('bans')
    && (this.auth.isAdmin() || !this.profile()?.member.staff));

  /** True while an active silence is in force on this member. */
  readonly isMutedNow = computed(() => {
    const mutedUntil = this.profile()?.member.mutedUntil;
    return mutedUntil !== null && mutedUntil !== undefined && new Date(mutedUntil).getTime() > Date.now();
  });

  readonly canChangeRole = computed(() => this.canProfile('admin') && !this.isOwnProfile());
  /** Researchers of the related-accounts probe: administrators only. */
  readonly canInspectAccounts = computed(() => this.canProfile('admin') && !this.isOwnProfile());

  constructor() {
    effect(() => {
      const owner = this.viewerKey();
      untracked(() => {
        if (owner === this.profileOwner()) { return; }
        this.invalidateView();
        this.profileOwner.set(owner);
        if (this.lastUsername) { this.reload(this.lastUsername); }
      });
    });
    this.operations.changes.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((change) => {
      const username = this.profile()?.member.username ?? this.lastUsername;
      if (!username || username.toLowerCase() !== change.target) { return; }
      if (change.kind === 'warnings') {
        if (this.warningsOpen()) { this.reads.loadWarnings(true); }
        this.reload(username, true);
      }
      if (change.kind === 'isolation' && this.isolationsOpen()) { this.reads.loadIsolations(true); }
      if (this.staffPanelOpen()) { this.reads.loadHistory(true); }
      if (change.kind === 'account') { this.reload(username); }
    });
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.profileRevision++; this.profileContext.update((value) => value + 1);
      Object.values(this.retryFocus).forEach((focus) => focus.cancel()); this.isolationFailureFocus.cancel(); this.pointsRetryFocus.cancel();
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const requested = params.get('tab');
      this.tab.set(requested && PROFILE_TABS.includes(requested) ? requested as ProfileTab : 'muro');
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const username = params.get('username');
      if (username && username !== this.lastUsername) {
        this.invalidateView();
        this.reload(username);
      }
    });
  }

  canProfile(permission: ProfileAccess): boolean { return this.reads.scope.canShow(permission); }

  /** Changes to identity or staff status require a fresh, viewer-specific profile response. */
  private viewerKey(): string {
    const user = this.auth.user();
    return JSON.stringify([moderationSession(this.auth), user?.id ?? null, user?.username ?? null, this.auth.isStaff()]);
  }

  private invalidateView(): void {
    this.profileRevision++;
    this.profileContext.update((value) => value + 1);
    this.requests.cancel('profile'); this.requests.cancel('followers'); this.requests.cancel('social');
    this.profileData.set(null); this.notFound.set(false); this.failed.set(false); this.followersPreview.set([]);
    this.warningPointsLoading.set(false); this.warningPointsFailed.set(false); this.pointsRetryFocus.cancel();
    this.socialDialog.set(null); this.socialLoading.set(false); this.socialMembers.set([]); this.editing.set(false);
    this.editBio.set(''); this.editLocation.set(''); this.editSignature.set('');
    this.threadHistory.reset(); this.postHistory.reset();
    this.closeMenus();
  }

  private resetModeration(keys: readonly ProfileAccess[], contextChanged: boolean): void {
    for (const key of keys) {
      if (key === 'warnings' || key === 'isolation' || key === 'audit') { this.retryFocus[key].cancel(); }
    }
    if (contextChanged) {
      this.staffPanelOpen.set(false); this.staffReason.set(''); this.isolateTarget.set('');
      this.warnDialogOpen.set(false); this.banDialogOpen.set(false); this.closeMenus();
    }
    if (keys.includes('warnings')) { this.warningsOpen.set(false); this.warnDialogOpen.set(false); }
    if (keys.includes('isolation')) {
      this.isolationsOpen.set(false); this.isolateTarget.set(''); this.isolationFailureFocus.cancel();
    }
    if (keys.includes('bans')) { this.banDialogOpen.set(false); }
    if (keys.includes('bans') || keys.includes('isolation')) { this.staffReason.set(''); }
    if (!contextChanged && keys.includes('audit') && this.staffPanelOpen() && this.canProfile('audit')) {
      this.reads.loadHistory();
    }
  }

  /** A successful retry removes its button; return keyboard focus to that section. */
  private restoreRetryFocus(key: ProfileAccess): void {
    if (key !== 'warnings' && key !== 'isolation' && key !== 'audit') { return; }
    if (key === 'isolation') {
      const buttons = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.profile-isolation-lift'));
      const focused = buttons.find((button) => this.document.activeElement === button);
      if (focused && !this.isolations().some((item) => `profile-isolation-${item.id}` === focused.id)) {
        this.retryFocus.isolation.remember(buttons.map((button) => button.id), focused.id);
        this.retryFocus.isolation.settle();
        return;
      }
    }
    const selector = key === 'audit' ? '.profile-history-retry' : `.profile-${key}-retry`;
    const button = this.host.nativeElement.querySelector(selector);
    if (!button || this.document.activeElement !== button) { return; }
    this.retryFocus[key].rememberFallback();
    this.retryFocus[key].settle();
  }

  private restoreFailureFocus(key: ProfileAccess): void {
    if (key !== 'isolation') { return; }
    const active = this.document.activeElement;
    if (!active?.classList.contains('profile-isolation-lift')) { return; }
    this.isolationFailureFocus.rememberFallback();
    this.isolationFailureFocus.settle();
  }

  /** Dates in the forum tone, shared with the wall (`profile-format.ts`). */
  protected readonly shortDate = (iso: string) => shortDate(iso, this.i18n.t.bind(this.i18n));
  protected readonly xenDate = (iso: string) => xenDate(iso, this.i18n.t.bind(this.i18n), this.i18n.locale());
  protected readonly clockTime = (iso: string) => clockTime(iso, this.i18n.locale());

  openTab(tab: ProfileTab): void {
    this.tab.set(tab);
    this.closeMenus();
    void this.router.navigate([], { queryParams: { tab }, replaceUrl: true });
  }

  /** Gradient cover of the profile header, from the member's cover style. */
  coverClass(): string {
    const style = this.profile()?.coverStyle ?? 'SLATE';
    // «dark-plate»: la portada es oscura en los dos temas, así que las placas de rango usan su paleta oscura.
    return 'profile-cover dark-plate cover-' + style.toLowerCase();
  }

  /** Cierra los menús y devuelve el foco a su botón si estaba dentro (Escape, elegir una opción). */
  closeMenus(): void {
    const trigger = this.modMenuOpen() ? '.mod-strip-btn' : this.contentMenuOpen() ? '.content-menu-btn' : null;
    const layer = trigger ? this.host.nativeElement.querySelector('.dropdown-menu') : null;
    this.contentMenuOpen.set(false);
    this.modMenuOpen.set(false);
    if (trigger) {
      restoreFocus(trigger, layer);
    }
  }

  /** Click fuera de los anclajes: cierra los menús, como en cualquier foro. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.menu-anchor')) {
      this.closeMenus();
    }
  }

  /** Escape cierra los diálogos de la página (aviso, suspensión, social); el muro cierra el suyo. */
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event?: Event): void {
    // The outlet may already have settled and removed its DOM by the time
    // this listener runs, but the event path still identifies that dialog.
    const fromConfirmation = event?.composedPath().some((node) => node instanceof Element && node.matches('.confirm-dialog'));
    if (fromConfirmation || this.confirm.current() || this.document.querySelector('.confirm-dialog')) { return; }
    if (this.warnDialogOpen()) {
      this.warnDialogOpen.set(false);
    }
    if (this.banDialogOpen()) {
      this.banDialogOpen.set(false);
    }
    if (this.socialDialog() !== null) {
      this.closeSocial();
    }
    this.closeMenus();
  }

  toggleContentMenu(): void {
    this.modMenuOpen.set(false);
    this.contentMenuOpen.update((open) => !open);
  }

  toggleModMenu(): void {
    this.contentMenuOpen.set(false);
    this.modMenuOpen.update((open) => !open);
  }

  toggleStaffPanel(): void {
    if (!this.canManage() || (!this.canProfile('audit') && !this.canChangeRole())) { return; }
    this.staffPanelOpen.update((open) => !open);
    this.closeMenus();
    if (this.staffPanelOpen() && this.canProfile('audit')) { this.loadHistory(); }
  }

  /** Whether the timeline can still grow (threads or messages beyond what is on screen). */
  activityHasMore(): boolean {
    const current = this.profile();
    return !!current && (this.threadHistory.hasMore(current.recentThreads, current.threadCount)
      || this.postHistory.hasMore(current.recentPosts, current.member.postCount));
  }

  activityLoading(): boolean {
    return this.threadHistory.loading() || this.postHistory.loading();
  }

  /** The timeline mixes both histories, so it pages both at once. */
  loadMoreActivity(): void {
    const current = this.profile();
    if (!current) {
      return;
    }
    if (this.threadHistory.hasMore(current.recentThreads, current.threadCount)) {
      this.loadMoreHistory('hilos');
    }
    if (this.postHistory.hasMore(current.recentPosts, current.member.postCount)) {
      this.loadMoreHistory('mensajes');
    }
  }

  /** Next page of threads or messages of the member on screen. */
  loadMoreHistory(kind: 'hilos' | 'mensajes'): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    if (kind === 'hilos') {
      this.threadHistory.load((page, size) => this.api.memberThreads(username, page, size));
    } else {
      this.postHistory.load((page, size) => this.api.memberPosts(username, page, size));
    }
  }

  findContent(kind: 'hilos' | 'mensajes'): void {
    this.activityFilter.set(kind);
    this.openTab('actividad');
  }

  /** Persists the biography and location of the logged-in member. */
  saveProfile(): void {
    const username = this.auth.user()?.username;
    if (!username || !this.isOwnProfile()) {
      return;
    }
    const revision = this.profileRevision;
    const owner = this.viewerKey();
    const current = () => revision === this.profileRevision && owner === this.viewerKey();
    this.api.updateProfile(this.editBio().trim() || null, this.editLocation().trim() || null,
      this.editSignature().trim() || null, this.auth.user()?.birthDate ?? null,
      this.profile()?.gender ?? null).subscribe({
      next: (user) => {
        if (!current()) { return; }
        this.auth.updateUser(user);
        this.editing.set(false);
        this.reload(username);
      },
      error: (error) => { if (current()) { this.toast.error(problemMessage(error, this.i18n.t('No se pudo guardar el perfil.'))); } },
    });
  }

  startEdit(): void {
    const current = this.profile();
    this.editBio.set(current?.bio ?? '');
    this.editLocation.set(current?.location ?? '');
    this.editSignature.set(this.auth.user()?.signature ?? '');
    this.editing.set(true);
    this.openTab('info');
  }

  /** Opens the private conversation composer addressed to this member. */
  startConversation(): void {
    const username = this.profile()?.member.username;
    if (username) {
      void this.router.navigate(['/mensajes/nueva'], { queryParams: { to: username } });
    }
  }

  loadHistory(): void { this.reads.loadHistory(); }

  muteFor(hours: number): Promise<void> {
    this.muteHours.set(hours);
    const action = this.mute();
    this.closeMenus();
    return action;
  }


  readonly isolateTarget = signal('');
  readonly isolations = this.reads.isolations;
  readonly isolationsOpen = signal(false);
  readonly isolationsLoading = this.reads.isolationsLoading;
  readonly isolationsFailed = this.reads.isolationsFailed;

  toggleIsolations(): void {
    const username = this.profile()?.member.username;
    if (!username || this.isOwnProfile() || !this.canProfile('isolation')) {
      return;
    }
    this.isolationsOpen.update((open) => !open);
    if (this.isolationsOpen()) { this.loadIsolations(); }
  }

  loadIsolations(): void { this.reads.loadIsolations(); }

  async isolate(): Promise<void> {
    const username = this.profile()?.member.username;
    const target = this.isolateTarget().trim();
    const reason = this.staffReason().trim() || null;
    if (!username || !target || this.isOwnProfile()) { return; }
    await this.executor.run('isolation', profileIsolationKey(username, target), 'isolate', 'isolation', {
      title: this.i18n.t('Aislar perfiles'),
      message: this.i18n.t('El miembro dejará de poder interactuar con el perfil indicado.'),
      confirmLabel: this.i18n.t('Aislar'), danger: true,
    }, () => !this.isOwnProfile(), () => this.moderationApi.isolateUser(username, target, reason), {
      next: () => {
        this.toast.success(this.i18n.t('{name} ya no puede interactuar con {target}.', { name: username, target }));
        if (this.isolateTarget().trim() === target) { this.isolateTarget.set(''); }
        if (this.isolationsOpen()) { this.reads.loadIsolations(true); }
        if (this.staffPanelOpen()) { this.reads.loadHistory(true); }
      },
      error: () => this.toast.error(this.i18n.t('No se pudo crear el aislamiento.')),
    });
  }

  // ---- Cumpleaños ----

  /**
   * Short human date (day + month name) plus the age the API computed. The
   * profile only carries the month-day (`--MM-DD`) of other members: the year
   * stays on the server (S-06), so the age is never derived here.
   */
  birthdayLabel(): string {
    const profile = this.profile();
    const monthDay = /^--(\d{2})-(\d{2})$/.exec(profile?.birthday ?? '');
    if (!monthDay) {
      return '';
    }
    // A leap year so the 29th of February formats like any other day.
    const date = new Date(2000, Number(monthDay[1]) - 1, Number(monthDay[2]));
    const day = new Intl.DateTimeFormat(this.i18n.locale(), { day: 'numeric', month: 'long' }).format(date);
    return profile?.age == null ? day : day + ' · ' + this.i18n.t('{n} años', { n: profile.age });
  }

  /** Whether the member shows a birthday at all. */
  hasBirthday(): boolean {
    return !!this.profile()?.birthday;
  }

  // ---- Social graph: seguir / dejar de seguir ----
  readonly socialDialog = signal<'followers' | 'following' | null>(null);
  /** Staff-only: possibly related accounts of the profile being viewed. */
  readonly related = this.reads.related;
  readonly relatedLoading = this.reads.relatedLoading;
  readonly relatedFailed = this.reads.relatedFailed;
  readonly socialMembers = signal<MemberCard[]>([]);
  readonly socialLoading = signal(false);
  readonly socialFailed = signal(false);
  /** Pages of the social list already shown and how many members there are in all (S-104). */
  readonly socialPage = signal(0);
  readonly socialTotal = signal(0);
  readonly socialHasMore = computed(() => this.socialMembers().length < this.socialTotal());
  private static readonly SOCIAL_PAGE_SIZE = 40;

  // ---- Ignorar miembro (solo afecta a quien ignora) ----

  /** Whether the viewer may ignore this member, as decided by the API:
   * the team cannot be ignored and the team ignores nobody. */
  canIgnore(): boolean {
    const current = this.profile();
    return !!current && this.auth.isAuthenticated() && current.viewerCanIgnore;
  }

  /** Whether this member belongs to the moderation team or administration. */
  isAuthority(): boolean {
    return !!this.profile()?.member.staff;
  }

  /** Label of the authority ribbon: administration for admins, team for staff. */
  authorityLabel(): string {
    const role = this.profile()?.member.role;
    return role === 'ADMIN' ? 'ADMINISTRACIÓN' : 'EQUIPO DE MODERACIÓN';
  }

  /** Ignores or unignores the member and refreshes the profile state. */
  toggleIgnore(): void {
    const username = this.profile()?.member.username;
    if (!username) { return; }
    const revision = this.profileRevision;
    const owner = this.viewerKey();
    const current = () => revision === this.profileRevision && owner === this.viewerKey();
    const ignoring = !!this.profile()?.viewerIgnores;
    const request = ignoring ? this.ignore.unignore(username) : this.ignore.ignore(username);
    request.subscribe({
      next: () => { if (current()) { this.reload(username); } },
      error: () => {
        if (current()) {
          this.toast.error(ignoring ? this.i18n.t('No se pudo dejar de ignorar.') : this.i18n.t('No se pudo ignorar al miembro.'));
        }
      },
    });
  }

  /** Follow/unfollow with an optimistic flip: the button answers instantly. */
  toggleFollow(): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    if (!this.auth.isAuthenticated()) {
      this.auth.redirectGuestToLogin();
      return;
    }
    const previous = this.profile();
    if (!previous) {
      return;
    }
    const wasFollowing = previous.viewerFollows;
    const revision = this.profileRevision;
    const owner = this.viewerKey();
    this.profileData.set({ ...previous, viewerFollows: !wasFollowing });
    const request = wasFollowing ? this.api.unfollowUser(username) : this.api.followUser(username);
    request.subscribe({
      next: () => undefined,
      error: (error) => {
        if (revision !== this.profileRevision || owner !== this.viewerKey()) { return; }
        this.profileData.update((current) => current ? { ...current, viewerFollows: wasFollowing } : current);
        // The API says why when it refuses (the member turned you away, S-88).
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo actualizar el seguimiento.')));
      },
    });
  }

  /** Loads (once per open) the staff-only related-accounts hint. */
  loadRelated(): void { if (this.canInspectAccounts()) { this.reads.loadRelated(); } }

  openSocial(kind: 'followers' | 'following'): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.socialDialog.set(kind);
    this.loadSocialList(kind, username);
  }

  /** Carga la lista social del diálogo (con reintento desde el propio diálogo). */
  loadSocialList(kind: 'followers' | 'following', username: string): void {
    // Vuelve a los estados base: la lista anterior del OTRO diálogo no se
    // enseña mientras carga (datos rancios) y un fallo no se disfraza de
    // «todavía nadie».
    this.socialMembers.set([]);
    this.socialPage.set(0);
    this.socialTotal.set(0);
    this.socialFailed.set(false);
    this.fetchSocialPage(kind, username, 0);
  }

  /** The next page of the open social list, appended to what is already shown. */
  loadMoreSocial(): void {
    const kind = this.socialDialog();
    const username = this.profile()?.member.username;
    if (!kind || !username || this.socialLoading() || !this.socialHasMore()) {
      return;
    }
    this.fetchSocialPage(kind, username, this.socialPage() + 1);
  }

  private fetchSocialPage(kind: 'followers' | 'following', username: string, page: number): void {
    this.socialLoading.set(true);
    const size = ProfileComponent.SOCIAL_PAGE_SIZE;
    const request = kind === 'followers'
      ? this.api.followers(username, page, size)
      : this.api.following(username, page, size);
    const revision = this.profileRevision;
    const owner = this.viewerKey();
    const current = () => revision === this.profileRevision && owner === this.viewerKey()
      && this.socialDialog() === kind && this.profile()?.member.username === username;
    this.requests.run('social', request, {
      next: (result) => {
        if (!current()) { return; }
        this.socialMembers.update((shown) => (page === 0 ? result.items : [...shown, ...result.items]));
        this.socialPage.set(page);
        this.socialTotal.set(result.totalElements);
        this.socialLoading.set(false);
      },
      error: () => {
        if (!current()) { return; }
        this.socialLoading.set(false);
        this.socialFailed.set(true);
      },
    });
  }

  /**
   * A click on the shade around the dialog closes it; a click inside the
   * card bubbles up to the same element and is ignored, so nothing inside
   * needs to swallow events. Escape closes it too, from wherever the focus is.
   */
  dismissSocial(event: Event): void {
    if (event.target === event.currentTarget) {
      this.closeSocial();
    }
  }

  /** Same shade rule for the suspension dialog. */
  dismissBanDialog(event: Event): void {
    if (event.target === event.currentTarget) {
      this.banDialogOpen.set(false);
    }
  }

  closeSocial(): void {
    this.socialDialog.set(null);
    this.requests.cancel('social');
    this.socialLoading.set(false);
  }

  // ---- Avisos formales (staff) ----
  readonly warnings = this.reads.warnings;
  readonly warningsOpen = signal(false);
  readonly warningsLoading = this.reads.warningsLoading;
  readonly warningsFailed = this.reads.warningsFailed;
  readonly warningPointsLoading = signal(false);
  readonly warningPointsFailed = signal(false);
  readonly warnDialogOpen = signal(false);
  /** A warning is on its way: the dialog button waits and a second Enter does nothing. */
  readonly warnSending = computed(() => this.pending.busy(profileWarningKey(this.profile()?.member.username ?? '')));
  toggleWarnings(): void {
    const username = this.profile()?.member.username;
    if (!username || this.isOwnProfile() || !this.canProfile('warnings')) {
      return;
    }
    this.warningsOpen.update((open) => !open);
    if (this.warningsOpen()) { this.loadWarnings(); }
  }

  loadWarnings(): void { this.reads.loadWarnings(); }

  openWarnDialog(): void {
    if (this.isOwnProfile() || !this.canProfile('warnings')) { return; }
    this.closeMenus();
    this.warnDialogOpen.set(true);
  }

  /** The dialog has validated the warning; the page asks for a confirmation and sends it. */
  async sendWarn(warning: WarnSubmission): Promise<void> {
    const username = this.profile()?.member.username;
    if (!username || this.isOwnProfile()) { return; }
    await this.executor.run('warnings', profileWarningKey(username), 'warn', 'warnings', {
      title: this.i18n.t('Enviar aviso formal'),
      message: this.i18n.t('El miembro recibirá el aviso con sus puntos y quedará en su historial.'),
      confirmLabel: this.i18n.t('Enviar aviso'), danger: true,
    }, () => !this.isOwnProfile(), () => this.moderationApi.warnUser(username, warning.reason, warning.points), {
      next: () => {
        this.toast.info(this.i18n.t('Aviso enviado a {name}.', { name: username }));
        this.warnDialogOpen.set(false);
        if (this.warningsOpen()) { this.reads.loadWarnings(true); }
        if (this.staffPanelOpen()) { this.reads.loadHistory(true); }
        this.reload(username, true);
      },
      error: () => this.toast.error(this.i18n.t('No se pudo enviar el aviso.')),
    });
  }

  async liftIsolation(target: string): Promise<void> {
    const username = this.profile()?.member.username;
    if (!username || this.isOwnProfile() || this.isolationsLoading() || this.isolationsFailed()) { return; }
    await this.executor.run('isolation', profileIsolationKey(username, target), 'lift', 'isolation', {
      title: this.i18n.t('Retirar aislamiento'),
      message: this.i18n.t('El miembro volverá a poder interactuar con el perfil indicado.'),
      confirmLabel: this.i18n.t('Retirar'), danger: false,
    }, () => !this.isOwnProfile(), () => this.moderationApi.liftIsolation(username, target), {
      next: () => {
        this.toast.success(this.i18n.t('Aislamiento retirado.'));
        if (this.isolationsOpen()) { this.reads.loadIsolations(true); }
        if (this.staffPanelOpen()) { this.reads.loadHistory(true); }
      },
      error: () => this.toast.error(this.i18n.t('No se pudo retirar el aislamiento.')),
    });
  }

  async mute(): Promise<void> {
    const username = this.profile()?.member.username;
    const revision = this.profileRevision;
    const hours = this.muteHours();
    const reason = this.staffReason().trim();
    if (!username || !this.canSanctionTarget()) { return; }
    await this.executor.run('bans', profileAccountKey(username), profileMuteAction(hours), 'account', {
      title: this.i18n.t('Silenciar miembro'),
      message: this.i18n.t('El miembro no podrá escribir en hilos, muros ni conversaciones durante el tiempo indicado.'),
      confirmLabel: this.i18n.t('Silenciar'), danger: true,
    }, () => this.canSanctionTarget(), () => this.moderationApi.muteUser(username, hours, reason), {
      next: () => {
        this.toast.success(this.i18n.t('{name} silenciado: {duration}.', { name: username, duration: this.muteLabel(hours) }));
        this.afterStaffAction(revision);
      },
      error: () => this.toast.error(this.i18n.t('No se pudo silenciar al miembro.')),
    });
  }

  async unmute(): Promise<void> {
    const username = this.profile()?.member.username;
    const revision = this.profileRevision;
    if (!username || !this.canSanctionTarget()) { return; }
    await this.executor.run('bans', profileAccountKey(username), 'unmute', 'account', {
      title: this.i18n.t('Levantar silencio'),
      message: this.i18n.t('El miembro recuperará la palabra en todo el foro.'),
      confirmLabel: this.i18n.t('Levantar'), danger: false,
    }, () => this.canSanctionTarget(), () => this.moderationApi.unmuteUser(username), {
      next: () => { this.toast.success(this.i18n.t('Silencio levantado.')); this.afterStaffAction(revision); },
      error: () => this.toast.error(this.i18n.t('No se pudo levantar el silencio.')),
    });
  }

  openBanDialog(): void {
    const username = this.profile()?.member.username;
    if (!username || !this.canSanctionTarget() || this.pending.busy(profileAccountKey(username))) { return; }
    this.closeMenus();
    this.banSeconds.set(BAN_DURATIONS[1].seconds);
    this.banDialogOpen.set(true);
  }

  /** Suspend for the selected length, repeating it in the confirmation. */
  async ban(): Promise<void> {
    const username = this.profile()?.member.username;
    if (!username || !this.canSanctionTarget()) { return; }
    const revision = this.profileRevision;
    const reason = this.staffReason().trim() || 'Incumplimiento de las normas';
    const seconds = this.banSeconds();
    const label = this.i18n.t(banDurationLabel(seconds)).toLowerCase();
    await this.executor.run('bans', profileAccountKey(username), 'ban', 'account', {
      title: this.i18n.t('Suspender cuenta'),
      message: this.i18n.t('El acceso de {name} quedará bloqueado ({duration}). Podrá apelar desde su cuenta.', { name: username, duration: label }),
      confirmLabel: this.i18n.t('Suspender'), danger: true,
    }, () => this.canSanctionTarget(), () => this.moderationApi.banUser(username, reason, seconds), {
      next: () => {
        this.banDialogOpen.set(false);
        this.toast.info(this.i18n.t('Cuenta de {name} suspendida ({duration}).', { name: username, duration: label }));
        this.afterStaffAction(revision);
      },
      error: () => this.toast.error(this.i18n.t('No se pudo suspender la cuenta.')),
    });
  }

  async unban(): Promise<void> {
    const username = this.profile()?.member.username;
    const revision = this.profileRevision;
    if (!username || !this.canSanctionTarget()) { return; }
    await this.executor.run('bans', profileAccountKey(username), 'unban', 'account', {
      title: this.i18n.t('Levantar suspensión'),
      message: this.i18n.t('Se levantará la suspensión de {name} y podrá volver a acceder al foro.', { name: username }),
      confirmLabel: this.i18n.t('Levantar'), danger: false,
    }, () => this.canSanctionTarget(), () => this.moderationApi.unbanUser(username), {
      next: () => { this.toast.success(this.i18n.t('Suspensión levantada.')); this.afterStaffAction(revision); },
      error: () => this.toast.error(this.i18n.t('No se pudo levantar la suspensión.')),
    });
  }

  async changeRole(): Promise<void> {
    const username = this.profile()?.member.username;
    const revision = this.profileRevision;
    const role = this.staffRole();
    if (!username || !this.canChangeRole()) { return; }
    await this.executor.run('admin', profileAccountKey(username), 'role', 'account', {
      title: this.i18n.t('Cambiar rol'),
      message: this.i18n.t('El nuevo rol se aplicará al miembro y quedará en el registro de moderación.'),
      confirmLabel: this.i18n.t('Cambiar rol'), danger: false,
    }, () => this.canChangeRole(), () => this.moderationApi.changeRole(username, role), {
      next: () => this.afterStaffAction(revision),
      error: () => this.toast.error(this.i18n.t('No se pudo cambiar el rol.')),
    });
  }

  /** «1 h», «24 h», «7 d»… as the chips say it; the raw hours otherwise. */
  private muteLabel(hours: number): string {
    return MUTE_OPTIONS.find((option) => option.hours === hours)?.short ?? `${hours} h`;
  }

  private afterStaffAction(revision: number): void {
    if (revision !== this.profileRevision) { return; }
    this.staffReason.set('');
    this.closeMenus();
    this.reads.loadHistory(true);
    const username = this.profile()?.member.username;
    if (username) {
      this.reload(username);
    }
  }

  /** Repeats the load that failed (network, server). */
  retry(): void {
    if (this.lastUsername) {
      this.reload(this.lastUsername);
    }
  }

  /** Refreshes warning points without resetting paginated activity or losing social actions. */
  refreshWarningPoints(): void {
    if (this.lastUsername && !this.warningPointsLoading()) { this.reload(this.lastUsername, true); }
  }

  private reload(username: string, background = false): void {
    this.lastUsername = username;
    this.failed.set(false);
    if (background || this.warningPointsFailed()) { this.warningPointsLoading.set(true); }
    if (!background) { this.threadHistory.reset(); this.postHistory.reset(); }
    const revision = this.profileRevision;
    const owner = this.viewerKey();
    const current = () => revision === this.profileRevision && owner === this.viewerKey();
    this.requests.run('profile', this.api.member(username), {
      next: (profile) => {
        if (!current()) { return; }
        const previous = this.profile();
        this.profileData.set(background && previous
          ? { ...profile, viewerFollows: previous.viewerFollows, viewerIgnores: previous.viewerIgnores } : profile);
        if (!background || !previous || !this.staffPanelOpen()) { this.staffRole.set(profile.member.role); }
        if (this.host.nativeElement.querySelector('.profile-points-retry') === this.document.activeElement) {
          this.pointsRetryFocus.rememberFallback(); this.pointsRetryFocus.settle();
        }
        this.warningPointsLoading.set(false); this.warningPointsFailed.set(false);
        this.title.setTitle(`${profile.member.username} — Serenity`);
        this.seo.setDescription(
          profile.bio ?? `${profile.member.username}, miembro de la comunidad Serenity.`,
          'profile');
      },
      error: (error) => {
        if (!current()) { return; }
        this.warningPointsLoading.set(false);
        const status = problemStatus(error);
        if (status === 404 || status === 410) {
          this.notFound.set(true);
          this.title.setTitle(this.i18n.t('Miembro no encontrado') + ' — Serenity');
          return;
        }
        if (background && this.profile()) { this.warningPointsFailed.set(true); return; }
        this.failed.set(true);
        this.toast.error(problemMessage(error, this.i18n.t('No pudimos cargar el perfil.')));
      },
    });
    if (background) { return; }
    // Nine avatars are all the preview shows, so nine are all it asks for (S-104).
    this.requests.run('followers', this.api.followers(username, 0, 9), {
      next: (result) => { if (current()) { this.followersPreview.set(result.items.slice(0, 9)); } },
      error: () => { if (current()) { this.followersPreview.set([]); } },
    });
  }

  /** Spanish label of the stored gender choice. */
  genderLabel(): string {
    const gender = this.profile()?.gender;
    if (gender === 'FEMALE') {
      return this.i18n.t('Femenino');
    }
    if (gender === 'MALE') {
      return this.i18n.t('Masculino');
    }
    if (gender === 'OTHER') {
      return this.i18n.t('Otro');
    }
    return '';
  }

  /** Merged, newest-first feed of the member's recent threads and posts. */
  readonly activityFeed = computed(() => {
    const current = this.profile();
    if (!current) {
      return [];
    }
    // Grows with the pages loaded in «Publicaciones»: both tabs walk the same history (B-111).
    const feed = [
      ...this.threadHistory.shown(current.recentThreads).map((thread) => ({
        kind: 'thread' as const,
        id: thread.id,
        publicKey: thread.publicKey,
        title: thread.title,
        detail: thread.categoryName,
        when: thread.createdAt,
      })),
      ...this.postHistory.shown(current.recentPosts).map((post) => ({
        kind: 'post' as const,
        id: post.threadId,
        publicKey: post.threadKey ?? undefined,
        title: post.threadTitle,
        detail: post.excerpt,
        when: post.createdAt,
      })),
    ];
    return feed.sort((left, right) => new Date(right.when).getTime() - new Date(left.when).getTime());
  });

  /** The same feed grouped under a heading per day («Hoy», «Ayer», «12 sep»), newest day first. */
  readonly activityDays = computed(() => {
    const t = this.i18n.t.bind(this.i18n);
    const feed = this.activityFeed();
    const days: { label: string; items: typeof feed }[] = [];
    for (const item of feed) {
      const label = dayLabel(item.when, t);
      const last = days[days.length - 1];
      if (last && last.label === label) {
        last.items.push(item);
      } else {
        days.push({ label, items: [item] });
      }
    }
    return days;
  });
}
