import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/** How long a page gets to put its own title (the thread, the member) before the generic one is read. */
const TITLE_SETTLE_MS = 400;

/**
 * Qué pasa con el foco y con el lector de pantalla al cambiar de página dentro
 * de la SPA. Un enlace pulsado desaparece con la página anterior y el navegador
 * deja el foco en `<body>`: quien usa teclado vuelve a empezar desde la cabecera
 * y quien usa lector no oye que la página ha cambiado (WCAG 2.4.3, 4.1.3).
 *
 * En cada navegación que cambia de ruta —no al cambiar solo la pestaña, la
 * página o el ancla— el foco pasa al contenido principal (`<main tabindex=-1>`,
 * sin desplazar: el desplazamiento lo decide el router) y el título de la
 * página se escribe en una región viva cortés. Los componentes que enfocan algo
 * más concreto al cargar (un campo, el mensaje de un ancla) lo hacen después y
 * ganan.
 */
@Injectable({ providedIn: 'root' })
export class RouteFocusService {

  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  /** Texto de la región viva de navegación (`#route-announcer`). */
  readonly announcement = signal('');

  private lastPath: string | null = null;
  private pendingTitle: ReturnType<typeof setTimeout> | null = null;

  start(): void {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => this.onNavigated(event.urlAfterRedirects));
  }

  /** The route part of a URL: no query (tabs, pages) and no fragment (anchors). */
  static pathOf(url: string): string {
    return url.split(/[?#]/)[0];
  }

  private onNavigated(url: string): void {
    const path = RouteFocusService.pathOf(url);
    const first = this.lastPath === null;
    const changed = path !== this.lastPath;
    this.lastPath = path;
    if (first || !changed) {
      // The first load is the browser's own page load; a query or anchor change
      // is handled by whoever changed it (the tab, the pagination, the anchor).
      return;
    }
    this.focusMain();
    this.announceTitleSoon();
  }

  private focusMain(): void {
    const main = this.document.getElementById('main-content');
    if (!main) {
      return;
    }
    if (!main.hasAttribute('tabindex')) {
      main.setAttribute('tabindex', '-1');
    }
    main.focus({ preventScroll: true });
  }

  private announceTitleSoon(): void {
    if (this.pendingTitle !== null) {
      clearTimeout(this.pendingTitle);
    }
    this.pendingTitle = setTimeout(() => {
      this.pendingTitle = null;
      const title = this.document.title;
      // The same title twice would not be re-read: clear it first.
      this.announcement.set('');
      setTimeout(() => this.announcement.set(title), 0);
    }, TITLE_SETTLE_MS);
  }
}
