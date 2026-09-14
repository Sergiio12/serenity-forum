import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, inject, signal, viewChild, computed } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription, filter, interval } from 'rxjs';

import { AuthStore } from './core/auth-store';
import { ForumApi } from './core/forum-api.service';
import { AppNotification, QuickResults, SanctionView, SiteConfig } from './core/models/api.models';
import { ThemeService } from './core/theme.service';
import { ConfirmOutletComponent } from './shared/confirm-outlet/confirm-outlet.component';
import { FeedbackOutletComponent } from './shared/feedback-outlet/feedback-outlet.component';
import { NotificationStore } from './core/notification-store';
import { NotificationStreamService } from './core/notification-stream.service';
import { DraftStore } from './core/draft-store';
import { FeedbackService } from './core/feedback.service';
import { MemberHoverOutletComponent } from './shared/member-hover/member-hover-outlet.component';
import { SeoService } from './core/seo.service';
import { AvatarComponent } from './shared/avatar/avatar.component';
import { AppIconComponent } from './shared/icon/icon.component';
import { SanctionGateComponent } from './features/sanction/sanction-gate.component';
import { RelativeTimePipe } from './shared/relative-time/relative-time.pipe';

/**
 * Application shell: header with navigation, search box, session menu, crisis banner and footer.
 */
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Icon per notification type, shared with the full notifications page. */
const NOTIFICATION_ICONS: Record<string, string> = {
  REPLY: 'reply',
  LIKE: 'heart',
  MESSAGE: 'mail',
  PROFILE_POST: 'message',
  THREAD_MODERATED: 'shield',
  SANCTION: 'lock',
  SANCTION_LIFTED: 'unlock',
  ROLE_CHANGE: 'medal',
  REPORT_CLOSED: 'flag',
  MENTION: 'at',
  FOLLOW: 'users',
  WARNING: 'warn',
  APPEAL_FILED: 'restore',
  APPEAL_RESOLVED: 'check',
};

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [AppIconComponent, RouterOutlet, RouterLink, RouterLinkActive, ConfirmOutletComponent, FeedbackOutletComponent,
    MemberHoverOutletComponent, RelativeTimePipe,
    AvatarComponent,
    AppIconComponent,
    SanctionGateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnDestroy {

  private readonly document = inject(DOCUMENT);

  readonly showBackToTop = signal(false);
  readonly scrolled = signal(false);

  /** Calm mode: less motion and color for sensitive moments. */
  readonly calm = signal(false);

  /** Identity of the board, editable by the administration. */
  readonly site = signal<SiteConfig | null>(null);

  /** Flips calm mode and remembers the choice in this browser. */
  toggleCalm(): void {
    const next = !this.calm();
    this.calm.set(next);
    this.document.defaultView?.localStorage.setItem('serenity.calm', next ? '1' : '0');
    this.applyCalm(next);
  }

  private applyCalm(on: boolean): void {
    this.document.documentElement.classList.toggle('calm-mode', on);
  }

  @HostListener('window:scroll')
  onScroll(): void {
    this.showBackToTop.set(window.scrollY > 400);
    this.scrolled.set(window.scrollY > 8);
  }

  /** Human label of the section behind a router URL, for "viewing …". */
  private sectionLabel(url: string): string {
    if (url === '/' || url.startsWith('/?')) {
      return 'la portada del foro';
    }
    if (url.startsWith('/miembros')) {
      return url.split('/').length > 2 ? 'un perfil de miembro' : 'la lista de miembros';
    }
    if (url.startsWith('/t/')) {
      return 'un hilo';
    }
    if (url.startsWith('/mensajes') || url.startsWith('/conversaciones')) {
      return 'la mensajería privada';
    }
    if (url.startsWith('/buscar')) {
      return 'el buscador';
    }
    if (url.startsWith('/notificaciones')) {
      return 'sus notificaciones';
    }
    if (url.startsWith('/novedades')) {
      return 'las novedades';
    }
    if (url.startsWith('/vigilados')) {
      return 'sus hilos vigilados';
    }
    if (url.startsWith('/marcadores')) {
      return 'sus marcadores';
    }
    if (url.startsWith('/lideres') || url.startsWith('/trofeos')) {
      return 'la tabla de líderes';
    }
    if (url.startsWith('/conectados')) {
      return 'quién está en línea';
    }
    if (url.startsWith('/etiquetas')) {
      return 'las etiquetas';
    }
    if (url.startsWith('/ayuda')) {
      return 'la página de ayuda';
    }
    if (url.startsWith('/admin') || url.startsWith('/moderacion')) {
      return 'el panel de administración';
    }
    if (url.startsWith('/ajustes')) {
      return 'sus ajustes';
    }
    if (url.startsWith('/c/')) {
      return 'un foro';
    }
    return 'el foro';
  }

  /** Closes the header popovers when the click lands outside of them. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }
    if (this.bellOpen() && !target.closest('.bell-menu')) {
      this.bellOpen.set(false);
    }
    if (this.menuOpen() && !target.closest('.user-menu') && !target.closest('.nav-toggle')
        && !target.closest('.main-nav')) {
      this.menuOpen.set(false);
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
      this.bellOpen.set(false);
      this.menuOpen.set(false);
      this.searchOpen.set(false);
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
  readonly theme = inject(ThemeService);
  readonly year = new Date().getFullYear();
  readonly searchOpen = signal(false);
  readonly menuOpen = signal(false);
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
        detail: thread.replyCount === 1 ? '1 respuesta' : thread.replyCount + ' respuestas',
      })),
      ...result.members.map((member) => ({
        kind: 'member' as const, id: member.username, label: member.username,
        detail: member.role === 'ADMIN' ? 'Administración' : member.role === 'STAFF' ? 'Equipo' : 'Miembro',
      })),
    ];
  });
  readonly sanction = signal<SanctionView | null>(null);

  /** Single source of truth for badges and the bell dropdown. */
  readonly notifications = inject(NotificationStore);
  private readonly stream = inject(NotificationStreamService);
  private readonly drafts = inject(DraftStore);
  private readonly feedback = inject(FeedbackService);

  readonly navLinks = [
    { path: '/', label: 'Foros', exact: true },
    { path: '/novedades', label: 'Novedades', exact: false },
    { path: '/miembros', label: 'Miembros', exact: false },
    { path: '/conectados', label: 'Conectados', exact: false, optional: true },
    { path: '/etiquetas', label: 'Etiquetas', exact: false, optional: true },
    { path: '/clasificacion', label: 'Clasificación', exact: false, optional: true },
    { path: '/trofeos', label: 'Trofeos', exact: false, optional: true },
    { path: '/ayuda', label: 'Ayuda', exact: false, optional: true },
    { path: '/moderacion', label: 'Moderación', exact: false, staffOnly: true },
    { path: '/admin', label: 'Admin', exact: false, staffOnly: false },
  ];

  visibleLinks(): { path: string; label: string; exact: boolean; optional?: boolean }[] {
    return this.navLinks
      .filter((link) => link.staffOnly === undefined
        || (link.staffOnly ? this.auth.isStaff() : this.auth.isAdmin()))
      .map(({ path, label, exact, optional }) => ({ path, label, exact, optional }));
  }

  private readonly navSubscription: Subscription;

  constructor() {
    // Meta description + Open Graph that follow the route.
    inject(SeoService).start();
    // Calm mode persists per browser: apply it before first paint of views.
    const savedCalm = this.document.defaultView?.localStorage.getItem('serenity.calm') === '1';
    this.calm.set(savedCalm);
    this.applyCalm(savedCalm);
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
          this.api.ping(this.sectionLabel(this.router.url)).subscribe({ error: () => undefined });
        }
      });
  this.api.site().subscribe({
    next: (config) => {
      this.site.set(config);
      this.enforcePrivateMode();
    },
    // Sin configuración no hay modo privado que aplicar: se sigue con los
    // valores por defecto y la cabecera lo dirá en su propio aviso.
    error: () => undefined,
  });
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

  notificationIcon(type: string): string {
    return NOTIFICATION_ICONS[type] ?? 'bell';
  }

  /** Color family of the bell disc, per notification type. */
  notificationTone(type: string): string {
    if (type === 'LIKE') { return 'tone-like'; }
    if (type === 'REPLY' || type === 'MENTION' || type === 'PROFILE_POST') { return 'tone-reply'; }
    if (type === 'MESSAGE') { return 'tone-message'; }
    if (type === 'THREAD_MODERATED' || type === 'SANCTION' || type === 'WARNING') { return 'tone-mod'; }
    if (type === 'SANCTION_LIFTED' || type === 'APPEAL_RESOLVED' || type === 'REPORT_CLOSED') { return 'tone-ok'; }
    if (type === 'ROLE_CHANGE' || type === 'FOLLOW') { return 'tone-social'; }
    return 'tone-neutral';
  }

  /** Marks every notification as read straight from the bell dropdown. */
  markAllFromBell(): void {
    this.notifications.markAllRead();
  }

  toggleBell(): void {
    this.bellOpen.update((open) => !open);
    if (this.bellOpen()) {
      this.menuOpen.set(false);
      this.notifications.loadRecent();
    }
  }

  openNotification(notification: AppNotification): void {
    this.bellOpen.set(false);
    if (!notification.read) {
      this.notifications.markRead(notification.id);
    }
    if (notification.threadId !== null) {
      if (notification.type === 'MESSAGE') {
        void this.router.navigate(['/mensajes', notification.threadId]);
      } else {
        void this.router.navigate(['/t', notification.threadId]);
      }
    }
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
    if (this.menuOpen()) {
      this.bellOpen.set(false);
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
    return `${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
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
    void this.router.navigate(['/']);
  }
}
