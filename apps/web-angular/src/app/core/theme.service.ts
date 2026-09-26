import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

export type ThemeName = 'dark' | 'light';

const STORAGE_KEY = 'serenity.theme';

/**
 * Application-wide light/dark theme switcher backed by a signal and
 * persisted in localStorage. Applied through the `data-theme` attribute.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly current = signal<ThemeName>(this.restore());

  /** The window, when running in the browser. */
  window(): Window | null {
    return this.document.defaultView;
  }

  readonly theme = computed(() => this.current());

  constructor() {
    this.apply(this.current());
  }

  /** Toggles between the dark and the light palettes. */
  toggle(): void {
    this.apply(this.current() === 'dark' ? 'light' : 'dark');
  }

  /** Applies a concrete palette. */
  setTheme(name: ThemeName): void {
    this.apply(name);
  }

  private restore(): ThemeName {
    // Serene dark is the house style: only an explicit saved choice
    // (or a private-browsing storage failure) falls back to light.
    try {
      const stored = this.document.defaultView?.localStorage.getItem(STORAGE_KEY);
      return stored === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  }

  private apply(theme: ThemeName): void {
    this.current.set(theme);
    this.document.documentElement.setAttribute('data-theme', theme);
    this.syncThemeColor(theme);
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Storage may be unavailable (private mode); the signal still drives the UI.
    }
  }

  /**
   * Keeps the browser chrome (mobile status bar) in sync with --bg so a
   * white bar never frames the dark house style. Values mirror the
   * --bg token of each palette in styles.scss.
   */
  private syncThemeColor(theme: ThemeName): void {
    const meta = this.document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#171c19' : '#eef1ef');
    }
  }
}