import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * 404 page. Besides the way home it offers the two things a lost visitor
 * usually wants: to search for what they were looking for and the handful
 * of sections most links point at.
 */
@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink, FormsModule, AppIconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty-state notfound">
      <p class="code" aria-hidden="true">404</p>
      <h1>{{ 'Esta página se ha tomado un día de descanso' | t }}</h1>
      <p>{{ 'La dirección no existe o el contenido se movió. Vuelve al' | t }} <a routerLink="/">{{ 'foro' | t }}</a> {{ 'cuando quieras, aquí estaremos.' | t }}</p>

      <form class="search" role="search" (submit)="search($event)">
        <label class="sr-only" for="notfound-q">{{ 'Buscar en el foro' | t }}</label>
        <input id="notfound-q" type="search" name="q" maxlength="200" [(ngModel)]="query" [attr.placeholder]="'¿Buscabas algo? Escríbelo aquí…' | t" />
        <button class="btn btn-primary" type="submit" [disabled]="!query().trim()">
          <app-icon name="search" [size]="14" /> {{ 'Buscar' | t }}
        </button>
      </form>

      <nav class="shortcuts" [attr.aria-label]="'Secciones del foro' | t">
        <a routerLink="/novedades"><app-icon name="rss" [size]="14" /> {{ 'Novedades' | t }}</a>
        <a routerLink="/miembros"><app-icon name="users" [size]="14" /> {{ 'Miembros' | t }}</a>
        <a routerLink="/ayuda"><app-icon name="heart" [size]="14" /> {{ 'Ayuda' | t }}</a>
      </nav>
    </div>
  `,
  styles: [`
    .notfound {
      max-width: 36rem; margin: 2.5rem auto; padding: 2.25rem 2rem 2rem;
      background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius-lg);
      box-shadow: var(--shadow-soft);
    }
    .code {
      font-family: var(--font-display); font-variation-settings: "opsz" 144;
      font-size: 5rem; font-weight: 600; line-height: 1; margin: 0; letter-spacing: -0.03em;
      background: linear-gradient(180deg, var(--accent-bright), color-mix(in srgb, var(--accent) 35%, var(--panel)));
      -webkit-background-clip: text; background-clip: text; color: transparent;
    }
    h1 { font-size: 1.4rem; color: var(--text-strong); margin: 0.6rem 0 0.4rem; }
    .search { display: flex; align-items: stretch; gap: 0.5rem; margin: 1.5rem 0 1.1rem; }
    .search input { flex: 1; min-width: 0; padding-block: 0.6rem; }
    .search .btn { min-height: 0; padding-block: 0.55rem; }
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
