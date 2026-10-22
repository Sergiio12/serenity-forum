import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { AppIconComponent } from '../icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../busy/busy.directive';

/**
 * Lo que ve quien llega a una página o pestaña cuya carga falló por la red o
 * por el servidor (no un 404, que tiene su propio estado): qué no llegó, una
 * pista y «Reintentar» que repite la carga sin recargar la página. El título
 * es `h1` cuando el estado es toda la página (hilo, perfil) y `h2` cuando
 * cuelga del título de la pantalla (una pestaña de consola).
 */
@Component({
  selector: 'app-load-error',
  standalone: true,
  imports: [BusyDirective, AppIconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty-state load-error">
      <app-icon name="warn" [size]="26" aria-hidden="true" />
      @if (level() === 1) {
        <h1>{{ title() }}</h1>
      } @else {
        <h2>{{ title() }}</h2>
      }
      <p>{{ hint() ?? ('Comprueba tu conexión y vuelve a intentarlo.' | t) }}</p>
      <button class="btn btn-ghost" type="button" [appBusy]="busy()" (click)="retry.emit()">
        {{ 'Reintentar' | t }}
      </button>
    </div>
  `,
})
export class LoadErrorComponent {
  /** What did not arrive, already translated («No pudimos cargar el hilo»). */
  readonly title = input.required<string>();
  /** Second line; the default blames the connection. */
  readonly hint = input<string | null>(null);
  /** 1 when the panel is the whole page, 2 under the page title. */
  readonly level = input<1 | 2>(2);
  /** Disables «Reintentar» while the retry is in flight. */
  readonly busy = input(false);
  readonly retry = output<void>();
}
