import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { AuthStore } from '../auth-store';
import { UserSettings } from '../models/api.models';
import { I18nService, Lang } from './i18n.service';

/**
 * What the language selector calls. The choice always applies to this
 * browser at once; when a member is signed in it is also saved in the
 * account (ADR 0027), so it follows them to other browsers and the forum
 * writes its emails in that language. If saving fails the screen keeps the
 * new language and the account keeps the previous one: nothing to retry by
 * hand, the next click tries again.
 */
@Injectable({ providedIn: 'root' })
export class LanguagePreferenceService {
  private readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthStore);
  private readonly http = inject(HttpClient);

  choose(lang: Lang): void {
    this.i18n.set(lang);
    if (!this.auth.isAuthenticated()) {
      return;
    }
    this.http.put<UserSettings>('/api/members/me/settings', { lang }).subscribe({
      next: () => this.auth.setLang(lang),
      error: () => undefined,
    });
  }
}
