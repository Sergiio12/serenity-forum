import { TestBed } from '@angular/core/testing';

import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    // El entorno real (index.html) siempre trae esta meta; jsdom no.
    if (!document.querySelector('meta[name="theme-color"]')) {
      const meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
  });

  it('starts in serene dark by default and persists the choice', () => {
    const theme = TestBed.inject(ThemeService);
    expect(theme.theme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('serenity.theme')).toBe('dark');
  });

  it('honours an explicit saved light theme', () => {
    localStorage.setItem('serenity.theme', 'light');
    const theme = TestBed.inject(ThemeService);
    expect(theme.theme()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('toggles to light and back to dark', () => {
    const theme = TestBed.inject(ThemeService);
    theme.toggle();
    expect(theme.theme()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem('serenity.theme')).toBe('light');

    theme.toggle();
    expect(theme.theme()).toBe('dark');
  });

  it('restores the stored theme on startup', () => {
    localStorage.setItem('serenity.theme', 'dark');
    const theme = TestBed.inject(ThemeService);
    expect(theme.theme()).toBe('dark');
  });

  it('keeps the browser chrome color in step with the palette', () => {
    const theme = TestBed.inject(ThemeService);
    const meta = document.querySelector('meta[name="theme-color"]');
    expect(meta?.getAttribute('content')).toBe('#171c19');

    theme.toggle();
    expect(meta?.getAttribute('content')).toBe('#eef1ef');

    theme.toggle();
    expect(meta?.getAttribute('content')).toBe('#171c19');
  });
});
