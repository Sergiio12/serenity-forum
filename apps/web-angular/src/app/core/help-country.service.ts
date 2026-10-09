import { Injectable, computed, signal } from '@angular/core';

import { detectCountryCode, HELP_COUNTRIES, HelpCountry, HelpWrite } from './help-countries';

export type { HelpWrite } from './help-countries';

/** Where the browser remembers the country picked on the help page. */
export const HELP_COUNTRY_KEY = 'serenity.help-country';

/** Dial-safe href: strips the display spaces of a phone number. */
export function telHref(tel: string): string {
  return `tel:${tel.replace(/\s/g, '')}`;
}

/** Text-safe href for a number that answers SMS, same spacing rule. */
export function smsHref(number: string): string {
  return `sms:${number.replace(/\s/g, '')}`;
}

/** The link that opens a written channel: SMS when the service is text-based, its web otherwise. */
export function writeHref(write: HelpWrite): string {
  return write.sms ? smsHref(write.sms) : (write.url ?? '/ayuda');
}

/**
 * The country whose crisis lines the whole SPA shows: the help page picks it
 * and every crisis notice (footer, entry pages, support card, sanction gate)
 * reads it from here, so a member in Bogotá is not told to call a Spanish
 * number. A comfort preference of this browser, not account data: it is never
 * sent to the server. The first guess comes from the device timezone.
 */
@Injectable({ providedIn: 'root' })
export class HelpCountryService {
  /** All countries with verified lines, in selector order. */
  readonly countries = HELP_COUNTRIES;

  /** Selected country code (persisted per browser). */
  readonly countryCode = signal(initialCountryCode());

  /** Selected country object: drives banners and resource lists. */
  readonly country = computed<HelpCountry>(
    () => HELP_COUNTRIES.find((c) => c.code === this.countryCode()) ?? HELP_COUNTRIES[0],
  );

  /** Picks a country and remembers it in this browser. */
  setCountry(code: string): void {
    if (!HELP_COUNTRIES.some((c) => c.code === code)) {
      return;
    }
    this.countryCode.set(code);
    try {
      localStorage.setItem(HELP_COUNTRY_KEY, code);
    } catch {
      // Private mode: the picker simply resets on reload.
    }
  }
}

function initialCountryCode(): string {
  try {
    const saved = localStorage.getItem(HELP_COUNTRY_KEY);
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
