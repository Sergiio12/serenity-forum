import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthStore } from './core/auth-store';
import { ThemeService } from './core/theme.service';
import { ConfirmOutletComponent } from './shared/confirm-outlet/confirm-outlet.component';
import { ToastOutletComponent } from './shared/toast-outlet/toast-outlet.component';
import { AvatarComponent } from './shared/avatar/avatar.component';

/**
 * Application shell: header with navigation, search box, session menu, crisis banner and footer.
 */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ConfirmOutletComponent, ToastOutletComponent,
    AvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  private readonly router = inject(Router);
  readonly auth = inject(AuthStore);
  readonly theme = inject(ThemeService);
  readonly year = new Date().getFullYear();
  readonly searchOpen = signal(false);
  readonly menuOpen = signal(false);

  readonly navLinks = [
    { path: '/', label: 'Foros', exact: true },
    { path: '/novedades', label: 'Novedades', exact: false },
    { path: '/miembros', label: 'Miembros', exact: false },
    { path: '/trofeos', label: 'Trofeos', exact: false },
    { path: '/ayuda', label: 'Ayuda', exact: false },
    { path: '/moderacion', label: 'Moderación', exact: false, staffOnly: true },
    { path: '/admin', label: 'Admin', exact: false, staffOnly: false },
  ];

  visibleLinks(): { path: string; label: string; exact: boolean }[] {
    return this.navLinks
      .filter((link) => link.staffOnly === undefined
        || (link.staffOnly ? this.auth.isStaff() : this.auth.isAdmin()))
      .map(({ path, label, exact }) => ({ path, label, exact }));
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

  logout(): void {
    this.auth.logout();
    this.menuOpen.set(false);
    void this.router.navigate(['/']);
  }
}
