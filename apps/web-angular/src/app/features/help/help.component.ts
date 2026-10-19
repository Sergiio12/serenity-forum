import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { HelpCountryService, smsHref, telHref } from '../../core/help-country.service';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { tk } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';

/**
 * Help page: community rules and mental-health resources filtered by
 * country. The choice lives in `HelpCountryService` (this browser, not the
 * account) and every crisis notice of the SPA follows it.
 */
@Component({
  selector: 'app-help',
  standalone: true,
  imports: [TPipe, RouterLink, BreadcrumbsComponent, AppIconComponent, IllustrationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './help.component.html',
  styleUrl: './help.component.scss',
})
export class HelpComponent {
  private readonly api = inject(ForumApi);
  private readonly helpCountry = inject(HelpCountryService);

  /** Rules written by the administration, once loaded. */
  readonly customRules = signal('');
  /** Whether «¿Olvidaste tu contraseña?» has a mail behind it (ADR 0036). */
  readonly passwordResetAvailable = signal(false);
  /** Address of the team for whoever cannot sign in (ADR 0037); empty when not configured. */
  readonly contactEmail = signal('');

  /** All countries with verified lines, in selector order. */
  readonly countries = this.helpCountry.countries;

  /** Selected country code (persisted per browser, shared with every crisis notice). */
  readonly countryCode = this.helpCountry.countryCode;

  /** Selected country object: drives banner and resource list. */
  readonly country = this.helpCountry.country;

  constructor() {
    this.api.site().subscribe({
      next: (config) => {
        this.customRules.set(config.rulesText.trim());
        this.passwordResetAvailable.set(config.passwordResetAvailable === true);
        this.contactEmail.set(config.contactEmail?.trim() ?? '');
      },
      error: () => undefined,
    });
  }

  /** Dial-safe href: strips display spaces from a phone number. */
  telHref(tel: string): string {
    return telHref(tel);
  }

  /** A plain `mailto:` to the team address, so the mail app opens with it filled in. */
  mailHref(address: string): string {
    return 'mailto:' + address;
  }

  smsHref(number: string): string {
    return smsHref(number);
  }

  /** «988lifeline.org/chat» instead of the full address, for the resource rows. */
  shortUrl(url: string): string {
    return url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  }

  /** Picks a country and remembers it in this browser. */
  setCountry(code: string): void {
    this.helpCountry.setCountry(code);
  }

  readonly rules = [
    tk('Respeta siempre a las demás personas: sin juicios, burlas ni ataques.'),
    tk('Comparte experiencias, no diagnósticos ni tratamientos: eso lo hace el personal sanitario.'),
    tk('Cuida la privacidad: no publiques datos personales tuyos ni de terceros.'),
    tk('Si alguien habla de hacerse daño, dile que llame a la línea de crisis de su país y avisa a la moderación.'),
    tk('Sin spam ni promociones: este es un espacio para cuidarnos, no para vender.'),
    tk('Serenity es una comunidad para personas de 16 años o más. Si tienes menos, las líneas de ayuda de esta página también te atienden; en España, la Fundación ANAR está pensada para ti.'),
  ];
}
