import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';

import { AppComponent } from './app.component';
import { AuthStore } from './core/auth-store';
import { CalmService } from './core/calm.service';
import { DraftStore } from './core/draft-store';
import { FeedbackService } from './core/feedback.service';
import { ForumApi } from './core/forum-api.service';
import { LanguagePreferenceService } from './core/i18n/language-preference.service';
import { NotificationStore } from './core/notification-store';
import { NotificationStreamService } from './core/notification-stream.service';
import { PwaService } from './core/pwa.service';
import { PushNotificationService } from './core/push-notification.service';
import { ReadingNudgeService } from './core/reading-nudge.service';
import { RouteFocusService } from './core/route-focus.service';
import { SeoService } from './core/seo.service';
import { ThemeService } from './core/theme.service';

describe('AppComponent — retorno a la pestaña', () => {
  it('revalida sesión, avisos y sanción al volver y retira el listener al destruirse', () => {
    const verify = jest.fn();
    const refreshNotifications = jest.fn();
    const readSanction = jest.fn(() => of({ banned: false }));
    const visibility = jest.spyOn(document, 'visibilityState', 'get');
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { verifySession: verify, sessionBoundary: () => 0,
          isAuthenticated: () => true, user: () => ({ id: 1, username: 'primera' }) } },
        { provide: ForumApi, useValue: { mySanction: readSanction,
          site: () => of({ siteName: 'Serenity', tagline: '', registrationOpen: true, rulesText: '', accessMode: 'PUBLIC' }) } },
        { provide: NotificationStore, useValue: { refresh: refreshNotifications, refreshQuiet: () => undefined } },
        { provide: NotificationStreamService, useValue: { events: new Subject<void>() } },
        { provide: CalmService, useValue: { calm: () => false } },
        { provide: ReadingNudgeService, useValue: { start: () => undefined } },
        { provide: RouteFocusService, useValue: { start: () => undefined } },
        { provide: SeoService, useValue: { start: () => undefined } },
        { provide: ThemeService, useValue: {} },
        { provide: PwaService, useValue: {} },
        { provide: PushNotificationService, useValue: {} },
        { provide: DraftStore, useValue: {} },
        { provide: FeedbackService, useValue: {} },
        { provide: LanguagePreferenceService, useValue: {} },
      ],
    }).overrideComponent(AppComponent, { set: { template: '', imports: [] } });

    try {
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      expect([verify, refreshNotifications, readSanction].map((mock) => mock.mock.calls.length)).toEqual([1, 1, 1]);
      visibility.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      expect([verify, refreshNotifications, readSanction].map((mock) => mock.mock.calls.length)).toEqual([1, 1, 1]);
      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect([verify, refreshNotifications, readSanction].map((mock) => mock.mock.calls.length)).toEqual([2, 2, 2]);
      fixture.destroy();
      document.dispatchEvent(new Event('visibilitychange'));
      expect([verify, refreshNotifications, readSanction].map((mock) => mock.mock.calls.length)).toEqual([2, 2, 2]);
    } finally {
      visibility.mockRestore();
    }
  });
});
