import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * 404 page.
 */
@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty-state notfound">
      <h1>404</h1>
      <h3>Esta página se ha tomado un día de descanso</h3>
      <p>Vuelve al <a routerLink="/">foro</a> cuando quieras, aquí estaremos. 🌱</p>
    </div>
  `,
  styles: [`
    .notfound h1 { font-size: 4rem; color: var(--panel-header); text-shadow: 0 2px 0 var(--line-strong); }
  `],
})
export class NotFoundComponent {}
