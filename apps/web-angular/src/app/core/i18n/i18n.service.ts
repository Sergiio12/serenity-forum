import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';

import en from '../../../assets/i18n/en.json';

/** Languages the interface can show. Spanish is the source language of every string. */
export type Lang = 'es' | 'en';

/** The selector's options, in the order they are offered. */
export const LANGS: ReadonlyArray<{ code: Lang; label: string }> = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'English' },
];

/** Where the choice lives in the browser; anonymous visitors keep it too. */
export const LANG_STORAGE_KEY = 'serenity.lang';

/**
 * Marks a Spanish string as a translation key where it cannot be translated
 * yet (static tables, labels resolved later by the `t` pipe). Identity at
 * runtime; `tools/i18n-map` reads it to keep the dictionaries complete.
 */
export function tk(text: string): string {
  return text;
}

/** Values a dictionary entry may interpolate: `{name}` placeholders (nullish → empty). */
export type I18nParams = Record<string, string | number | null | undefined>;

/** Spanish source text → translation. Spanish needs no dictionary: the text is the key. */
type Dictionary = Readonly<Record<string, string>>;

const DICTIONARIES: Readonly<Record<Exclude<Lang, 'es'>, Dictionary>> = { en };

/**
 * Interface language (ADR 0026). The source strings of the application are
 * Spanish and double as the keys: `t('Iniciar sesión')` returns the English
 * entry when English is on and the Spanish text itself otherwise, so a string
 * that is not translated yet degrades to Spanish instead of to a key. The
 * dictionaries ship with the bundle (no request, no flash of keys), the
 * choice persists in `localStorage` and is reflected in `<html lang>`.
 * Spanish stays the default until the English coverage is complete; English
 * is something the person turns on.
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly document = inject(DOCUMENT);

  /** The language in force. */
  readonly lang = signal<Lang>(readStoredLang());

  /** True when the interface is not in its source language. */
  readonly translated = computed(() => this.lang() !== 'es');

  /** BCP-47 locale for `Intl` formatting (dates, numbers) in the current language. */
  readonly locale = computed(() => (this.lang() === 'en' ? 'en-GB' : 'es-ES'));

  constructor() {
    effect(() => {
      this.document.documentElement.setAttribute('lang', this.lang());
    });
  }

  /** Switches the language; unknown codes are ignored. */
  set(lang: Lang): void {
    if (!LANGS.some((option) => option.code === lang)) {
      return;
    }
    this.lang.set(lang);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Private mode or storage full: the choice lasts the session.
    }
  }

  /**
   * The text in the current language, with `{placeholders}` filled in. The
   * Spanish text is the key; a missing entry returns it unchanged.
   */
  t(text: string, params?: I18nParams): string {
    const lang = this.lang();
    const translated = lang === 'es' ? text : (DICTIONARIES[lang][text] ?? text);
    return params ? interpolate(translated, params) : translated;
  }
}

/** Signature of `I18nService.t`, for helpers that format text outside a component. */
export type Translate = (text: string, params?: I18nParams) => string;

/** The source text with its placeholders filled: what `t` returns when nothing is translated. */
export const untranslated: Translate = (text, params) => (params ? interpolate(text, params) : text);

function interpolate(text: string, params: I18nParams): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key] ?? '') : match,
  );
}

function readStoredLang(): Lang {
  try {
    const stored = localStorage.getItem(LANG_STORAGE_KEY);
    return LANGS.some((option) => option.code === stored) ? (stored as Lang) : 'es';
  } catch {
    return 'es';
  }
}
