import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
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
  let logoutCalls: number;
  let applyCalls: string[];
  let confirmAnswer: boolean;

  beforeEach(async () => {
    deepLink = null;
    logoutCalls = 0;
    applyCalls = [];
    confirmAnswer = true;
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
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: () => true,
            user: () => null,
            logout: () => { logoutCalls += 1; },
            applyResponse: (response: { token?: string | null }) => { if (response.token) { applyCalls.push(response.token); } },
          },
        },
        {
          provide: ConfirmService,
          useValue: {
            confirm: () => Promise.resolve(confirmAnswer),
          },
        },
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

  describe('cambio de contraseña', () => {
    function bootPassword(): SettingsComponent {
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      flushInitialLoads();
      return fixture.componentInstance;
    }

    it('exige la política (10+ y tres clases) y la coincidencia sin llamar al servidor', () => {
      const component = bootPassword();
      component.currentPassword.set('Antigua1');
      component.newPassword.set('Corta1');
      component.repeatedPassword.set('Corta1');
      component.savePassword();
      http.expectNone('/api/auth/change-password');

      component.newPassword.set('solo-letras-aqui'); // larga pero sin clases
      component.repeatedPassword.set('solo-letras-aqui');
      component.savePassword();
      http.expectNone('/api/auth/change-password');

      component.newPassword.set('NuevaContra123');
      component.repeatedPassword.set('OtraContra123');
      component.savePassword();
      http.expectNone('/api/auth/change-password');
    });

    it('un cambio correcto adopta el token de recambio y cierra el resto de sesiones', () => {
      const fixture = TestBed.createComponent(SettingsComponent);
      const component = fixture.componentInstance;
      fixture.detectChanges();
      flushInitialLoads();

      component.currentPassword.set('Antigua1');
      component.newPassword.set('NuevaContra123');
      component.repeatedPassword.set('NuevaContra123');

      component.savePassword();

      const request = http.expectOne('/api/auth/change-password');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ currentPassword: 'Antigua1', newPassword: 'NuevaContra123' });
      // El backend roba sesiones, devuelve un token de recambio para ESTE equipo.
      request.flush({ token: 'jwt-fresco', user: null });

      expect(applyCalls).toEqual(['jwt-fresco']);
      expect(logoutCalls).toBe(0); // aquí seguimos dentro
      expect(component.newPassword()).toBe('');
      expect(component.savingPassword()).toBe(false);
    });

    it('si el servidor lo rechaza, la sesión sigue viva y el aviso lo dice', () => {
      const component = bootPassword();
      component.currentPassword.set('Mal1');
      component.newPassword.set('NuevaContra123');
      component.repeatedPassword.set('NuevaContra123');

      component.savePassword();
      http.expectOne('/api/auth/change-password').flush({ detail: 'La contraseña actual no coincide.' }, { status: 403, statusText: 'Forbidden' });

      expect(logoutCalls).toBe(0);
      expect(component.savingPassword()).toBe(false);
    });
  });

  describe('cerrar sesión en todos los dispositivos', () => {
    function bootSettings(): [SettingsComponent, Router] {
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      flushInitialLoads();
      return [fixture.componentInstance, TestBed.inject(Router)];
    }

    it('cancelar no toca la red ni la sesión', async () => {
      const [component] = bootSettings();
      confirmAnswer = false;

      await component.closeAllSessions();

      http.expectNone('/api/auth/logout-sessions');
      expect(logoutCalls).toBe(0);
      expect(component.closingSessions()).toBe(false);
    });

    it('confirmado: roba todo en el servidor, cierra aquí y manda al login', async () => {
      const [component, router] = bootSettings();
      const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);

      await component.closeAllSessions();

      http.expectOne('/api/auth/logout-sessions').flush(null);
      expect(logoutCalls).toBe(1);
      expect(navigate).toHaveBeenCalledWith(['/login']);
      expect(component.closingSessions()).toBe(false);
    });

    it('si el servidor falla, la sesión sigue y el botón queda libre', async () => {
      const [component] = bootSettings();

      await component.closeAllSessions();

      http.expectOne('/api/auth/logout-sessions').flush({}, { status: 500, statusText: 'Server Error' });
      expect(logoutCalls).toBe(0);
      expect(component.closingSessions()).toBe(false);
    });
  });
});
