import { TestBed } from '@angular/core/testing';

import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('starts dark and persists the choice', () => {
    const theme = TestBed.inject(ThemeService);
    expect(theme.theme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('serenity.theme')).toBe('dark');
  });

  it('toggles to light and back', () => {
    const theme = TestBed.inject(ThemeService);
    theme.toggle();
    expect(theme.theme()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem('serenity.theme')).toBe('light');

    theme.toggle();
    expect(theme.theme()).toBe('dark');
  });

  it('restores the stored theme on startup', () => {
    localStorage.setItem('serenity.theme', 'light');
    const theme = TestBed.inject(ThemeService);
    expect(theme.theme()).toBe('light');
  });
});
