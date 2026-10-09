import { ChangeDetectionStrategy, Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { IgnoreService } from '../../core/ignore.service';
import { SeoService } from '../../core/seo.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';
import { renderRichText } from '../../shared/rich-text';
import { BAN_DURATIONS, actionLabel, actionTone, banDurationLabel } from '../../shared/moderation-actions';
import { MemberCard, RelatedAccount, ReportCategory, Warning , MemberNote } from '../../core/models/api.models';
import {
  Isolation, LogEntry, MemberProfile, ProfilePost, ProfilePostComment } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { PresenceDotComponent } from '../../shared/presence-dot/presence-dot.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { FeedbackService } from '../../core/feedback.service';
import { SupportNudgeService } from '../../core/support-nudge.service';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { problemMessage } from '../../core/problem-detail';

const MUTE_OPTIONS = [
  { hours: 1, label: 'Silenciar 1 hora', short: '1 h' },
  { hours: 24, label: 'Silenciar 24 horas', short: '24 h' },
  { hours: 168, label: 'Silenciar 7 días', short: '7 d' },
  { hours: 720, label: 'Silenciar 30 días', short: '30 d' },
];

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const REPORT_CATEGORIES: ReadonlyArray<{ value: ReportCategory; label: string; hint: string }> = [
  { value: 'RULE_BREAK', label: 'Rompe las normas', hint: 'Faltas de respeto, contenido inadecuado…' },
  { value: 'SPAM', label: 'Spam o publicidad', hint: 'Promoción, bots, enlaces engañosos…' },
  { value: 'CONCERN', label: 'Me preocupa esta persona', hint: 'Crees que quien escribe puede necesitar apoyo' },
] as const;

type ProfileTab = 'muro' | 'actividad' | 'mensajes' | 'info';

/**
 * Member profile in the style of the CubeCraft member page: banner with an
 * overlay rank line, stats row, join/last-seen info, quick actions with
 * dropdown menus, tabs (wall, activity, trophies, about) and a public wall
 * where members leave short posts.
 */
@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [AppIconComponent, RouterLink, FormsModule, AvatarComponent, RankBadgeComponent, RelativeTimePipe, PresenceDotComponent, PostEditorComponent,
    MemberHoverDirective, FocusOnShowDirective, BreadcrumbsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent implements OnInit {

  private readonly title = inject(Title);
  private readonly seo = inject(SeoService);
  private readonly api = inject(ForumApi);
  private readonly moderationApi = inject(ModerationApi);
  private readonly ignore = inject(IgnoreService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(FeedbackService);
  private readonly supportNudge = inject(SupportNudgeService);

  readonly auth = inject(AuthStore);
  private readonly confirm = inject(ConfirmService);

  readonly profile = signal<MemberProfile | null>(null);
  readonly notFound = signal(false);
  readonly isOwnProfile = signal(false);

  readonly tab = signal<ProfileTab>('muro');
  readonly activityFilter = signal<'hilos' | 'mensajes'>('hilos');

  readonly wallPosts = signal<ProfilePost[]>([]);
  readonly wallTotal = signal(0);
  readonly wallPage = signal(0);
  readonly wallComplete = computed(() => this.wallPosts().length >= this.wallTotal());
  readonly composer = signal('');
  readonly wallSending = signal(false);

  // ---- Comments under wall posts (XenForo profile posts) ----
  readonly commentingOn = signal<number | null>(null);
  readonly commentDraft = signal('');

  /** Comments shown per wall post before expanding ("view previous…"). */
  private static readonly COMMENT_PREVIEW = 3;

  /** Inline edit state of a wall post (author or staff). */
  readonly editingPostId = signal<number | null>(null);
  readonly editDraft = signal('');

  /** Report dialog state for a wall post. */
  readonly reportingPostId = signal<number | null>(null);
  readonly reportReason = signal('');
  readonly reportCategory = signal<ReportCategory>('RULE_BREAK');
  readonly reportCategories = REPORT_CATEGORIES;

  /** Wall posts whose comment list the reader expanded. */
  readonly expandedPosts = signal<Set<number>>(new Set());

  // ---- Sidebar social previews (avatar grids) ----
  readonly followersPreview = signal<MemberCard[]>([]);

  readonly contentMenuOpen = signal(false);
  readonly modMenuOpen = signal(false);
  readonly staffPanelOpen = signal(false);
  readonly history = signal<LogEntry[]>([]);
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

  /** Private staff notes about the viewed member (staff only). */
  readonly staffNotes = signal<MemberNote[]>([]);
  readonly noteDraft = signal('');
  readonly noteBusy = signal(false);

  readonly editing = signal(false);
  readonly editBio = signal('');
  readonly editLocation = signal('');
  readonly editSignature = signal('');

  /** Staff viewing somebody else can moderate from the profile itself. */
  readonly canManage = computed(() => {
    const current = this.profile();
    return this.auth.isStaff() && current !== null && !this.isOwnProfile();
  });

  /** True while an active silence is in force on this member. */
  readonly isMutedNow = computed(() => {
    const mutedUntil = this.profile()?.member.mutedUntil;
    return mutedUntil !== null && mutedUntil !== undefined && new Date(mutedUntil).getTime() > Date.now();
  });

  readonly canChangeRole = computed(() => this.auth.isAdmin() && !this.isOwnProfile());
  /** Researchers of the related-accounts probe: administrators only. */
  readonly canInspectAccounts = computed(() => this.auth.isAdmin() && !this.isOwnProfile());

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const username = params.get('username');
      if (username) {
        this.isOwnProfile.set(this.auth.user()?.username === username);
        this.tab.set('muro');
        this.closeMenus();
        this.staffPanelOpen.set(false);
        this.history.set([]);
        this.wallPosts.set([]);
        this.wallPage.set(0);
        // Deep links like /miembros/yo?tab=info come from the account popup.
        const requested = this.route.snapshot.queryParamMap.get('tab');
        const validTabs: ReadonlyArray<string> = ['muro', 'actividad', 'mensajes', 'info'];
        if (requested && validTabs.includes(requested)) {
          this.tab.set(requested as ProfileTab);
        }
        this.reload(username);
        // "Muro" is the default tab, so its posts load right away instead of
        // waiting for the first click on the tab.
        if (this.tab() === 'muro') {
          this.loadWall(true, username);
        }
      }
    });
  }

  /** Short absolute date (e.g. "8 jun 2020") for the joined line. */
  shortDate(iso: string): string {
    const date = new Date(iso);
    return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  }

  openTab(tab: ProfileTab): void {
    this.tab.set(tab);
    this.closeMenus();
    void this.router.navigate([], { queryParams: { tab }, replaceUrl: true });
    if (tab === 'muro' && this.wallPosts().length === 0) {
      this.loadWall(true);
    }
  }

  loadWall(reset: boolean, username?: string): void {
    const target = username ?? this.profile()?.member.username;
    if (!target) {
      return;
    }
    const page = reset ? 0 : this.wallPage();
    this.api.profileWall(target, page).subscribe({
      next: (result) => {
        this.wallPage.set(page + 1);
        this.wallTotal.set(result.totalElements);
        this.wallPosts.update((posts) => reset ? result.items : [...posts, ...result.items]);
      },
      error: () => this.toast.error('No se pudo cargar el muro.'),
    });
  }

  publish(): void {
    const username = this.profile()?.member.username;
    const body = this.composer().trim();
    if (!username || body.length === 0 || this.wallSending()) {
      return;
    }
    this.wallSending.set(true);
    this.api.writeOnWall(username, body).subscribe({
      next: (post) => {
        this.wallPosts.update((posts) => [post, ...posts]);
        this.wallTotal.update((total) => total + 1);
        this.composer.set('');
        this.wallSending.set(false);
        if (post.supportOffered) {
          this.supportNudge.offer();
        }
      },
      error: (error) => {
        this.wallSending.set(false);
        this.toast.error(this.detailOf(error, 'No se pudo publicar en el muro.'));
      },
    });
  }

  like(post: ProfilePost): void {
    this.api.likeProfilePost(post.publicKey || post.id).subscribe({
      next: (fresh) => this.replacePost(fresh),
      error: () => this.toast.error('No se pudo registrar el «me gusta».'),
    });
  }

  async remove(post: ProfilePost): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Eliminar publicación del muro',
      message: 'La publicación desaparecerá del perfil y no se puede recuperar.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) {
      return;
    }
    this.api.deleteProfilePost(post.publicKey || post.id).subscribe({
      next: () => {
        this.wallPosts.update((posts) => posts.filter((candidate) => candidate.id !== post.id));
        this.wallTotal.update((total) => Math.max(0, total - 1));
      },
      error: () => this.toast.error('No se pudo eliminar la publicación.'),
    });
  }

  /** True when the reader can delete the wall post (author or staff). */
  canDelete(post: ProfilePost): boolean {
    return this.auth.isStaff() || post.author.username === this.auth.user()?.username;
  }

  /** Server problem detail when it exists, the friendly fallback otherwise. */
  private detailOf(error: unknown, fallback: string): string {
    return problemMessage(error, fallback);
  }

  /** Same rule as deletion: the author or the staff. */
  canEdit(post: ProfilePost): boolean {
    return this.canDelete(post);
  }

  /** The team cannot be reported and nobody reports their own content. */
  canReport(post: ProfilePost): boolean {
    const viewer = this.auth.user()?.username;
    return !!viewer && !post.author.staff && post.author.username !== viewer;
  }

  // ---- Edición en línea de la publicación del muro ----

  startPostEdit(post: ProfilePost): void {
    this.editingPostId.set(post.id);
    this.editDraft.set(post.body);
    this.closeMenus();
  }

  cancelPostEdit(): void {
    this.editingPostId.set(null);
    this.editDraft.set('');
  }

  savePostEdit(post: ProfilePost): void {
    const body = this.editDraft().trim();
    if (body.length === 0) {
      return;
    }
    this.api.editProfilePost(post.publicKey || post.id, body).subscribe({
      next: (fresh) => {
        this.editingPostId.set(null);
        this.replacePost(fresh);
      },
      error: (error) => this.toast.error(this.detailOf(error, 'No se pudo guardar la edición.')),
    });
  }

  // ---- Denuncia de una publicación del muro ----

  openReport(post: ProfilePost): void {
    this.reportingPostId.set(post.id);
    this.reportReason.set('');
    this.reportCategory.set('RULE_BREAK');
  }

  cancelReport(): void {
    this.reportingPostId.set(null);
  }

  sendWallReport(): void {
    const target = this.reportingPostId();
    const reason = this.reportReason().trim();
    if (target === null || reason.length < 5) {
      this.toast.error('Explica el motivo con al menos 5 caracteres.');
      return;
    }
    this.api.createWallReport(target, reason, this.reportCategory()).subscribe({
      next: () => {
        this.reportingPostId.set(null);
        this.toast.info('Denuncia enviada. El equipo la revisará pronto.');
      },
      error: () => this.toast.error('No se pudo enviar la denuncia.'),
    });
  }

  // ---- Paginación de comentarios (XF: mostrar los últimos, expandir) ----

  /** Comments the reader sees: the last few until they ask for the rest. */
  visibleComments(post: ProfilePost): ProfilePost['comments'] {
    if (this.expandedPosts().has(post.id)) {
      return post.comments;
    }
    return post.comments.slice(-ProfileComponent.COMMENT_PREVIEW);
  }

  /** How many older comments are folded when the list is collapsed. */
  hiddenComments(post: ProfilePost): number {
    return Math.max(0, post.comments.length - ProfileComponent.COMMENT_PREVIEW);
  }

  toggleComments(post: ProfilePost): void {
    this.expandedPosts.update((current) => {
      const next = new Set(current);
      if (next.has(post.id)) {
        next.delete(post.id);
      } else {
        next.add(post.id);
      }
      return next;
    });
  }

  /** Gradient cover of the profile header, from the member's cover style. */
  coverClass(): string {
    const style = this.profile()?.coverStyle ?? 'SLATE';
    return 'cover-' + style.toLowerCase();
  }

  closeMenus(): void {
    this.contentMenuOpen.set(false);
    this.modMenuOpen.set(false);
  }

  /** Click fuera de los anclajes: cierra los menús, como en cualquier foro. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.menu-anchor')) {
      this.closeMenus();
    }
  }

  /** Escape cierra los diálogos de la página (aviso, denuncia, social). */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.warnDialogOpen()) {
      this.warnDialogOpen.set(false);
    }
    if (this.banDialogOpen()) {
      this.banDialogOpen.set(false);
    }
    if (this.reportingPostId() !== null) {
      this.cancelReport();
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
    if (this.modMenuOpen() && this.history().length === 0) {
      this.loadHistory();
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
      this.editSignature().trim() || null, this.profile()?.birthDate ?? null,
      this.profile()?.gender ?? null).subscribe({
      next: (user) => {
        this.auth.updateUser(user);
        this.editing.set(false);
        this.reload(username);
      },
      error: (error) => this.toast.error(problemMessage(error, 'No se pudo guardar el perfil.')),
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
    if (!username) {
      return;
    }
    this.api.moderationHistory(username).subscribe({
      next: (entries) => this.history.set(entries),
      error: () => this.history.set([]),
    });
  }

  muteFor(hours: number): void {
    this.muteHours.set(hours);
    this.mute();
    this.closeMenus();
  }

  protected readonly renderRichText = renderRichText;

  readonly isolateTarget = signal('');
  readonly isolations = signal<Isolation[]>([]);
  readonly isolationsOpen = signal(false);

  toggleIsolations(): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.isolationsOpen.update((open) => !open);
    if (this.isolationsOpen()) {
      this.moderationApi.userIsolations(username).subscribe((list) => this.isolations.set(list));
    }
  }

  async isolate(): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Aislar perfiles',
      message: 'El miembro dejará de poder interactuar con el perfil indicado.',
      confirmLabel: 'Aislar',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    const username = this.profile()?.member.username;
    const target = this.isolateTarget().trim();
    if (!username || !target) {
      return;
    }
    this.moderationApi.isolateUser(username, target, this.staffReason().trim() || null).subscribe({
      next: () => {
        this.isolateTarget.set('');
        this.moderationApi.userIsolations(username).subscribe((list) => this.isolations.set(list));
      },
      error: () => this.toast.error('No se pudo crear el aislamiento.'),
    });
  }

  // ---- Cumpleaños ----

  /** Short human date (day + month name) of the member's birth date. */
  birthdayLabel(): string {
    const birth = this.profile()?.birthDate;
    if (!birth) {
      return '';
    }
    const date = new Date(birth + 'T00:00:00');
    const day = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' }).format(date);
    const age = Math.floor((Date.now() - date.getTime()) / (365.25 * 24 * 3600 * 1000));
    return day + ' · ' + age + ' años';
  }

  /** Whether the member has a public birth date at all. */
  hasBirthday(): boolean {
    return !!this.profile()?.birthDate;
  }

  // ---- Social graph: seguir / dejar de seguir ----
  readonly socialDialog = signal<'followers' | 'following' | null>(null);
  /** Staff-only: possibly related accounts of the profile being viewed. */
  readonly related = signal<RelatedAccount[] | null>(null);
  readonly relatedLoading = signal(false);
  readonly socialMembers = signal<MemberCard[]>([]);
  readonly socialLoading = signal(false);
  readonly socialFailed = signal(false);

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
        error: () => this.toast.error('No se pudo dejar de ignorar.'),
      });
    } else {
      this.ignore.ignore(username).subscribe({
        next: () => {
          this.reload(username);
        },
        error: () => this.toast.error('No se pudo ignorar al miembro.'),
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
      void this.router.navigate(['/login']);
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
      error: () => {
        this.profile.set(previous);
        this.toast.error('No se pudo actualizar el seguimiento.');
      },
    });
  }

  /** Loads (once per open) the staff-only related-accounts hint. */
  loadRelated(): void {
    const username = this.profile()?.member.username;
    if (!username || this.auth.isAdmin() === false) {
      return;
    }
    this.relatedLoading.set(true);
    this.moderationApi.relatedAccounts(username).subscribe({
      next: (list) => {
        this.related.set(list);
        this.relatedLoading.set(false);
      },
      error: () => {
        this.related.set([]);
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
    this.socialFailed.set(false);
    this.socialLoading.set(true);
    const request = kind === 'followers' ? this.api.followers(username) : this.api.following(username);
    request.subscribe({
      next: (list) => {
        this.socialMembers.set(list);
        this.socialLoading.set(false);
      },
      error: () => {
        this.socialLoading.set(false);
        this.socialFailed.set(true);
      },
    });
  }

  closeSocial(): void {
    this.socialDialog.set(null);
  }

  // ---- Avisos formales (staff) ----
  readonly warnings = signal<Warning[]>([]);
  readonly warningsOpen = signal(false);
  readonly warnDialogOpen = signal(false);
  readonly warnReason = signal('');
  readonly warnPoints = signal(2);
  /** Same ladder as the admin console: a formal warning is rarely worth more. */
  readonly warnPointOptions: ReadonlyArray<number> = [1, 2, 3, 5];

  toggleWarnings(): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.warningsOpen.update((open) => !open);
    if (this.warningsOpen()) {
      this.moderationApi.userWarnings(username).subscribe((list) => this.warnings.set(list));
    }
  }

  openWarnDialog(): void {
    this.closeMenus();
    this.warnDialogOpen.set(true);
    this.warnReason.set('');
    this.warnPoints.set(2);
  }

  async sendWarn(): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Enviar aviso formal',
      message: 'El miembro recibirá el aviso con sus puntos y quedará en su historial.',
      confirmLabel: 'Enviar aviso',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    const username = this.profile()?.member.username;
    const reason = this.warnReason().trim();
    if (!username || reason.length < 5) {
      this.toast.error('Explica el motivo del aviso (mínimo 5 caracteres).');
      return;
    }
    this.moderationApi.warnUser(username, reason, this.warnPoints()).subscribe({
      next: () => {
        this.warnDialogOpen.set(false);
        this.toast.info('Aviso enviado a ' + username + '.');
        if (this.warningsOpen()) {
          this.moderationApi.userWarnings(username).subscribe((list) => this.warnings.set(list));
        }
      },
      error: () => this.toast.error('No se pudo enviar el aviso.'),
    });
  }

  async liftIsolation(target: string): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Retirar aislamiento',
      message: 'El miembro volverá a poder interactuar con el perfil indicado.',
      confirmLabel: 'Retirar',
      danger: false,
    });
    if (!confirmed) {
      return;
    }
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.moderationApi.liftIsolation(username, target).subscribe({
      next: () => {
        this.moderationApi.userIsolations(username).subscribe((list) => this.isolations.set(list));
      },
      error: () => this.toast.error('No se pudo retirar el aislamiento.'),
    });
  }

  async mute(): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Silenciar miembro',
      message: 'El miembro no podrá escribir en hilos, muros ni conversaciones durante el tiempo indicado.',
      confirmLabel: 'Silenciar',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.moderationApi.muteUser(username, this.muteHours(), this.staffReason().trim()).subscribe({
      next: () => this.afterStaffAction(),
      error: () => this.toast.error('No se pudo silenciar al miembro.'),
    });
  }

  async unmute(): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Levantar silencio',
      message: 'El miembro recuperará la palabra en todo el foro.',
      confirmLabel: 'Levantar',
      danger: false,
    });
    if (!confirmed) {
      return;
    }
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.moderationApi.unmuteUser(username).subscribe({
      next: () => this.afterStaffAction(),
      error: () => this.toast.error('No se pudo levantar el silencio.'),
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
    if (!username) {
      return;
    }
    const seconds = this.banSeconds();
    const label = banDurationLabel(seconds).toLowerCase();
    const confirmed = await this.confirm.confirm({
      title: 'Suspender cuenta',
      message: `El acceso de ${username} quedará bloqueado (${label}). Podrá apelar desde su cuenta.`,
      confirmLabel: 'Suspender',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.moderationApi.banUser(username, this.staffReason().trim() || 'Incumplimiento de las normas', seconds).subscribe({
      next: () => {
        this.banDialogOpen.set(false);
        this.toast.info(`Cuenta de ${username} suspendida (${label}).`);
        this.afterStaffAction();
      },
      error: () => this.toast.error('No se pudo suspender la cuenta.'),
    });
  }

  unban(): void {
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.moderationApi.unbanUser(username).subscribe({
      next: () => this.afterStaffAction(),
      error: () => this.toast.error('No se pudo levantar la suspensión.'),
    });
  }

  async changeRole(): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Cambiar rol',
      message: 'El nuevo rol se aplicará al miembro y quedará en el registro de moderación.',
      confirmLabel: 'Cambiar rol',
      danger: false,
    });
    if (!confirmed) {
      return;
    }
    const username = this.profile()?.member.username;
    if (!username) {
      return;
    }
    this.moderationApi.changeRole(username, this.staffRole()).subscribe({
      next: () => this.afterStaffAction(),
      error: () => this.toast.error('No se pudo cambiar el rol.'),
    });
  }

  private afterStaffAction(): void {
    this.staffReason.set('');
    this.closeMenus();
    this.loadHistory();
    const username = this.profile()?.member.username;
    if (username) {
      this.reload(username);
    }
  }

  private replacePost(fresh: ProfilePost): void {
    this.wallPosts.update((posts) => posts.map((post) => post.id === fresh.id ? fresh : post));
  }

  /** Loads the private staff notes of the viewed member. */
  loadStaffNotes(username: string): void {
    this.moderationApi.memberNotes(username).subscribe({
      next: (notes) => this.staffNotes.set(notes),
      error: () => this.staffNotes.set([]),
    });
  }

  /** Adds a private staff note about the viewed member. */
  addStaffNote(): void {
    const text = this.noteDraft().trim();
    const member = this.profile()?.member.username;
    if (!text || !member || this.noteBusy()) {
      return;
    }
    this.noteBusy.set(true);
    this.moderationApi.addMemberNote(member, text).subscribe({
      next: (note) => {
        this.noteBusy.set(false);
        this.noteDraft.set('');
        this.staffNotes.update((list) => [note, ...list]);
      },
      error: () => this.noteBusy.set(false),
    });
  }

  /** Removes a staff note (author or administrator). */
  removeStaffNote(noteId: number): void {
    this.moderationApi.removeMemberNote(noteId).subscribe({
      next: () => this.staffNotes.update((list) => list.filter((note) => note.id !== noteId)),
      error: () => undefined,
    });
  }

  private reload(username: string): void {
    this.api.member(username).subscribe({
      next: (profile) => {
        this.profile.set(profile);
        this.staffRole.set(profile.member.role);
        this.title.setTitle(`${profile.member.username} — Serenity`);
        this.seo.setDescription(
          profile.bio ?? `${profile.member.username}, miembro de la comunidad Serenity.`,
          'profile');
        if (this.auth.isStaff()) {
          this.loadStaffNotes(profile.member.username);
        }
      },
      error: () => this.notFound.set(true),
    });
    this.api.followers(username).subscribe({
      next: (list) => this.followersPreview.set(list.slice(0, 9)),
      error: () => this.followersPreview.set([]),
    });
  }

  // ---- Comentarios del muro ----

  /** Opens (or closes) the inline comment composer of a wall post. */
  openComment(post: ProfilePost): void {
    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login']);
      return;
    }
    if (this.commentingOn() === post.id) {
      this.commentingOn.set(null);
    } else {
      this.commentingOn.set(post.id);
      this.commentDraft.set('');
    }
  }

  /** Posts the draft comment and refreshes the post thread. */
  submitComment(post: ProfilePost): void {
    const body = this.commentDraft().trim();
    if (body.length === 0) {
      return;
    }
    this.api.commentOnWallPost(post.publicKey || post.id, body).subscribe({
      next: (fresh) => {
        this.replacePost(fresh);
        this.commentingOn.set(null);
        this.commentDraft.set('');
        if (fresh.supportOffered) {
          this.supportNudge.offer();
        }
      },
      error: (error) => this.toast.error(this.detailOf(error, 'No se pudo publicar el comentario.')),
    });
  }

  /** Toggles the viewer's like on a comment and updates the post thread. */
  likeComment(post: ProfilePost, comment: ProfilePostComment): void {
    this.api.likeWallComment(comment.publicKey || comment.id).subscribe({
      next: (freshComment) => {
        this.wallPosts.update((posts) => posts.map((candidate) => candidate.id === post.id
          ? { ...candidate, comments: candidate.comments.map((c) => c.id === freshComment.id ? freshComment : c) }
          : candidate));
      },
      error: () => this.toast.error('No se pudo registrar el «me gusta».'),
    });
  }

  /** "A X le gusta esto." / "A X y Y les gusta esto." with a count suffix. */
  likeSummary(usernames: string[], total: number): string {
    if (usernames.length === 0) {
      return '';
    }
    const listed = usernames.length === 1
      ? usernames[0]
      : usernames.slice(0, -1).join(', ') + ' y ' + usernames[usernames.length - 1];
    const verb = usernames.length === 1 ? 'le gusta esto.' : 'les gusta esto.';
    const extra = total > usernames.length ? ' y a ' + (total - usernames.length) + ' persona(s) más' : '';
    return 'A ' + listed + ' ' + verb + (extra ? ' ' + extra.trim() + '.' : '');
  }

  /** XenForo style timestamp: "Hoy a las 20:15", "Ayer a las 10:27", "12 sep 2025 a las 09:30". */
  xenDate(iso: string): string {
    const date = new Date(iso);
    const time = date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const today = new Date();
    const dayOf = (d: Date) => Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000);
    const diff = dayOf(today) - dayOf(date);
    if (diff === 0) {
      return 'Hoy a las ' + time;
    }
    if (diff === 1) {
      return 'Ayer a las ' + time;
    }
    const day = date.getDate() + ' ' + MONTHS[date.getMonth()];
    return date.getFullYear() === today.getFullYear()
      ? day + ' a las ' + time
      : day + ' ' + date.getFullYear() + ' a las ' + time;
  }

  /** Spanish label of the stored gender choice. */
  genderLabel(): string {
    const gender = this.profile()?.gender;
    if (gender === 'FEMALE') {
      return 'Femenino';
    }
    if (gender === 'MALE') {
      return 'Masculino';
    }
    if (gender === 'OTHER') {
      return 'Otro';
    }
    return '';
  }

  /** Merged, newest-first feed of the member's recent threads and posts. */
  readonly activityFeed = computed(() => {
    const current = this.profile();
    if (!current) {
      return [];
    }
    const feed = [
      ...current.recentThreads.map((thread) => ({
        kind: 'thread' as const,
        id: thread.id,
        publicKey: thread.publicKey,
        title: thread.title,
        detail: thread.categoryName,
        when: thread.createdAt,
      })),
      ...current.recentPosts.map((post) => ({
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
}
