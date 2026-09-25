import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { detectCountryCode, HELP_COUNTRIES, HelpCountry } from './help-resources.data';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { AppIconComponent } from '../../shared/icon/icon.component';

/**
 * Help page: community rules and mental-health resources, now filtered by
 * country. The choice lives in this browser (comfort, not account data) and
 * the first guess comes from the device timezone.
 */
@Component({
  selector: 'app-help',
  standalone: true,
  imports: [RouterLink, BreadcrumbsComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './help.component.html',
  styleUrl: './help.component.scss',
})
export class HelpComponent {
  private static readonly STORAGE_KEY = 'serenity.help-country';

  private readonly api = inject(ForumApi);

  /** Rules written by the administration, once loaded. */
  readonly customRules = signal('');

  /** All countries with verified lines, in selector order. */
  readonly countries = HELP_COUNTRIES;

  /** Selected country code (persisted per browser). */
  readonly countryCode = signal(this.initialCountryCode());

  /** Selected country object: drives banner and resource list. */
  readonly country = computed<HelpCountry>(
    () => HELP_COUNTRIES.find((c) => c.code === this.countryCode()) ?? HELP_COUNTRIES[0],
  );

  constructor() {
    this.api.site().subscribe({
      next: (config) => this.customRules.set(config.rulesText.trim()),
      error: () => undefined,
    });
  }

  /** Dial-safe href: strips display spaces from a phone number. */
  telHref(tel: string): string {
    return `tel:${tel.replace(/\s/g, '')}`;
  }

  /** Picks a country and remembers it in this browser. */
  setCountry(code: string): void {
    this.countryCode.set(code);
    try {
      localStorage.setItem(HelpComponent.STORAGE_KEY, code);
    } catch {
      // Private mode: the picker simply resets on reload.
    }
  }

  private initialCountryCode(): string {
    try {
      const saved = localStorage.getItem(HelpComponent.STORAGE_KEY);
      if (saved && HELP_COUNTRIES.some((c) => c.code === saved)) {
        return saved;
      }
    } catch {
      // Storage unavailable: fall through to the timezone guess.
    }
    let zone = '';
    try {
      zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    } catch {
      zone = '';
    }
    return detectCountryCode(zone);
  }

  readonly rules = [
    'Respeta siempre a las demás personas: sin juicios, burlas ni ataques.',
    'Comparte experiencias, no diagnósticos ni tratamientos: eso lo hace el personal sanitario.',
    'Cuida la privacidad: no publiques datos personales tuyos ni de terceros.',
    'Si alguien habla de hacerse daño, dile que llame a la línea de crisis de su país y avisa a la moderación.',
    'Sin spam ni promociones: este es un espacio para cuidarnos, no para vender.',
  ];
}
