import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { IgnoreService } from '../../core/ignore.service';
import { SeoService } from '../../core/seo.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmOptions, ConfirmService } from '../../core/confirm.service';
import { BAN_DURATIONS, actionLabel, actionTone, banDurationLabel } from '../../shared/moderation-actions';
import { ladderProgress, titleStep } from '../../core/member-titles';
import {
  Isolation, LogEntry, MemberCard, MemberProfile, RecentPost, RecentThread, RelatedAccount, Warning,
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
  private profileConfirmation: unknown = null;

  readonly profile = signal<MemberProfile | null>(null);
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
  readonly isOwnProfile = signal(false);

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
  readonly history = signal<LogEntry[]>([]);
  readonly historyLoading = signal(false);
  readonly historyFailed = signal(false);
  private profileRevision = 0;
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
    && (this.canSanctionTarget() || ['moderation.isolation', 'moderation.warnings', 'moderation.audit']
      .some((permission) => this.auth.can(permission))));
  /** Sanctions on a member of the team are reserved for administrators. */
  readonly canSanctionTarget = computed(() => this.auth.can('moderation.bans')
    && (this.auth.isAdmin() || !this.profile()?.member.staff));

  /** True while an active silence is in force on this member. */
  readonly isMutedNow = computed(() => {
    const mutedUntil = this.profile()?.member.mutedUntil;
    return mutedUntil !== null && mutedUntil !== undefined && new Date(mutedUntil).getTime() > Date.now();
  });

  readonly canChangeRole = computed(() => this.auth.isAdmin() && !this.isOwnProfile());
  /** Researchers of the related-accounts probe: administrators only. */
  readonly canInspectAccounts = computed(() => this.auth.isAdmin() && !this.isOwnProfile());

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => { this.profileRevision++; this.cancelProfileConfirmation(); });
    // Angular reuses this page when a bell opens the same profile with a
    // different query. Keep the visible tab in step, including browser back.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const requested = params.get('tab');
      this.tab.set(requested && PROFILE_TABS.includes(requested) ? requested as ProfileTab : 'muro');
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const username = params.get('username');
      if (username && username !== this.lastUsername) {
        this.cancelProfileConfirmation();
        this.profileRevision++;
        this.profile.set(null); this.notFound.set(false); this.followersPreview.set([]);
        this.warnDialogOpen.set(false); this.warnSending.set(false); this.banDialogOpen.set(false);
        this.staffReason.set(''); this.isolateTarget.set(''); this.socialDialog.set(null); this.editing.set(false);
        this.warnings.set([]);
        this.warningsOpen.set(false);
        this.warningsLoading.set(false); this.warningsFailed.set(false);
        this.isolations.set([]);
        this.isolationsOpen.set(false);
        this.isolationsLoading.set(false); this.isolationsFailed.set(false);
        this.historyLoading.set(false);
        this.historyFailed.set(false);
        this.related.set(null); this.relatedLoading.set(false); this.relatedFailed.set(false);
        this.isOwnProfile.set(this.auth.user()?.username === username);
        this.closeMenus();
        this.staffPanelOpen.set(false);
        this.history.set([]);
        this.reload(username);
      }
    });
  }

  /** Cancel only our own pending confirmation when its target profile goes away. */
  private async confirmForProfile(options: ConfirmOptions): Promise<boolean> {
    const answer = this.confirm.confirm(options);
    const pending = this.confirm.current();
    this.profileConfirmation = pending;
    try { return await answer; }
    finally { if (this.profileConfirmation === pending) { this.profileConfirmation = null; } }
  }

  private cancelProfileConfirmation(): void {
    if (this.profileConfirmation && this.confirm.current() === this.profileConfirmation) { this.confirm.settle(false); }
    this.profileConfirmation = null;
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
  @HostListener('document:keydown.escape')
  onEscape(): void {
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
    this.staffPanelOpen.update((open) => !open);
    this.closeMenus();
    if (this.staffPanelOpen() && this.auth.can('moderation.audit')) { this.loadHistory(); }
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
    if (!username) {
      return;
    }
    this.api.updateProfile(this.editBio().trim() || null, this.editLocation().trim() || null,
      this.editSignature().trim() || null, this.auth.user()?.birthDate ?? null,
      this.profile()?.gender ?? null).subscribe({
      next: (user) => {
        this.auth.updateUser(user);
        this.editing.set(false);
        this.reload(username);
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo guardar el perfil.'))),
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

  loadHistory(): void {
    const username = this.profile()?.member.username;
    if (!username || !this.auth.can('moderation.audit')) {
      return;
    }
    const revision = this.profileRevision;
    this.historyLoading.set(true);
    this.historyFailed.set(false);
    this.api.moderationHistory(username).subscribe({
      next: (entries) => {
        if (revision !== this.profileRevision) { return; }
        this.history.set(entries); this.historyLoading.set(false);
      },
      error: () => {
        if (revision !== this.profileRevision) { return; }
        this.historyLoading.set(false); this.historyFailed.set(true);
      },
    });
  }

  muteFor(hours: number): Promise<void> {
    this.muteHours.set(hours);
    const action = this.mute();
    this.closeMenus();
    return action;
  }


  readonly isolateTarget = signal('');
  readonly isolations = signal<Isolation[]>([]);
  readonly isolationsOpen = signal(false);
  readonly isolationsLoading = signal(false);
  readonly isolationsFailed = signal(false);

  toggleIsolations(): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.isolationsOpen.update((open) => !open);
    if (this.isolationsOpen()) { this.loadIsolations(); }
  }

  loadIsolations(): void {
    const username = this.profile()?.member.username;
    if (!username || !this.auth.can('moderation.isolation')) { return; }
    const revision = this.profileRevision;
    this.isolationsLoading.set(true); this.isolationsFailed.set(false);
    this.moderationApi.userIsolations(username).subscribe({
      next: (list) => {
        if (revision !== this.profileRevision) { return; }
        this.isolations.set(list); this.isolationsLoading.set(false);
      },
      error: () => {
        if (revision !== this.profileRevision) { return; }
        this.isolationsLoading.set(false); this.isolationsFailed.set(true);
      },
    });
  }

  async isolate(): Promise<void> {
    const username = this.profile()?.member.username;
    const target = this.isolateTarget().trim();
    const reason = this.staffReason().trim() || null;
    const revision = this.profileRevision;
    if (!username || !target || !this.auth.can('moderation.isolation')) { return; }
    const confirmed = await this.confirmForProfile({
      title: this.i18n.t('Aislar perfiles'),
      message: this.i18n.t('El miembro dejará de poder interactuar con el perfil indicado.'),
      confirmLabel: this.i18n.t('Aislar'),
      danger: true,
    });
    if (!confirmed || revision !== this.profileRevision || !this.auth.can('moderation.isolation')) { return; }
    this.moderationApi.isolateUser(username, target, reason).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('{name} ya no puede interactuar con {target}.', { name: username, target }));
        if (revision === this.profileRevision) { this.isolateTarget.set(''); this.loadIsolations(); }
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
  readonly related = signal<RelatedAccount[] | null>(null);
  readonly relatedLoading = signal(false);
  readonly relatedFailed = signal(false);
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
    if (!username) {
      return;
    }
    if (this.profile()?.viewerIgnores) {
      this.ignore.unignore(username).subscribe({
        next: () => this.reload(username),
        error: () => this.toast.error(this.i18n.t('No se pudo dejar de ignorar.')),
      });
    } else {
      this.ignore.ignore(username).subscribe({
        next: () => {
          this.reload(username);
        },
        error: () => this.toast.error(this.i18n.t('No se pudo ignorar al miembro.')),
      });
    }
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
    this.profile.set({ ...previous, viewerFollows: !wasFollowing });
    const request = wasFollowing ? this.api.unfollowUser(username) : this.api.followUser(username);
    request.subscribe({
      next: () => undefined,
      error: (error) => {
        this.profile.set(previous);
        // The API says why when it refuses (the member turned you away, S-88).
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo actualizar el seguimiento.')));
      },
    });
  }

  /** Loads (once per open) the staff-only related-accounts hint. */
  loadRelated(): void {
    const username = this.profile()?.member.username;
    if (!username || this.auth.isAdmin() === false || this.relatedLoading()) {
      return;
    }
    const revision = this.profileRevision;
    this.related.set(null); this.relatedFailed.set(false); this.relatedLoading.set(true);
    this.moderationApi.relatedAccounts(username).subscribe({
      next: (list) => {
        if (revision !== this.profileRevision) { return; }
        this.related.set(list);
        this.relatedLoading.set(false);
      },
      error: () => {
        if (revision !== this.profileRevision) { return; }
        this.relatedFailed.set(true);
        this.relatedLoading.set(false);
      },
    });
  }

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
    request.subscribe({
      next: (result) => {
        this.socialMembers.update((shown) => (page === 0 ? result.items : [...shown, ...result.items]));
        this.socialPage.set(page);
        this.socialTotal.set(result.totalElements);
        this.socialLoading.set(false);
      },
      error: () => {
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
  }

  // ---- Avisos formales (staff) ----
  readonly warnings = signal<Warning[]>([]);
  readonly warningsOpen = signal(false);
  readonly warningsLoading = signal(false);
  readonly warningsFailed = signal(false);
  readonly warnDialogOpen = signal(false);
  /** A warning is on its way: the dialog button waits and a second Enter does nothing. */
  readonly warnSending = signal(false);
  toggleWarnings(): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.warningsOpen.update((open) => !open);
    if (this.warningsOpen()) { this.loadWarnings(); }
  }

  loadWarnings(): void {
    const username = this.profile()?.member.username;
    if (!username || !this.auth.can('moderation.warnings')) { return; }
    const revision = this.profileRevision;
    this.warningsLoading.set(true); this.warningsFailed.set(false);
    this.moderationApi.userWarnings(username).subscribe({
      next: (list) => {
        if (revision !== this.profileRevision) { return; }
        this.warnings.set(list); this.warningsLoading.set(false);
      },
      error: () => {
        if (revision !== this.profileRevision) { return; }
        this.warningsLoading.set(false); this.warningsFailed.set(true);
      },
    });
  }

  openWarnDialog(): void {
    this.closeMenus();
    this.warnDialogOpen.set(true);
  }

  /** The dialog has validated the warning; the page asks for a confirmation and sends it. */
  async sendWarn(warning: WarnSubmission): Promise<void> {
    const username = this.profile()?.member.username;
    const revision = this.profileRevision;
    if (!username || this.warnSending() || !this.auth.can('moderation.warnings')) { return; }
    const confirmed = await this.confirmForProfile({
      title: this.i18n.t('Enviar aviso formal'),
      message: this.i18n.t('El miembro recibirá el aviso con sus puntos y quedará en su historial.'),
      confirmLabel: this.i18n.t('Enviar aviso'),
      danger: true,
    });
    if (!confirmed || revision !== this.profileRevision || !this.auth.can('moderation.warnings') || this.warnSending()) { return; }
    this.warnSending.set(true);
    this.moderationApi.warnUser(username, warning.reason, warning.points).subscribe({
      next: () => {
        this.toast.info(this.i18n.t('Aviso enviado a {name}.', { name: username }));
        if (revision !== this.profileRevision) { return; }
        this.warnSending.set(false);
        this.warnDialogOpen.set(false);
        if (this.warningsOpen()) { this.loadWarnings(); }
      },
      error: () => {
        if (revision === this.profileRevision) { this.warnSending.set(false); }
        this.toast.error(this.i18n.t('No se pudo enviar el aviso.'));
      },
    });
  }

  async liftIsolation(target: string): Promise<void> {
    const username = this.profile()?.member.username;
    const revision = this.profileRevision;
    if (!username || !this.auth.can('moderation.isolation')) { return; }
    const confirmed = await this.confirmForProfile({
      title: this.i18n.t('Retirar aislamiento'),
      message: this.i18n.t('El miembro volverá a poder interactuar con el perfil indicado.'),
      confirmLabel: this.i18n.t('Retirar'),
      danger: false,
    });
    if (!confirmed || revision !== this.profileRevision || !this.auth.can('moderation.isolation')) { return; }
    this.moderationApi.liftIsolation(username, target).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('Aislamiento retirado.'));
        if (revision === this.profileRevision) { this.loadIsolations(); }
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
    const confirmed = await this.confirmForProfile({
      title: this.i18n.t('Silenciar miembro'),
      message: this.i18n.t('El miembro no podrá escribir en hilos, muros ni conversaciones durante el tiempo indicado.'),
      confirmLabel: this.i18n.t('Silenciar'),
      danger: true,
    });
    if (!confirmed || revision !== this.profileRevision || !this.canSanctionTarget()) { return; }
    this.moderationApi.muteUser(username, hours, reason).subscribe({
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
    const confirmed = await this.confirmForProfile({
      title: this.i18n.t('Levantar silencio'),
      message: this.i18n.t('El miembro recuperará la palabra en todo el foro.'),
      confirmLabel: this.i18n.t('Levantar'),
      danger: false,
    });
    if (!confirmed || revision !== this.profileRevision || !this.canSanctionTarget()) { return; }
    this.moderationApi.unmuteUser(username).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('Silencio levantado.'));
        this.afterStaffAction(revision);
      },
      error: () => this.toast.error(this.i18n.t('No se pudo levantar el silencio.')),
    });
  }

  openBanDialog(): void {
    this.closeMenus();
    this.banSeconds.set(BAN_DURATIONS[1].seconds);
    this.banDialogOpen.set(true);
  }

  /**
   * Suspends the member for the chosen length after a confirmation that
   * repeats it. The profile used to suspend permanently, without saying so
   * and without asking, on a single click of the dropdown.
   */
  async ban(): Promise<void> {
    const username = this.profile()?.member.username;
    if (!username || !this.canSanctionTarget()) {
      return;
    }
    const revision = this.profileRevision;
    const reason = this.staffReason().trim() || 'Incumplimiento de las normas';
    const seconds = this.banSeconds();
    const label = this.i18n.t(banDurationLabel(seconds)).toLowerCase();
    const confirmed = await this.confirmForProfile({
      title: this.i18n.t('Suspender cuenta'),
      message: this.i18n.t('El acceso de {name} quedará bloqueado ({duration}). Podrá apelar desde su cuenta.', { name: username, duration: label }),
      confirmLabel: this.i18n.t('Suspender'),
      danger: true,
    });
    if (!confirmed || revision !== this.profileRevision || !this.canSanctionTarget()) {
      return;
    }
    this.moderationApi.banUser(username, reason, seconds).subscribe({
      next: () => {
        if (revision === this.profileRevision) { this.banDialogOpen.set(false); }
        this.toast.info(this.i18n.t('Cuenta de {name} suspendida ({duration}).', { name: username, duration: label }));
        this.afterStaffAction(revision);
      },
      error: () => this.toast.error(this.i18n.t('No se pudo suspender la cuenta.')),
    });
  }

  unban(): void {
    const username = this.profile()?.member.username;
    if (!username || !this.canSanctionTarget()) {
      return;
    }
    const revision = this.profileRevision;
    this.moderationApi.unbanUser(username).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('Suspensión levantada.'));
        this.afterStaffAction(revision);
      },
      error: () => this.toast.error(this.i18n.t('No se pudo levantar la suspensión.')),
    });
  }

  async changeRole(): Promise<void> {
    const username = this.profile()?.member.username;
    const revision = this.profileRevision;
    const role = this.staffRole();
    if (!username || !this.canChangeRole()) { return; }
    const confirmed = await this.confirmForProfile({
      title: this.i18n.t('Cambiar rol'),
      message: this.i18n.t('El nuevo rol se aplicará al miembro y quedará en el registro de moderación.'),
      confirmLabel: this.i18n.t('Cambiar rol'),
      danger: false,
    });
    if (!confirmed || revision !== this.profileRevision || !this.canChangeRole()) { return; }
    this.moderationApi.changeRole(username, role).subscribe({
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
    this.loadHistory();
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

  private reload(username: string): void {
    this.lastUsername = username;
    this.failed.set(false);
    this.threadHistory.reset();
    this.postHistory.reset();
    const revision = this.profileRevision;
    this.api.member(username).subscribe({
      next: (profile) => {
        if (revision !== this.profileRevision) { return; }
        this.profile.set(profile);
        this.staffRole.set(profile.member.role);
        this.title.setTitle(`${profile.member.username} — Serenity`);
        this.seo.setDescription(
          profile.bio ?? `${profile.member.username}, miembro de la comunidad Serenity.`,
          'profile');
      },
      error: (error) => {
        if (revision !== this.profileRevision) { return; }
        const status = problemStatus(error);
        if (status === 404 || status === 410) {
          this.notFound.set(true);
          this.title.setTitle(this.i18n.t('Miembro no encontrado') + ' — Serenity');
          return;
        }
        this.failed.set(true);
        this.toast.error(problemMessage(error, this.i18n.t('No pudimos cargar el perfil.')));
      },
    });
    // Nine avatars are all the preview shows, so nine are all it asks for (S-104).
    this.api.followers(username, 0, 9).subscribe({
      next: (result) => { if (revision === this.profileRevision) { this.followersPreview.set(result.items.slice(0, 9)); } },
      error: () => { if (revision === this.profileRevision) { this.followersPreview.set([]); } },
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
