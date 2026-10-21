import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { AuthStore } from '../auth-store';
import { I18nService } from './i18n.service';
import { LanguagePreferenceService } from './language-preference.service';

describe('LanguagePreferenceService', () => {
  const put = jest.fn();
  const auth = { isAuthenticated: jest.fn(), setLang: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: { put } },
        { provide: AuthStore, useValue: auth },
      ],
    });
  });

  afterEach(() => TestBed.inject(I18nService).set('es'));

  it('an anonymous visitor only changes this browser', () => {
    auth.isAuthenticated.mockReturnValue(false);
    TestBed.inject(LanguagePreferenceService).choose('en');
    expect(TestBed.inject(I18nService).lang()).toBe('en');
    expect(put).not.toHaveBeenCalled();
  });

  it('a member also saves the choice in the account', () => {
    auth.isAuthenticated.mockReturnValue(true);
    put.mockReturnValue(of({ lang: 'en' }));
    TestBed.inject(LanguagePreferenceService).choose('en');
    expect(put).toHaveBeenCalledWith('/api/members/me/settings', { lang: 'en' });
    expect(auth.setLang).toHaveBeenCalledWith('en');
    expect(TestBed.inject(I18nService).lang()).toBe('en');
  });

  it('when saving fails the screen keeps the new language and nothing breaks', () => {
    auth.isAuthenticated.mockReturnValue(true);
    put.mockReturnValue(throwError(() => ({ status: 503 })));
    TestBed.inject(LanguagePreferenceService).choose('en');
    expect(auth.setLang).not.toHaveBeenCalled();
    expect(TestBed.inject(I18nService).lang()).toBe('en');
  });
});
