import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AppIconComponent } from '../../shared/icon/icon.component';

/**
 * 404 page. Besides the way home it offers the two things a lost visitor
 * usually wants: to search for what they were looking for and the handful
 * of sections most links point at.
 */
@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink, FormsModule, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty-state notfound">
      <p class="code" aria-hidden="true">404</p>
      <h1>Esta página se ha tomado un día de descanso</h1>
      <p>La dirección no existe o el contenido se movió. Vuelve al <a routerLink="/">foro</a> cuando quieras, aquí estaremos.</p>

      <form class="search" role="search" (submit)="search($event)">
        <label class="sr-only" for="notfound-q">Buscar en el foro</label>
        <input id="notfound-q" type="search" name="q" [(ngModel)]="query" placeholder="¿Buscabas algo? Escríbelo aquí…" />
        <button class="btn btn-primary" type="submit" [disabled]="!query().trim()">
          <app-icon name="search" [size]="14" /> Buscar
        </button>
      </form>

      <nav class="shortcuts" aria-label="Secciones del foro">
        <a routerLink="/novedades"><app-icon name="rss" [size]="14" /> Novedades</a>
        <a routerLink="/miembros"><app-icon name="users" [size]="14" /> Miembros</a>
        <a routerLink="/ayuda"><app-icon name="heart" [size]="14" /> Ayuda</a>
      </nav>
    </div>
  `,
  styles: [`
    .notfound { max-width: 34rem; margin: 2rem auto; }
    .code {
      font-size: 4rem; font-weight: 800; line-height: 1; margin: 0;
      color: var(--panel-header); text-shadow: 0 2px 0 var(--line-strong);
    }
    h1 { font-size: 1.3rem; color: var(--text-soft); margin: 0.6rem 0 0.4rem; }
    .search { display: flex; gap: 0.5rem; margin: 1.4rem 0 1rem; }
    .search input { flex: 1; min-width: 0; }
    .sr-only {
      position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
      clip: rect(0 0 0 0); white-space: nowrap; border: 0;
    }
    .shortcuts { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.4rem 1.2rem; font-size: 0.86rem; }
    .shortcuts a { display: inline-flex; align-items: center; gap: 0.3rem; }
  `],
})
export class NotFoundComponent {
  private readonly router = inject(Router);

  readonly query = signal('');

  /** Sends the visitor to the search page with what they typed. */
  search(event: Event): void {
    event.preventDefault();
    const q = this.query().trim();
    if (!q) {
      return;
    }
    void this.router.navigate(['/busqueda'], { queryParams: { q } });
  }
}
