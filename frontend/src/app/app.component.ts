import { ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, inject, signal, viewChild, computed } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription, filter, interval } from 'rxjs';

import { AuthStore } from './core/auth-store';
import { ForumApi } from './core/forum-api.service';
import { AppNotification, Page, SanctionView, SiteConfig } from './core/models/api.models';
import { ThemeService } from './core/theme.service';
import { ConfirmOutletComponent } from './shared/confirm-outlet/confirm-outlet.component';
import { ToastOutletComponent } from './shared/toast-outlet/toast-outlet.component';
import { MemberHoverOutletComponent } from './shared/member-hover/member-hover-outlet.component';
import { AvatarComponent } from './shared/avatar/avatar.component';
import { AppIconComponent } from './shared/icon/icon.component';
import { SanctionGateComponent } from './features/sanction/sanction-gate.component';

/**
 * Application shell: header with navigation, search box, session menu, crisis banner and footer.
 */
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [AppIconComponent, RouterOutlet, RouterLink, RouterLinkActive, ConfirmOutletComponent, ToastOutletComponent,
    MemberHoverOutletComponent,
    AvatarComponent,
    AppIconComponent,
    SanctionGateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnDestroy {

  readonly showBackToTop = signal(false);

  /** Identity of the board, editable by the administration. */
  readonly site = signal<SiteConfig | null>(null);

  @HostListener('window:scroll')
  onScroll(): void {
    this.showBackToTop.set(window.scrollY > 400);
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

  /** Pressing "/" anywhere jumps to the search box, like Discourse. */
  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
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

  readonly auth = inject(AuthStore);
  readonly theme = inject(ThemeService);
  readonly year = new Date().getFullYear();
  readonly searchOpen = signal(false);
  readonly menuOpen = signal(false);
  readonly unread = signal(0);
  readonly msgUnread = signal(0);
  readonly bellOpen = signal(false);
  readonly recent = signal<AppNotification[]>([]);
  readonly sanction = signal<SanctionView | null>(null);

  readonly navLinks = [
    { path: '/', label: 'Foros', exact: true },
    { path: '/novedades', label: 'Novedades', exact: false },
    { path: '/miembros', label: 'Miembros', exact: false },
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
    this.refreshUnread();
    this.refreshSanction();
    this.pollSubscription = interval(30000).subscribe(() => {
      if (this.auth.isAuthenticated() && !this.bellOpen()) {
        this.refreshUnread();
      }
    });
    this.sanctionSubscription = interval(60000).subscribe(() => {
      if (this.auth.isAuthenticated()) {
        this.refreshSanction();
      }
    });
    this.navSubscription = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.routerReady = true;
        this.currentPath.set(this.router.url.split('?')[0]);
        this.enforcePrivateMode();
        this.refreshUnread();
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

  toggleBell(): void {
    this.bellOpen.update((open) => !open);
    if (this.bellOpen()) {
      this.menuOpen.set(false);
      this.api.notifications(0, 8).subscribe((page: Page<AppNotification>) => this.recent.set(page.items));
    }
  }

  openNotification(notification: AppNotification): void {
    this.bellOpen.set(false);
    if (!notification.read) {
      this.api.markNotificationRead(notification.id).subscribe(() => this.refreshUnread());
    }
    if (notification.threadId !== null) {
      if (notification.type === 'MESSAGE') {
        void this.router.navigate(['/mensajes', notification.threadId]);
      } else {
        void this.router.navigate(['/t', notification.threadId]);
      }
    }
  }

  private refreshUnread(): void {
    if (!this.auth.isAuthenticated()) {
      this.unread.set(0);
      this.msgUnread.set(0);
      return;
    }
    this.api.unreadCount().subscribe({
      next: (result) => this.unread.set(result.count),
      error: () => this.unread.set(0),
    });
    this.api.unreadConversations().subscribe({
      next: (result) => this.msgUnread.set(result.count),
      error: () => this.msgUnread.set(0),
    });
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  toggleSearch(): void {
    this.searchOpen.update((open) => !open);
  }

  /** Navigates to the search results page. */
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
    this.menuOpen.set(false);
    void this.router.navigate(['/']);
  }
}
