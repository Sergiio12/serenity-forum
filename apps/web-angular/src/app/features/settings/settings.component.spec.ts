import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, concat, defer, of } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { UserSettings } from '../../core/models/api.models';
import { SettingsComponent } from './settings.component';

const SETTINGS: UserSettings = {
  showOnline: true,
  showBirthday: true,
  dmPolicy: 'EVERYONE',
  wallPolicy: 'EVERYONE',
  notifyReplies: true,
  notifyMentions: true,
  notifyLikes: true,
  notifyMessages: true,
  notifyFollows: true,
  signatureEnabled: true,
  coverStyle: 'AURORA',
  quietUntil: null,
};

/** The notifications tab also reads the mail digest state (ADR 0024). */
const DIGEST_OFF = { available: false, status: 'off', email: null, lastSentAt: null };

describe('SettingsComponent', () => {
  let http: HttpTestingController;
  let deepLink: string | null;
  let queryChanges: Subject<ParamMap>;
  let logoutCalls: number;
  let applyCalls: string[];
  let verifyCalls: number;
  let updatedUsers: unknown[];
  let quietUntilSet: Array<string | null>;
  let confirmAnswer: boolean;

  beforeEach(async () => {
    deepLink = null;
    queryChanges = new Subject<ParamMap>();
    logoutCalls = 0;
    applyCalls = [];
    verifyCalls = 0;
    updatedUsers = [];
    quietUntilSet = [];
    confirmAnswer = true;
    await TestBed.configureTestingModule({
      imports: [SettingsComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: concat(defer(() => of(deepLink
              ? convertToParamMap({ tab: deepLink }) : convertToParamMap({}))), queryChanges),
          },
        },
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: () => true,
            user: () => null,
            logout: () => { logoutCalls += 1; },
            applyResponse: (response: { token?: string | null }) => { if (response.token) { applyCalls.push(response.token); } },
            updateUser: (user: unknown) => { updatedUsers.push(user); },
            setQuietUntil: (quietUntil: string | null) => { quietUntilSet.push(quietUntil); },
            verifySession: () => { verifyCalls += 1; },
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

  it('abre cuenta cuando un aviso de seguridad llega con ajustes ya abierto', () => {
    deepLink = 'perfil';
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    flushInitialLoads();
    expect(fixture.componentInstance.tab()).toBe('perfil');
    queryChanges.next(convertToParamMap({ tab: 'cuenta' }));
    expect(fixture.componentInstance.tab()).toBe('cuenta');
    queryChanges.next(convertToParamMap({ tab: 'no-existe' }));
    expect(fixture.componentInstance.tab()).toBe('cuenta');
    fixture.destroy();
    queryChanges.next(convertToParamMap({ tab: 'perfil' }));
    expect(fixture.componentInstance.tab()).toBe('cuenta');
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

  it('Apariencia ofrece el modo calma, sincronizado con el interruptor de la cabecera', () => {
    deepLink = 'apariencia';
    localStorage.removeItem('serenity.calm');

    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    flushInitialLoads();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const calmSwitch = el.querySelector<HTMLButtonElement>('button[aria-label="Modo calma"]')!;
    expect(calmSwitch.getAttribute('aria-checked')).toBe('false');

    calmSwitch.click();
    fixture.detectChanges();
    expect(calmSwitch.getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.classList.contains('calm-mode')).toBe(true);
    expect(localStorage.getItem('serenity.calm')).toBe('1');

    calmSwitch.click();
    fixture.detectChanges();
    expect(document.documentElement.classList.contains('calm-mode')).toBe(false);
  });

  it('Privacidad ofrece el interruptor del cumpleaños y lo guarda solo', () => {
    deepLink = 'privacidad';
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    flushInitialLoads();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const row = Array.from(host.querySelectorAll<HTMLElement>('.setting-row'))
      .find((element) => element.textContent?.includes('Mostrar mi cumpleaños y mi edad'));
    expect(row).toBeDefined();
    expect(row?.textContent).toContain('Tu fecha de nacimiento completa no se muestra nunca');
    const toggle = row?.querySelector<HTMLButtonElement>('button.switch');
    expect(toggle?.getAttribute('aria-checked')).toBe('true');

    toggle?.click();

    const req = http.expectOne('/api/members/me/settings');
    expect(req.request.body).toEqual({ showBirthday: false });
    req.flush({ ...SETTINGS, showBirthday: false });
    fixture.detectChanges();
    expect(row?.querySelector('button.switch')?.getAttribute('aria-checked')).toBe('false');
  });

  it('cada interruptor toma su nombre y su explicación del texto de la fila (aria-labelledby)', () => {
    deepLink = 'privacidad';
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    flushInitialLoads();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const switches = Array.from(host.querySelectorAll<HTMLButtonElement>('button.switch'));
    expect(switches.length).toBeGreaterThan(0);
    for (const toggle of switches) {
      const label = host.querySelector('#' + toggle.getAttribute('aria-labelledby'));
      const hint = host.querySelector('#' + toggle.getAttribute('aria-describedby'));
      expect(label?.textContent?.trim()).toBeTruthy();
      expect(hint?.textContent?.trim()).toBeTruthy();
    }
    const online = switches.find((toggle) => toggle.getAttribute('aria-labelledby') === 'online-switch-label');
    expect(host.querySelector('#online-switch-label')?.textContent).toContain('Mostrar cuando estoy en línea');
    expect(online).toBeDefined();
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

  describe('pausa de bienestar', () => {
    it('empieza una pausa con los días elegidos y la refleja en la cuenta', () => {
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      flushInitialLoads();
      fixture.componentInstance.selectTab('notificaciones');
      fixture.detectChanges();
      http.expectOne('/api/digest').flush(DIGEST_OFF);
      const until = new Date(Date.now() + 14 * 86_400_000).toISOString();

      fixture.componentInstance.pauseDays.set(14);
      fixture.componentInstance.startPause();
      const req = http.expectOne('/api/members/me/settings');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ pauseDays: 14 });
      req.flush({ ...SETTINGS, quietUntil: until });
      fixture.detectChanges();

      expect(fixture.componentInstance.pauseActive()).toBe(true);
      expect(quietUntilSet).toEqual([until]);
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Estás en pausa hasta el');
      expect(text).toContain('Terminar la pausa ahora');
    });

    it('terminarla manda 0 días y vuelve a ofrecer las duraciones', () => {
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      http.expectOne('/api/members/me/settings')
        .flush({ ...SETTINGS, quietUntil: new Date(Date.now() + 86_400_000).toISOString() });
      http.expectOne('/api/members/me/ignored').flush([]);
      fixture.componentInstance.selectTab('notificaciones');
      fixture.detectChanges();
      http.expectOne('/api/digest').flush(DIGEST_OFF);
      expect(fixture.componentInstance.pauseActive()).toBe(true);

      fixture.componentInstance.endPause();
      const req = http.expectOne('/api/members/me/settings');
      expect(req.request.body).toEqual({ pauseDays: 0 });
      req.flush({ ...SETTINGS, quietUntil: null });
      fixture.detectChanges();

      expect(fixture.componentInstance.pauseActive()).toBe(false);
      expect(quietUntilSet).toEqual([null]);
      expect(fixture.nativeElement.textContent).toContain('Empezar la pausa');
    });

    it('una pausa ya vencida no cuenta como activa', () => {
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      http.expectOne('/api/members/me/settings')
        .flush({ ...SETTINGS, quietUntil: new Date(Date.now() - 60_000).toISOString() });
      http.expectOne('/api/members/me/ignored').flush([]);
      expect(fixture.componentInstance.pauseActive()).toBe(false);
    });
  });

  describe('descarga de mis datos', () => {
    const EXPORT = {
      exportedAt: '2026-10-08T10:00:00Z',
      format: 'serenity-member-export/2',
      profile: { username: 'nube_tinta', email: 'n@test.local', role: 'MEMBER', memberSince: '2026-01-01T00:00:00Z' },
      settings: SETTINGS,
      threads: { items: [], count: 0, truncated: false },
      posts: { items: [{ content: 'hola' }], count: 1, truncated: false },
      wallPosts: { items: [], count: 0, truncated: false },
      wallComments: { items: [], count: 0, truncated: false },
      privateMessages: { items: [], count: 0, truncated: false },
      moodEntries: { items: [], count: 0, truncated: false },
      bookmarks: { items: [], count: 0, truncated: false },
      following: { items: [], count: 0, truncated: false },
      activity: { watchedThreads: { items: [], count: 0, truncated: false } },
    };

    function bootWithDownloadSpy(): { component: SettingsComponent; saved: Array<{ name: string; type: string }> } {
      const saved: Array<{ name: string; type: string }> = [];
      const urls = URL as unknown as { createObjectURL?: unknown; revokeObjectURL?: unknown };
      urls.createObjectURL = (blob: Blob) => { saved.push({ name: '', type: blob.type }); return 'blob:x'; };
      urls.revokeObjectURL = () => undefined;
      jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        saved[saved.length - 1].name = this.download;
      });
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      flushInitialLoads();
      return { component: fixture.componentInstance, saved };
    }

    it('guarda el JSON con el nombre del miembro y el día, y avisa si algo se recortó', () => {
      const feedback = TestBed.inject(FeedbackService);
      const notices: string[] = [];
      jest.spyOn(feedback, 'success').mockImplementation((message: string) => { notices.push('ok:' + message); });
      jest.spyOn(feedback, 'warning').mockImplementation((message: string) => { notices.push('warn:' + message); });
      const { component, saved } = bootWithDownloadSpy();

      component.exportData();
      http.expectOne('/api/members/me/export').flush(EXPORT);
      expect(saved).toEqual([{ name: 'serenity-nube_tinta-2026-10-08.json', type: 'application/json;charset=utf-8' }]);
      expect(notices).toEqual(['ok:Tus datos se han descargado.']);
      expect(component.exporting()).toBe(false);

      component.exportData();
      http.expectOne('/api/members/me/export').flush({ ...EXPORT, posts: { items: [], count: 5000, truncated: true } });
      expect(notices[1]).toContain('warn:');
      expect(notices[1]).toContain('recortado');

      // A truncated section inside `activity` (edition 2) warns the same way.
      component.exportData();
      http.expectOne('/api/members/me/export').flush({ ...EXPORT,
        activity: { reactions: { items: [], count: 5000, truncated: true } } });
      expect(notices[2]).toContain('warn:');
    });

    it('muestra el motivo cuando el servidor rechaza la descarga', () => {
      const feedback = TestBed.inject(FeedbackService);
      const errors: string[] = [];
      jest.spyOn(feedback, 'error').mockImplementation((message: string) => { errors.push(message); });
      const { component } = bootWithDownloadSpy();
      component.exportData();
      http.expectOne('/api/members/me/export').flush({ detail: 'Vuelve a intentarlo mañana.' },
        { status: 429, statusText: 'Too Many Requests' });
      expect(errors).toEqual(['Vuelve a intentarlo mañana.']);
      expect(component.exporting()).toBe(false);
    });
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

    it('el aviso repite el motivo que da el servidor', () => {
      const feedback = TestBed.inject(FeedbackService);
      const errors: string[] = [];
      jest.spyOn(feedback, 'error').mockImplementation((message: string) => { errors.push(message); });
      const component = bootPassword();
      component.currentPassword.set('Mal1');
      component.newPassword.set('NuevaContra123');
      component.repeatedPassword.set('NuevaContra123');

      component.savePassword();
      http.expectOne('/api/auth/change-password').flush(
        { detail: 'La contraseña actual no es correcta.' }, { status: 400, statusText: 'Bad Request' });

      expect(errors).toEqual(['La contraseña actual no es correcta.']);
    });

    it('el cambio de correo manda contraseña y dirección, y con el enlace fuera la actual sigue (ADR 0046)', () => {
      const feedback = TestBed.inject(FeedbackService);
      const notices: string[] = [];
      jest.spyOn(feedback, 'info').mockImplementation((message: string) => { notices.push(message); });
      const fixture = TestBed.createComponent(SettingsComponent);
      const component = fixture.componentInstance;
      fixture.detectChanges();
      flushInitialLoads();

      component.emailPassword.set('Antigua1');
      component.newEmail.set(' nueva@example.org ');
      component.saveEmail();

      const request = http.expectOne('/api/auth/change-email');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ currentPassword: 'Antigua1', newEmail: 'nueva@example.org' });
      request.flush({ pending: true, email: 'n***@example.org' }, { status: 202, statusText: 'Accepted' });

      expect(component.pendingEmail()).toBe('nueva@example.org');
      expect(component.emailPassword()).toBe('');
      expect(component.newEmail()).toBe(' nueva@example.org ');
      expect(verifyCalls).toBe(0);
      expect(notices).toHaveLength(1);
    });

    it('sin correo saliente el cambio se aplica al momento y se refresca la cuenta', () => {
      const component = bootPassword();
      component.emailPassword.set('Antigua1');
      component.newEmail.set('directa@example.org');
      component.saveEmail();
      http.expectOne('/api/auth/change-email').flush({ pending: false, email: 'd***@example.org' });

      expect(verifyCalls).toBe(1);
      expect(component.pendingEmail()).toBe('');
      expect(component.newEmail()).toBe('');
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

  describe('perfil público', () => {
    it('guardar refresca la cuenta en el almacén y muestra el motivo si el API lo rechaza', () => {
      const feedback = TestBed.inject(FeedbackService);
      const errors: string[] = [];
      jest.spyOn(feedback, 'error').mockImplementation((message: string) => { errors.push(message); });
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      flushInitialLoads();
      const component = fixture.componentInstance;

      component.birthDate.set('2999-01-01');
      component.saveProfile();
      expect(component.savingProfile()).toBe(true);
      http.expectOne('/api/members/me').flush(
        { detail: 'La fecha de nacimiento no puede estar en el futuro.' }, { status: 400, statusText: 'Bad Request' });
      expect(component.savingProfile()).toBe(false);
      expect(errors).toEqual(['La fecha de nacimiento no puede estar en el futuro.']);

      component.birthDate.set('');
      component.bio.set('Hola');
      component.saveProfile();
      const request = http.expectOne('/api/members/me');
      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual({ bio: 'Hola', location: '', signature: '', birthDate: null, gender: null });
      request.flush({ username: 'yo', bio: 'Hola' });
      expect(updatedUsers).toEqual([{ username: 'yo', bio: 'Hola' }]);
    });
  });

  describe('cerrar las demás sesiones (S-59)', () => {
    it('conserva esta sesión con el token nuevo que devuelve el servidor', () => {
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      flushInitialLoads();
      const component = fixture.componentInstance;

      component.closeOtherSessions();

      expect(component.closingOthers()).toBe(true);
      http.expectOne('/api/auth/logout-others').flush({ token: 'fresco', user: { username: 'yo' } });
      expect(applyCalls).toEqual(['fresco']);
      expect(logoutCalls).toBe(0);
      expect(component.closingOthers()).toBe(false);
    });

    it('si el servidor falla, nada cambia y el botón queda libre', () => {
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      flushInitialLoads();
      const component = fixture.componentInstance;

      component.closeOtherSessions();

      http.expectOne('/api/auth/logout-others').flush({}, { status: 500, statusText: 'Server Error' });
      expect(applyCalls).toEqual([]);
      expect(component.closingOthers()).toBe(false);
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
