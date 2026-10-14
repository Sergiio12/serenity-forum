import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';

import en from '../../../assets/i18n/en.json';

/** Languages the interface can show. Spanish is the source language of every string. */
export type Lang = 'es' | 'en';

/** The selector's options, in the order they are offered. */
export const LANGS: ReadonlyArray<{ code: Lang; label: string }> = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'English' },
];

/** Whether a value (a stored string, a field of the API) names a language the interface speaks. */
export function isLang(value: unknown): value is Lang {
  return LANGS.some((option) => option.code === value);
}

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

/**
 * Separator of a disambiguating context inside a key: `'Registro||bitácora'`.
 * The same Spanish word can need different translations («Registro» is both
 * the sign-up button and the moderation log); the dictionary indexes the full
 * key and Spanish shows only what precedes the separator.
 */
export const CONTEXT_SEPARATOR = '||';

/** The Spanish text of a key, without its context. */
export function sourceText(key: string): string {
  const at = key.indexOf(CONTEXT_SEPARATOR);
  return at < 0 ? key : key.slice(0, at);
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
 * Without a stored choice the browser's preferred languages decide (the first
 * one the forum speaks); Spanish is the fallback.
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
    if (!isLang(lang)) {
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
   * Spanish text is the key; a missing entry returns it unchanged (minus any
   * `||context`).
   */
  t(text: string, params?: I18nParams): string {
    const lang = this.lang();
    const translated = lang === 'es' ? sourceText(text) : (DICTIONARIES[lang][text] ?? sourceText(text));
    return params ? interpolate(translated, params) : translated;
  }
}

/** Signature of `I18nService.t`, for helpers that format text outside a component. */
export type Translate = (text: string, params?: I18nParams) => string;

/** The source text with its placeholders filled: what `t` returns when nothing is translated. */
export const untranslated: Translate = (text, params) =>
  (params ? interpolate(sourceText(text), params) : sourceText(text));

function interpolate(text: string, params: I18nParams): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key] ?? '') : match,
  );
}

function readStoredLang(): Lang {
  try {
    const stored = localStorage.getItem(LANG_STORAGE_KEY);
    if (isLang(stored)) {
      return stored;
    }
  } catch {
    // Private mode or storage unavailable: fall through to the browser's preference.
  }
  return browserLang();
}

/** The first browser language the forum speaks (`en-US` → `en`), Spanish otherwise. */
export function browserLang(preferred: readonly string[] = navigator.languages ?? [navigator.language]): Lang {
  for (const tag of preferred) {
    const base = (tag ?? '').toLowerCase().split('-')[0];
    const match = LANGS.find((option) => option.code === base);
    if (match) {
      return match.code;
    }
  }
  return 'es';
}
