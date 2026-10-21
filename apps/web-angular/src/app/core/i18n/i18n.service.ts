import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';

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

/** The languages that need a dictionary (every one but the source language). */
type Translated = Exclude<Lang, 'es'>;

/**
 * Each dictionary is its own chunk, fetched the first time its language is
 * asked for: a Spanish visitor (the common case) never downloads the English
 * one —some 140 kB of JSON, a fifth of the initial payload— and an English
 * visitor fetches it once, in parallel with the application, before the first
 * paint (`whenReady` in the app initializer). The `import()` keeps the
 * dictionary inside the build: hashed, precached by the worker, no CDN.
 */
const LOADERS: Readonly<Record<Translated, () => Promise<{ default: Dictionary }>>> = {
  en: () => import('../../../assets/i18n/en.json'),
};

/**
 * Interface language (ADR 0026). The source strings of the application are
 * Spanish and double as the keys: `t('Iniciar sesión')` returns the English
 * entry when English is on and the Spanish text itself otherwise, so a string
 * that is not translated yet degrades to Spanish instead of to a key. Each
 * dictionary is a lazy chunk of the build (see `LOADERS`): the start-up
 * waits for the one the visitor needs, so there is no flash of keys; the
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

  /** Dictionaries already fetched; a signal so every `t` pipe re-renders when one arrives. */
  private readonly dictionaries = signal<Partial<Record<Translated, Dictionary>>>({});
  private readonly loading = new Map<Translated, Promise<void>>();

  constructor() {
    effect(() => {
      this.document.documentElement.setAttribute('lang', this.lang());
    });
  }

  /**
   * Switches the language; unknown codes are ignored. The change is
   * immediate (`<html lang>`, the `Accept-Language` of the next request);
   * the texts follow as soon as the dictionary is in, which is at once when
   * it was fetched before. The promise resolves when the texts are in place.
   */
  set(lang: Lang): Promise<void> {
    if (!isLang(lang)) {
      return Promise.resolve();
    }
    this.lang.set(lang);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Private mode or storage full: the choice lasts the session.
    }
    return this.whenReady();
  }

  /**
   * Resolves once the dictionary of the current language is loaded; Spanish
   * needs none. The app initializer awaits it so the first paint is already
   * translated. A failed fetch (offline, a stale worker) leaves Spanish on
   * screen rather than blocking the start: the next switch retries.
   */
  whenReady(): Promise<void> {
    const lang = this.lang();
    if (lang === 'es' || this.dictionaries()[lang]) {
      return Promise.resolve();
    }
    let pending = this.loading.get(lang);
    if (!pending) {
      pending = LOADERS[lang]()
        .then((module) => {
          this.dictionaries.update((current) => ({ ...current, [lang]: module.default }));
        })
        .catch(() => undefined)
        .finally(() => this.loading.delete(lang));
      this.loading.set(lang, pending);
    }
    return pending;
  }

  /**
   * The text in the current language, with `{placeholders}` filled in. The
   * Spanish text is the key; a missing entry returns it unchanged (minus any
   * `||context`).
   */
  t(text: string, params?: I18nParams): string {
    const lang = this.lang();
    const translated = lang === 'es' ? sourceText(text) : (this.dictionaries()[lang]?.[text] ?? sourceText(text));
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
