import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { HelpCountryService, telHref } from '../../core/help-country.service';

/**
 * The one-line crisis notice ("¿Necesitas ayuda urgente? Llama al …") with
 * the numbers of the country chosen on the help page, so the footer, the
 * entry pages and the sanction gate stop assuming Spain. Renders inline text
 * inside whatever paragraph the caller styles.
 *
 * - `lead`: the opening words; the sentence continues with "llama al …".
 * - `helpLink`: appends " · recursos de ayuda" pointing at the help page.
 * - `variant="number"`: just "la línea 024" (or a link to the help page when
 *   the country has no single number), to finish a sentence of the caller.
 */
@Component({
  selector: 'app-crisis-line',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (variant() === 'number') {
      @if (crisisTel(); as tel) {
        la línea <a [href]="href(tel)">{{ tel }}</a>
      } @else {
        la línea de crisis de su país (<a routerLink="/ayuda">recursos de ayuda</a>)}
    } @else {
      {{ lead() }}
      @if (crisisTel(); as tel) {
        Llama al <strong><a [href]="href(tel)">{{ tel }}</a></strong> ({{ country().crisis.note }})
        @if (country().emergency !== tel) {
          o al <strong><a [href]="href(country().emergency)">{{ country().emergency }}</a></strong>
        }
      } @else {
        Llama al <strong><a [href]="href(country().emergency)">{{ country().emergency }}</a></strong>
        (emergencias) o busca la línea de tu país en <a routerLink="/ayuda">recursos de ayuda</a>
      }
      @if (helpLink() && crisisTel()) {
        · <a routerLink="/ayuda">recursos de ayuda</a>
      }
    }
  `,
})
export class CrisisLineComponent {
  readonly lead = input('¿Necesitas ayuda urgente?');
  readonly helpLink = input(false);
  readonly variant = input<'sentence' | 'number'>('sentence');

  private readonly helpCountry = inject(HelpCountryService);

  protected readonly country = this.helpCountry.country;
  protected readonly crisisTel = computed(() => this.country().crisis.tel);

  protected href(tel: string): string {
    return telHref(tel);
  }
}
