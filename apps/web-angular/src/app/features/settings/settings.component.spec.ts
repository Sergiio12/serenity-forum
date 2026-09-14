import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { UserSettings } from '../../core/models/api.models';
import { SettingsComponent } from './settings.component';

const SETTINGS: UserSettings = {
  showOnline: true,
  dmPolicy: 'EVERYONE',
  wallPolicy: 'EVERYONE',
  notifyReplies: true,
  notifyMentions: true,
  notifyLikes: true,
  notifyMessages: true,
  notifyFollows: true,
  signatureEnabled: true,
  coverStyle: 'AURORA',
};

describe('SettingsComponent', () => {
  let http: HttpTestingController;
  let deepLink: string | null;

  beforeEach(async () => {
    deepLink = null;
    await TestBed.configureTestingModule({
      imports: [SettingsComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return deepLink ? convertToParamMap({ tab: deepLink }) : convertToParamMap({});
              },
            },
          },
        },
        { provide: AuthStore, useValue: { isAuthenticated: () => true, user: () => null } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function flushInitialLoads(): void {
    http.expectOne('/api/members/me/settings').flush(SETTINGS);
    http.expectOne('/api/members/me/ignored').flush([]);
  }

  it('opens the requested tab from the ?tab= deep link (account popup)', () => {
    deepLink = 'perfil';

    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.tab()).toBe('perfil');
    flushInitialLoads();
  });

  it('falls back to the first tab without a deep link', () => {
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.tab()).toBe('cuenta');
    flushInitialLoads();
  });

  it('announces the visible tab with aria-pressed on the section buttons', () => {
    deepLink = 'perfil';

    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    flushInitialLoads();
    fixture.detectChanges();

    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.settings-nav button'));
    const states = buttons.map((button) => button.getAttribute('aria-pressed'));
    expect(buttons.length).toBeGreaterThan(0);
    expect(states.filter((state) => state === 'true')).toHaveLength(1);
    const activeIndex = buttons.findIndex((button) => button.getAttribute('aria-pressed') === 'true');
    expect(buttons[activeIndex].textContent?.toLowerCase()).toContain('perfil');
  });

  it('sends a single flipped field when a preference is toggled', () => {
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    flushInitialLoads();

    fixture.componentInstance.toggle('notifyLikes');

    const req = http.expectOne('/api/members/me/settings');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ notifyLikes: false });
    req.flush({ ...SETTINGS, notifyLikes: false });
    expect(fixture.componentInstance.settings()?.notifyLikes).toBe(false);
  });
});
