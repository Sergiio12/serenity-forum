
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, inject, signal, viewChild, computed, DOCUMENT } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription, filter, interval } from 'rxjs';

import { AuthStore } from './core/auth-store';
import { ForumApi } from './core/forum-api.service';
import { AppNotification, QuickResults, SanctionView, SiteConfig } from './core/models/api.models';
import { notificationKind } from './core/notification-kinds';
import { notificationLink } from './core/notification-link';
import { ThemeService } from './core/theme.service';
import { I18nService, LANGS, tk } from './core/i18n/i18n.service';
import { LanguagePreferenceService } from './core/i18n/language-preference.service';
import { TPipe } from './core/i18n/t.pipe';
import { ConfirmOutletComponent } from './shared/confirm-outlet/confirm-outlet.component';
import { StepUpOutletComponent } from './shared/step-up-outlet/step-up-outlet.component';
import { SupportCardComponent } from './shared/support-card/support-card.component';
import { FeedbackOutletComponent } from './shared/feedback-outlet/feedback-outlet.component';
import { CalmService } from './core/calm.service';
import { ReadingNudgeService } from './core/reading-nudge.service';
import { ReadingNudgeComponent } from './shared/reading-nudge/reading-nudge.component';
import { StaffBarComponent } from './shared/staff-bar/staff-bar.component';
import { FocusOnShowDirective } from './shared/focus-on-show/focus-on-show.directive';
import { restoreFocus } from './shared/focus-on-show/restore-focus';
import { MINIMUM_AGE } from './core/age-policy';
import { NotificationStore } from './core/notification-store';
import { NotificationStreamService } from './core/notification-stream.service';
import { DraftStore } from './core/draft-store';
import { FeedbackService } from './core/feedback.service';
import { MemberHoverOutletComponent } from './shared/member-hover/member-hover-outlet.component';
import { SeoService } from './core/seo.service';
import { RouteFocusService } from './core/route-focus.service';
import { AvatarComponent } from './shared/avatar/avatar.component';
import { AppIconComponent } from './shared/icon/icon.component';
import { SanctionGateComponent } from './features/sanction/sanction-gate.component';
import { RelativeTimePipe } from './shared/relative-time/relative-time.pipe';
import { sectionLabel } from './core/presence-sections';
import { mentionNavigation } from './shared/rich-text';
import { PwaService } from './core/pwa.service';
import { PushNotificationService } from './core/push-notification.service';
import { CrisisLineComponent } from './shared/crisis-line/crisis-line.component';

/**
 * Application shell: header with navigation, search box, session menu, crisis banner and footer.
 */
const MONTHS_SHORT = [tk('ene'), tk('feb'), tk('mar'), tk('abr'), tk('may'), tk('jun'),
  tk('jul'), tk('ago'), tk('sep'), tk('oct'), tk('nov'), tk('dic')];
const SITE_CONFIG_STORAGE = 'serenity.last-site-config';
/**
 * Taglines the footer can translate: the offline fallback and the default the
 * server seeds (`SiteConfigService.DEFAULT_TAGLINE`). A tagline the staff wrote
 * by hand is not in the dictionary and comes out verbatim, as any `t` key.
 */
export const KNOWN_TAGLINES = [tk('Comunidad de apoyo entre iguales'), tk('Foro comunitario de salud mental')];
const OFFLINE_SITE_CONFIG: SiteConfig = {
  siteName: 'Serenity',
  tagline: KNOWN_TAGLINES[0],
  registrationOpen: false,
  rulesText: '',
  // Fail closed when the first visit is offline and no public configuration
  // has ever been observed. A board that was private must not become public
  // merely because its capability endpoint is unavailable.
  accessMode: 'PRIVATE',
  minimumAge: MINIMUM_AGE,
};

/** Icon per notification type, shared with the full notifications page. */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [TPipe, CrisisLineComponent, AppIconComponent, RouterOutlet, RouterLink, RouterLinkActive, ConfirmOutletComponent, StepUpOutletComponent, SupportCardComponent, FeedbackOutletComponent,
    MemberHoverOutletComponent, RelativeTimePipe, AvatarComponent, SanctionGateComponent, ReadingNudgeComponent, StaffBarComponent,
    FocusOnShowDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss', './app-search-panel.scss'],
})
export class AppComponent implements OnDestroy {

  private readonly document = inject(DOCUMENT);
  private readonly calmService = inject(CalmService);
  private readonly readingNudge = inject(ReadingNudgeService);

  readonly showBackToTop = signal(false);
  readonly scrolled = signal(false);

  /** Mobile dock: slides away while reading downwards and comes back on the
   *  first upward gesture or near the top, so a long thread keeps the whole
   *  viewport. Thresholds filter the jitter of touch scrolling. */
  readonly dockHidden = signal(false);
  private lastScrollY = 0;

  /** Calm mode: less motion and color for sensitive moments (CalmService). */
  readonly calm = this.calmService.calm;

  /** Identity of the board, editable by the administration. */
  readonly site = signal<SiteConfig | null>(null);

  /** Footer line: the board tagline, translatable when it is one of the known defaults. */
  taglineKey(): string {
    const tagline = this.site()?.tagline?.trim();
    return tagline || OFFLINE_SITE_CONFIG.tagline;
  }

  /** True when the shell is running from a persisted or fail-closed fallback. */
  readonly siteUnavailable = signal(false);

  /** Flips calm mode and remembers the choice in this browser. */
  toggleCalm(): void {
    this.calmService.toggle();
  }

  @HostListener('window:scroll')
  onScroll(): void {
    const y = window.scrollY;
    this.showBackToTop.set(y > 400);
    this.scrolled.set(y > 8);
    const delta = y - this.lastScrollY;
    if (y < 80 || delta < -12) {
      this.dockHidden.set(false);
    } else if (y > 160 && delta > 12) {
      this.dockHidden.set(true);
    }
    if (Math.abs(delta) > 12 || y < 80) {
      this.lastScrollY = y;
    }
  }


  /** Closes the header popovers when the click lands outside of them. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }
    const mention = mentionNavigation(event);
    if (mention) {
      event.preventDefault();
      void this.router.navigateByUrl(mention);
      return;
    }
    if (this.bellOpen() && !target.closest('.bell-menu')) {
      this.bellOpen.set(false);
    }
    if (this.menuOpen() && !target.closest('.user-menu')) {
      this.menuOpen.set(false);
    }
    if (this.navOpen() && !target.closest('.nav-toggle') && !target.closest('.main-nav')) {
      this.navOpen.set(false);
    }
    if (this.searchOpen() && !target.closest('.search-bar') && !target.closest('.search-toggle')) {
      this.searchOpen.set(false);
    }
    if (this.quick() !== null && !target.closest('.header-search')) {
      this.quick.set(null);
      this.quickActive.set(-1);
    }
  }

  /** Pressing "/" anywhere jumps to the search box, like Discourse. */
  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.quick()) {
        this.quick.set(null);
        this.quickActive.set(-1);
      }
      // El foco vuelve al botón que abrió la capa (campana, cuenta o menú móvil):
      // si no, se queda en <body> y Tab arranca desde el principio de la página.
      const trigger = this.bellOpen() ? '.bell-btn' : this.menuOpen() ? '.user-btn' : this.navOpen() ? '.nav-toggle' : null;
      const layer = this.bellOpen() ? '.bell-dropdown' : this.menuOpen() ? '.account-menu' : '.main-nav';
      this.bellOpen.set(false);
      this.menuOpen.set(false);
      this.navOpen.set(false);
      this.searchOpen.set(false);
      if (trigger) {
        restoreFocus(trigger, this.document.querySelector(layer));
      }
      return;
    }
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      return;
    }
    const box = this.searchBox()?.nativeElement;
    if (box) {
      event.preventDefault();
      box.focus();
    }
  }

  private readonly searchBox = viewChild<ElementRef<HTMLInputElement>>('searchDesk');

  scrollTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  private readonly router = inject(Router);
  private readonly api = inject(ForumApi);
  private readonly pollSubscription: Subscription;
  private readonly sanctionSubscription: Subscription;
  private readonly streamSubscription: Subscription;

  readonly auth = inject(AuthStore);
  readonly routeFocus = inject(RouteFocusService);
  readonly theme = inject(ThemeService);
  /** Network, installation and update state of the optional PWA shell. */
  readonly pwa = inject(PwaService);
  // Construct the root push coordinator so endpoint rotations are reconciled
  // from any open tab, while its handler still checks the current session.
  private readonly push = inject(PushNotificationService);
  readonly year = new Date().getFullYear();
  readonly searchOpen = signal(false);
  /** Desplegable de la cuenta (avatar); en móvil es una capa distinta de la navegación. */
  readonly menuOpen = signal(false);
  /** Navegación principal desplegada con la hamburguesa (solo existe por debajo de 860 px). */
  readonly navOpen = signal(false);
  readonly bellOpen = signal(false);

  /** Live results of the header search dropdown. */
  readonly quick = signal<QuickResults | null>(null);
  readonly quickActive = signal(-1);
  private quickSequence = 0;

  /** Flatten of the quick results for keyboard navigation. */
  readonly quickOptions = computed(() => {
    const result = this.quick();
    if (!result) {
      return [] as { kind: 'thread' | 'member'; id: number | string; label: string; detail: string }[];
    }
    return [
      ...result.threads.map((thread) => ({
        kind: 'thread' as const, id: thread.id, label: thread.title,
        detail: thread.replyCount === 1 ? this.i18n.t('1 respuesta') : this.i18n.t('{n} respuestas', { n: thread.replyCount }),
      })),
      ...result.members.map((member) => ({
        kind: 'member' as const, id: member.username, label: member.username,
        detail: member.role === 'ADMIN' ? this.i18n.t('Administración')
          : member.role === 'STAFF' ? this.i18n.t('Equipo') : this.i18n.t('Miembro'),
      })),
    ];
  });
  readonly sanction = signal<SanctionView | null>(null);

  /** Single source of truth for badges and the bell dropdown. */
  readonly notifications = inject(NotificationStore);
  private readonly stream = inject(NotificationStreamService);
  private readonly drafts = inject(DraftStore);
  private readonly feedback = inject(FeedbackService);

  /** Labels are Spanish keys (`tk`); the template translates them with the `t` pipe. */
  readonly navLinks = [
    { path: '/', icon: 'list', label: tk('Foros'), exact: true },
    { path: '/novedades', icon: 'rss', label: tk('Novedades'), exact: false },
    { path: '/calendario', icon: 'calendar', label: tk('Calendario'), exact: false, optional: true },
    { path: '/miembros', icon: 'users', label: tk('Miembros'), exact: false },
    { path: '/conectados', icon: 'user', label: tk('Conectados'), exact: false, optional: true },
    { path: '/etiquetas', icon: 'tag', label: tk('Etiquetas'), exact: false, optional: true },
    { path: '/clasificacion', icon: 'chart', label: tk('Clasificación'), exact: false, optional: true },
    { path: '/trofeos', icon: 'trophy', label: tk('Trofeos'), exact: false, optional: true },
    { path: '/ayuda', icon: 'book', label: tk('Ayuda'), exact: false, optional: true },
    { path: '/moderacion', icon: 'shield', label: tk('Moderación'), exact: false, staffOnly: true },
    { path: '/admin', icon: 'gear', label: 'Admin', exact: false, staffOnly: false },
  ];
  readonly i18n = inject(I18nService);
  readonly languagePreference = inject(LanguagePreferenceService);
  readonly languages = LANGS;

  visibleLinks(): { path: string; icon: string; label: string; exact: boolean; optional?: boolean }[] {
    return this.navLinks
      .filter((link) => link.staffOnly === undefined
        || (link.staffOnly ? this.auth.canModerate() : this.auth.isAdmin()))
      .map(({ path, icon, label, exact, optional }) => ({ path, icon, label, exact, optional }));
  }

  private readonly navSubscription: Subscription;

  constructor() {
    // Meta description + Open Graph that follow the route.
    inject(SeoService).start();
    // Focus on <main> and the title read aloud when the page changes.
    this.routeFocus.start();
    this.readingNudge.start();
    // The backend owns the session: validate the restored one at boot.
    this.auth.verifySession();
    this.notifications.refresh();
    this.refreshSanction();
    this.pollSubscription = interval(30000).subscribe(() => {
      if (document.visibilityState !== 'hidden') {
        this.notifications.refresh();
      }
    });
    this.sanctionSubscription = interval(60000).subscribe(() => {
      if (this.auth.isAuthenticated()) {
        this.refreshSanction();
      }
    });
    // Live pushes (SSE): the bell refreshes the moment something happens.
    this.streamSubscription = this.stream.events.subscribe(() => {
      this.notifications.refreshQuiet();
    });
    // A tab regaining focus revalidates the session against the backend.
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.auth.verifySession();
          this.notifications.refresh();
        }
      });
    }
    this.navSubscription = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.routerReady = true;
        this.currentPath.set(this.router.url.split('?')[0]);
        this.enforcePrivateMode();
        this.notifications.refresh();
        this.refreshSanction();
        // Presence heartbeat: tell the server which section we are viewing so
        // profiles can show "viewing …" like classic XenForo.
        if (this.auth.isAuthenticated()) {
          this.api.ping(sectionLabel(this.router.url)).subscribe({ error: () => undefined });
        }
      });
    this.api.site().subscribe({
      next: (config) => {
        this.site.set(config);
        this.siteUnavailable.set(false);
        this.persistSiteConfig(config);
        this.enforcePrivateMode();
      },
      error: () => {
        // The shell must not stay blank just because the public capability
        // document was not cached before the first offline visit. Reuse the
        // last known public configuration when it exists; otherwise fail
        // closed so an unknown/private board is never opened by the fallback.
        this.site.set(this.readPersistedSiteConfig() ?? OFFLINE_SITE_CONFIG);
        this.siteUnavailable.set(true);
        this.enforcePrivateMode();
      },
    });
  }

  private persistSiteConfig(config: SiteConfig): void {
    try {
      localStorage.setItem(SITE_CONFIG_STORAGE, JSON.stringify(config));
    } catch {
      // Private browsing can deny storage; the in-memory config is enough online.
    }
  }

  private readPersistedSiteConfig(): SiteConfig | null {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(SITE_CONFIG_STORAGE) ?? 'null');
      if (!raw || typeof raw !== 'object') {
        return null;
      }
      const candidate = raw as Partial<SiteConfig>;
      if ((candidate.accessMode !== 'PUBLIC' && candidate.accessMode !== 'PRIVATE')
          || typeof candidate.siteName !== 'string' || typeof candidate.tagline !== 'string'
          || typeof candidate.registrationOpen !== 'boolean' || typeof candidate.rulesText !== 'string') {
        return null;
      }
      return candidate as SiteConfig;
    } catch {
      return null;
    }
  }

  /**
   * Gate of the private board: while the administration keeps the access mode
   * on PRIVATE, a visitor without a session only ever sees the login screen.
   */
  /** Whether the router already completed its first navigation. */
  private routerReady = false;

  /**
   * Routed path as a signal: the private-mode gate is evaluated per
   * navigation, not only when the configuration or the session change.
   */
  private readonly currentPath = signal('');

  /** Category and thread pages remain part of the forum section. */
  readonly forumSection = computed(() => /^\/(?:c|t)\//.test(this.currentPath()));

  /**
   * Whether the routed content may mount at all right now. While the board is
   * private and there is no session, the outlet stays down so the protected
   * pages never boot (and never fire requests) until the login takes over.
   */
  readonly outletAllowed = computed(() => {
    const config = this.site();
    if (config === null) {
      return false;
    }
    if (config.accessMode !== 'PRIVATE' || this.auth.isAuthenticated()) {
      return true;
    }
    return this.currentPath() === '/login' || this.currentPath() === '/register';
  });

  private enforcePrivateMode(): void {
    const config = this.site();
    if (!this.routerReady) {
      // La configuración puede llegar antes que la navegación inicial;
      // decidir entonces arrancaría al visitante del destino que pidió.
      return;
    }
    this.currentPath.set(this.router.url.split('?')[0]);
    if (!config || config.accessMode !== 'PRIVATE' || this.auth.isAuthenticated()) {
      return;
    }
    const path = this.router.url.split('?')[0];
    if (path !== '/login' && path !== '/register') {
      void this.router.navigate(['/login']);
    }
  }

  ngOnDestroy(): void {
    this.pollSubscription.unsubscribe();
    this.navSubscription.unsubscribe();
    this.sanctionSubscription.unsubscribe();
    this.streamSubscription.unsubscribe();
  }

  /** Reloads the sanction gate state; cleared on logout. */
  refreshSanction(): void {
    if (!this.auth.isAuthenticated()) {
      this.sanction.set(null);
      return;
    }
    this.api.mySanction().subscribe({
      next: (view) => this.sanction.set(view.banned ? view : null),
      error: () => this.sanction.set(null),
    });
  }

  /** Icon and colour family of the bell disc, shared with the notifications page. */
  readonly notificationKind = notificationKind;
  readonly notificationDestination = (notification: AppNotification) => notificationLink(notification, this.auth.user()?.username);

  /** Marks every notification as read straight from the bell dropdown. */
  markAllFromBell(): void {
    this.notifications.markAllRead();
  }

  toggleBell(): void {
    this.bellOpen.update((open) => !open);
    if (this.bellOpen()) {
      this.menuOpen.set(false);
      this.navOpen.set(false);
      this.notifications.loadRecent();
    }
  }

  openNotification(notification: AppNotification): void {
    this.bellOpen.set(false);
    if (!notification.read) {
      this.notifications.markRead(notification.id);
    }
    const link = this.notificationDestination(notification);
    void this.router.navigate(link.commands, link.extras);
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
    if (this.menuOpen()) {
      this.bellOpen.set(false);
      this.navOpen.set(false);
    }
  }

  /**
   * Hamburguesa móvil. Hasta 2.141.5 compartía señal con el menú de la cuenta: en
   * móvil el avatar abría también la navegación, que se pintaba encima del
   * desplegable de la cuenta y dejaba «Cerrar sesión» y «Preferencias» sin acceso.
   */
  toggleNav(): void {
    this.navOpen.update((open) => !open);
    if (this.navOpen()) {
      this.bellOpen.set(false);
      this.menuOpen.set(false);
    }
  }

  toggleSearch(): void {
    this.searchOpen.update((open) => !open);
  }

  /** Navigates to the search results page. */
  /** Live dropdown of the header search: debounced, cancellable per keystroke. */
  onSearchInput(value: string): void {
    const term = value.trim();
    const sequence = ++this.quickSequence;
    if (term.length < 2) {
      this.quick.set(null);
      this.quickActive.set(-1);
      return;
    }
    this.api.quickSearch(term).subscribe({
      next: (result) => {
        if (sequence === this.quickSequence) {
          this.quick.set(result);
          this.quickActive.set(-1);
        }
      },
      error: () => {
        if (sequence === this.quickSequence) {
          this.quick.set(null);
        }
      },
    });
  }

  /** Keyboard support of the dropdown: arrows move, Enter opens, Escape closes. */
  onSearchKeydown(event: KeyboardEvent): void {
    const options = this.quickOptions();
    if (event.key === 'Escape') {
      this.quick.set(null);
      this.quickActive.set(-1);
      return;
    }
    if (options.length === 0) {
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const next = (this.quickActive() + delta + options.length + 1) % (options.length + 1);
      this.quickActive.set(next === options.length ? -1 : next);
    }
  }

  /** Opens the highlighted quick option (or the full search page). */
  openQuickOption(index: number): void {
    const option = this.quickOptions()[index];
    this.quick.set(null);
    if (!option) {
      return;
    }
    void this.router.navigate(option.kind === 'thread' ? ['/t', option.id] : ['/miembros', option.id]);
  }

  submitSearch(query: string): void {
    const term = query.trim();
    if (term.length >= 2) {
      this.searchOpen.set(false);
      this.menuOpen.set(false);
      this.navOpen.set(false);
      void this.router.navigate(['/busqueda'], { queryParams: { q: term } });
    }
  }

  /** Short "member since" date (e.g. "sep 2026") for the account popup. */
  memberSince(): string {
    const iso = this.auth.user()?.createdAt;
    if (!iso) {
      return '';
    }
    const date = new Date(iso);
    return `${this.i18n.t(MONTHS_SHORT[date.getMonth()])} ${date.getFullYear()}`;
  }

  logout(): void {
    this.auth.logout();
    // Every private trace dies with the session: drafts, feedback cards,
    // badges, sanction gate. Public content caches survive.
    this.drafts.clearAll();
    this.feedback.clear();
    this.notifications.refresh();
    this.sanction.set(null);
    this.bellOpen.set(false);
    this.menuOpen.set(false);
    this.navOpen.set(false);
    void this.router.navigate(['/']);
  }
}
