import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AuthStore, pauseActive } from './auth-store';
import { FeedbackService } from './feedback.service';
import { NotificationStreamService } from './notification-stream.service';
import { I18nService } from './i18n/i18n.service';
import { SelfUser } from './models/api.models';

const fakeUser: SelfUser = {
  id: 1,
  username: 'nube_tinta',
  email: 'ana@test.local',
  role: 'MEMBER',
  title: 'Nuevo miembro',
  bio: null,
  trophyPoints: 5,
  postCount: 1,
  likesReceived: 0,
  staff: false,
  online: true,
  createdAt: '2026-01-01T00:00:00Z',
};

describe('AuthStore', () => {
  const feedback = { warning: jest.fn(), info: jest.fn(), error: jest.fn() };
  const router = { navigate: jest.fn(), url: '/' };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: router }] });
    localStorage.clear();
    sessionStorage.clear();
    jest.clearAllMocks();
    router.url = '/';
  });

  const buildStore = (httpOverrides: Partial<Record<'post' | 'get', jest.Mock>> = {}) => {
    const http = {
      post: httpOverrides.post ?? jest.fn().mockReturnValue(of({ token: 'jwt-token', user: fakeUser })),
      get: httpOverrides.get ?? jest.fn(),
    } as unknown as HttpClient;
    const stream = { sync: jest.fn(), close: jest.fn() } as unknown as NotificationStreamService;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: HttpClient, useValue: http },
        { provide: FeedbackService, useValue: feedback },
        { provide: NotificationStreamService, useValue: stream },
      ],
    });
    const store = TestBed.runInInjectionContext(() => new AuthStore());
    return { store, http };
  };

  it('opens a short-lived session in sessionStorage after register', () => {
    const { store } = buildStore();

    store.register('nube_tinta', 'ana@test.local', 'Password123', undefined, true).subscribe();

    expect(store.isAuthenticated()).toBe(true);
    expect(store.token()).toBe('jwt-token');
    expect(sessionStorage.getItem('serenity.session')).not.toBeNull();
    expect(localStorage.getItem('serenity.session')).toBeNull();
  });

  it('keeps the session in sessionStorage even with "Recuérdame"', () => {
    const { store } = buildStore();

    store.login('nube_tinta', 'Password123', true).subscribe();

    expect(sessionStorage.getItem('serenity.session')).not.toBeNull();
    expect(localStorage.getItem('serenity.session')).toBeNull();
  });

  it('"Recuérdame" keeps ONLY the identifier: the password never persists', () => {
    const { store } = buildStore();

    store.login('nube_tinta', 'Password123', true).subscribe();

    const raw = localStorage.getItem('serenity.remember') ?? '';
    expect(raw).not.toContain('Password123');
    expect(raw).not.toContain('secret'); // ni el material obsoleto
    expect(raw).toContain('nube_tinta');
    expect(store.rememberedId()).toEqual({ identifier: 'nube_tinta' });
  });

  it('una entrada antigua con contraseña obfuscada se purga al primer contacto', () => {
    // Formato heredado: identificador + contraseña en base64. La primera
    // lectura reescribe la entrada sin el secreto, para que ningún material
    // de contraseña sobreviva en el almacenamiento.
    localStorage.setItem('serenity.remember',
      JSON.stringify({ identifier: 'vieja', secret: btoa(encodeURIComponent('Antigua1')), savedAt: 1 }));
    const { store } = buildStore();

    expect(store.rememberedId()).toEqual({ identifier: 'vieja' });

    const rewritten = localStorage.getItem('serenity.remember') ?? '';
    expect(rewritten).not.toContain('secret');
    expect(rewritten).not.toContain(btoa(encodeURIComponent('Antigua1')));
    expect(JSON.parse(rewritten).identifier).toBe('vieja');
  });

  it('drops remembered credentials when the box is unchecked', () => {
    localStorage.setItem('serenity.remember',
      JSON.stringify({ identifier: 'vieja', secret: btoa(encodeURIComponent('Antigua1')), savedAt: 1 }));
    const { store } = buildStore();

    store.login('nube_tinta', 'Password123', false).subscribe();

    expect(store.rememberedId()).toBeNull();
  });

  it('logout wipes the session and the remembered credentials', () => {
    const { store } = buildStore();
    store.login('nube_tinta', 'Password123', true).subscribe();

    store.logout();

    expect(store.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem('serenity.session')).toBeNull();
    expect(localStorage.getItem('serenity.remember')).toBeNull();
    expect(store.sessionEpoch()).toBe(2); // login + logout
  });

  it('preserves the session boundary only for a verified step-up of the current account', () => {
    const { store } = buildStore();
    store.login('nube_tinta', 'Password123').subscribe();
    const epoch = store.sessionEpoch();
    const boundary = store.sessionBoundary();
    const expected = { epoch, token: 'jwt-token', userId: fakeUser.id };
    expect(store.renewStepUp({ token: 'renewed', user: fakeUser }, expected)).toBe(true);
    expect(store.token()).toBe('renewed');
    expect(store.sessionEpoch()).toBe(epoch + 1);
    expect(store.sessionBoundary()).toBe(boundary);
    expect(JSON.parse(sessionStorage.getItem('serenity.session') ?? '{}').token).toBe('renewed');

    // The old proof cannot be adopted twice or across a new login, even for the same account.
    expect(store.renewStepUp({ token: 'late', user: fakeUser }, expected)).toBe(false);
    store.logout();
    expect(store.sessionBoundary()).toBe(boundary + 1);
    store.login('nube_tinta', 'Password123').subscribe();
    expect(store.sessionBoundary()).toBe(boundary + 2);
    expect(store.renewStepUp({ token: 'late', user: fakeUser }, expected)).toBe(false);
    expect(store.token()).toBe('jwt-token');

    const beforeReplacement = store.sessionBoundary();
    store.applyResponse({ token: 'password-changed', user: fakeUser });
    expect(store.sessionBoundary()).toBe(beforeReplacement + 1);
  });

  it('no mezcla una respuesta de usuario antigua con la cuenta actual ni resucita datos tras salir', () => {
    const { store } = buildStore();
    store.login('nube_tinta', 'Password123').subscribe();
    const previous = { ...fakeUser, bio: 'perfil anterior' };
    const current = { ...fakeUser, id: 2, username: 'otra', bio: 'perfil actual' };
    store.applyResponse({ token: 'otra-sesion', user: current });
    store.updateUser(previous);
    expect(store.user()).toEqual(current);
    expect(JSON.parse(sessionStorage.getItem('serenity.session') ?? '{}').user).toEqual(current);
    store.logout();
    store.updateUser(previous);
    expect(store.user()).toBeNull();
    expect(store.isAuthenticated()).toBe(false);
  });

  it('rejects step-up responses with the wrong account, token or epoch without altering the session', () => {
    const { store } = buildStore();
    store.login('nube_tinta', 'Password123').subscribe();
    const epoch = store.sessionEpoch();
    const boundary = store.sessionBoundary();
    const expected = { epoch, token: 'jwt-token', userId: fakeUser.id };
    expect(store.renewStepUp({ token: 'bad', user: { ...fakeUser, id: 2 } }, expected)).toBe(false);
    expect(store.renewStepUp({ token: 'bad', user: fakeUser }, { ...expected, userId: 2 })).toBe(false);
    expect(store.renewStepUp({ token: 'bad', user: fakeUser }, { ...expected, token: 'old' })).toBe(false);
    expect(store.renewStepUp({ token: 'bad', user: fakeUser }, { ...expected, epoch: epoch - 1 })).toBe(false);
    expect(store.renewStepUp({ token: null, user: fakeUser }, expected)).toBe(false);
    expect(store.token()).toBe('jwt-token');
    expect(store.sessionEpoch()).toBe(epoch);
    expect(store.sessionBoundary()).toBe(boundary);
  });

  it('notifies, redirects and bumps the epoch when the session expires', () => {
    const { store } = buildStore();
    store.login('nube_tinta', 'Password123', true).subscribe();
    const epochBefore = store.sessionEpoch();
    router.navigate.mockClear();

    store.sessionExpired();

    expect(store.isAuthenticated()).toBe(false);
    expect(store.sessionEpoch()).toBe(epochBefore + 1);
    expect(feedback.warning).toHaveBeenCalledWith(expect.stringContaining('expirado'), expect.anything());
    expect(router.navigate).toHaveBeenCalledWith(['/login'], expect.anything());
    // El identificador recordado sobrevive a una expiración: es cuando se usa.
    expect(store.rememberedId()).not.toBeNull();
    // A second expiry without session is a no-op (no duplicated card).
    store.sessionExpired();
    expect(feedback.warning).toHaveBeenCalledTimes(1);
  });

  it('un invitado va al login sin aviso, conservando página, consulta y ancla', () => {
    const { store } = buildStore();
    router.url = '/miembros/sol?tab=muro#wall-post-2';

    store.redirectGuestToLogin();

    expect(router.navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { returnUrl: '/miembros/sol?tab=muro#wall-post-2' },
    });
    expect(feedback.info).not.toHaveBeenCalled();
    expect(feedback.warning).not.toHaveBeenCalled();
    expect(feedback.error).not.toHaveBeenCalled();
  });

  it('no redirige a un miembro ni vuelve a redirigir desde login', () => {
    const { store } = buildStore();
    router.url = '/login';
    store.redirectGuestToLogin();
    expect(router.navigate).not.toHaveBeenCalled();
    store.login('nube_tinta', 'Password123', false).subscribe();
    router.url = '/t/7';
    store.redirectGuestToLogin();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('applyResponse sustituye el token manteniendo la sesión viva en esta pestaña', () => {
    const { store } = buildStore();
    store.login('nube_tinta', 'Password123', false).subscribe();

    store.applyResponse({ token: 'jwt-de-recambio', user: { username: 'nube_tinta' } } as never);

    expect(store.isAuthenticated()).toBe(true);
    expect(store.token()).toBe('jwt-de-recambio');
    const stored = JSON.parse(sessionStorage.getItem('serenity.session') ?? '{}');
    expect(stored.token).toBe('jwt-de-recambio');
  });

  it('guarda el consejo de contraseña con la sesión y lo retira al descartarlo o al cambiarla', () => {
    const post = jest.fn().mockReturnValue(of({ token: 'jwt-token', user: fakeUser, passwordAdvice: 'common' }));
    const { store } = buildStore({ post });

    store.login('nube_tinta', 'Password123', false).subscribe();
    expect(store.passwordAdvice()).toBe('common');
    expect(sessionStorage.getItem('serenity.password-advice')).toBe('common');

    // Otra pestaña (o una recarga) lo recupera de sessionStorage.
    const { store: reloaded } = buildStore({ post });
    expect(reloaded.passwordAdvice()).toBe('common');

    store.dismissPasswordAdvice();
    expect(store.passwordAdvice()).toBeNull();
    expect(sessionStorage.getItem('serenity.password-advice')).toBeNull();

    // Una sesión nueva sin consejo (tras cambiar la contraseña) lo borra aunque siguiera guardado.
    sessionStorage.setItem('serenity.password-advice', 'identity');
    store.applyResponse({ token: 'jwt-de-recambio', user: fakeUser } as never);
    expect(store.passwordAdvice()).toBeNull();
    expect(sessionStorage.getItem('serenity.password-advice')).toBeNull();
  });

  it('el consejo no sobrevive al cierre de sesión', () => {
    const post = jest.fn().mockReturnValue(of({ token: 'jwt-token', user: fakeUser, passwordAdvice: 'identity' }));
    const { store } = buildStore({ post });
    store.login('nube_tinta', 'Password123', false).subscribe();
    expect(store.passwordAdvice()).toBe('identity');

    store.logout();

    expect(store.passwordAdvice()).toBeNull();
    expect(sessionStorage.getItem('serenity.password-advice')).toBeNull();
  });

  it('mirrors a logout performed in another tab through the storage event', () => {
    const { store } = buildStore();
    store.login('nube_tinta', 'Password123', true).subscribe();

    window.dispatchEvent(new StorageEvent('storage', { key: 'serenity.session', newValue: null }));

    expect(store.isAuthenticated()).toBe(false);
  });

  it('flags staff roles and updates the cached user', () => {
    const { store } = buildStore({
      post: jest.fn().mockReturnValue(of({ token: 't', user: { ...fakeUser, role: 'STAFF', staff: true } })),
    });
    store.login('Elena', 'Password123', true).subscribe();

    expect(store.isStaff()).toBe(true);

    store.updateUser({ ...fakeUser, bio: 'Psicóloga' });
    expect(store.user()?.bio).toBe('Psicóloga');
  });

  it('los permisos efectivos deciden quién puede moderar; sin lista manda el rol (B-72)', () => {
    const { store } = buildStore({
      post: jest.fn().mockReturnValue(of({ token: 't', user: { ...fakeUser, permissions: ['moderation.bans'] } })),
    });
    store.login('Elena', 'Password123', true).subscribe();

    // A member with one delegated key: not staff, yet may open the console.
    expect(store.isStaff()).toBe(false);
    expect(store.canModerate()).toBe(true);
    expect(store.can('moderation.bans')).toBe(true);
    expect(store.can('moderation.reports')).toBe(false);

    // No list at all (session from before 2.137.0): STAFF falls back on the default set, MEMBER on nothing.
    store.updateUser({ ...fakeUser, role: 'STAFF' });
    expect(store.can('moderation.reports')).toBe(true);
    expect(store.can('admin.automod')).toBe(false);
    store.updateUser({ ...fakeUser });
    expect(store.canModerate()).toBe(false);

    // Administrators hold everything, whatever the list says.
    store.updateUser({ ...fakeUser, role: 'ADMIN', permissions: [] });
    expect(store.can('admin.permissions')).toBe(true);
    expect(store.canModerate()).toBe(true);
  });

  it('acting on content of others follows moderation.posts, not the role (B-74)', () => {
    const { store } = buildStore({
      post: jest.fn().mockReturnValue(of({ token: 't', user: { ...fakeUser, permissions: ['moderation.posts'] } })),
    });
    store.login('Elena', 'Password123', true).subscribe();

    // A member with the delegated key edits, closes and marks solutions; the SPA shows the doors.
    expect(store.isStaff()).toBe(false);
    expect(store.canModerateContent()).toBe(true);

    // A staff account whose key was revoked keeps the role but loses the doors.
    store.updateUser({ ...fakeUser, role: 'STAFF', permissions: ['moderation.reports'] });
    expect(store.isStaff()).toBe(true);
    expect(store.canModerateContent()).toBe(false);

    // Staff without a list (old session) keep the default set; plain members have nothing.
    store.updateUser({ ...fakeUser, role: 'STAFF' });
    expect(store.canModerateContent()).toBe(true);
    store.updateUser({ ...fakeUser });
    expect(store.canModerateContent()).toBe(false);
  });

  it('verifySession refreshes the user and drops revoked sessions silently', () => {
    const post = jest.fn().mockReturnValue(of({ token: 'jwt-token', user: fakeUser }));
    const get = jest.fn()
      .mockReturnValueOnce(of({ ...fakeUser, bio: 'Actualizada' }))
      .mockReturnValueOnce(throwError(() => ({ status: 401 })));
    const { store } = buildStore({ post, get });
    store.login('nube_tinta', 'Password123', true).subscribe();

    store.verifySession();
    expect(store.user()?.bio).toBe('Actualizada');

    store.verifySession();
    expect(store.isAuthenticated()).toBe(false);
    expect(router.navigate).toHaveBeenCalled();
  });

  it('ignora una verificación de una sesión anterior después de entrar con otra cuenta', () => {
    const old = new Subject<SelfUser>();
    const other = { ...fakeUser, id: 2, username: 'otra', role: 'MEMBER' as const, permissions: [] };
    const post = jest.fn().mockReturnValueOnce(of({ token: 'primero', user: fakeUser }))
      .mockReturnValueOnce(of({ token: 'segundo', user: other }));
    const { store } = buildStore({ post, get: jest.fn().mockReturnValue(old) });
    store.login('nube_tinta', 'Password123', false).subscribe();
    store.verifySession();
    store.logout();
    store.login('otra', 'Password123', false).subscribe();
    old.next({ ...fakeUser, role: 'ADMIN', permissions: [] });
    expect(store.token()).toBe('segundo');
    expect(store.user()?.username).toBe('otra');
    expect(store.isAdmin()).toBe(false);
    expect(JSON.parse(sessionStorage.getItem('serenity.session')!).user.username).toBe('otra');
  });

  it('no cierra una sesión nueva por el 401 tardío de una verificación antigua', () => {
    const old = new Subject<SelfUser>();
    const other = { ...fakeUser, id: 2, username: 'otra' };
    const post = jest.fn().mockReturnValueOnce(of({ token: 'primero', user: fakeUser }))
      .mockReturnValueOnce(of({ token: 'segundo', user: other }));
    const { store } = buildStore({ post, get: jest.fn().mockReturnValue(old) });
    store.login('nube_tinta', 'Password123', false).subscribe();
    store.verifySession();
    store.logout();
    store.login('otra', 'Password123', false).subscribe();
    old.error({ status: 401 });
    expect(store.isAuthenticated()).toBe(true);
    expect(store.user()?.username).toBe('otra');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('conserva la verificación más reciente si las respuestas llegan desordenadas', () => {
    const old = new Subject<SelfUser>();
    const latest = new Subject<SelfUser>();
    const get = jest.fn().mockReturnValueOnce(old).mockReturnValueOnce(latest);
    const { store } = buildStore({ get });
    store.login('nube_tinta', 'Password123', false).subscribe();
    store.verifySession();
    store.verifySession();
    latest.next({ ...fakeUser, permissions: [] });
    old.next({ ...fakeUser, role: 'ADMIN', permissions: ['moderation.audit'] });
    expect(store.isAdmin()).toBe(false);
    expect(store.can('moderation.audit')).toBe(false);
  });

  it('no sustituye una actualización local reciente por una verificación anterior', () => {
    const old = new Subject<SelfUser>();
    const { store } = buildStore({ get: jest.fn().mockReturnValue(old) });
    store.login('nube_tinta', 'Password123', false).subscribe();
    store.verifySession();
    store.updateUser({ ...fakeUser, bio: 'Perfil actualizado' });
    old.next({ ...fakeUser, bio: 'Perfil anterior' });
    expect(store.user()?.bio).toBe('Perfil actualizado');
  });

  it('la pausa de bienestar se lee de la cuenta y se puede actualizar sin volver a pedir el perfil', () => {
    const { store } = buildStore();
    store.register('nube_tinta', 'ana@test.local', 'Password123', undefined, true).subscribe();
    expect(store.isPaused()).toBe(false);

    const until = new Date(Date.now() + 3 * 86_400_000).toISOString();
    store.setQuietUntil(until);
    expect(store.isPaused()).toBe(true);
    expect(store.user()?.quietUntil).toBe(until);
    expect(JSON.parse(sessionStorage.getItem('serenity.session') ?? '{}').user.quietUntil).toBe(until);

    store.setQuietUntil(null);
    expect(store.isPaused()).toBe(false);
  });

  it('el idioma guardado en la cuenta se aplica al entrar y al refrescar; sin él manda el navegador', () => {
    const post = jest.fn().mockReturnValue(of({ token: 'jwt-token', user: { ...fakeUser, lang: 'en' } }));
    const get = jest.fn()
      .mockReturnValueOnce(of({ ...fakeUser, lang: null }))
      .mockReturnValueOnce(of({ ...fakeUser, lang: 'xx' }))
      .mockReturnValueOnce(of({ ...fakeUser, lang: 'es' }));
    const { store } = buildStore({ post, get });
    // buildStore resets the testing module: the service the store uses lives after it.
    const i18n = TestBed.inject(I18nService);
    i18n.set('es');
    try {
      store.login('nube_tinta', 'Password123', true).subscribe();
      expect(i18n.lang()).toBe('en');
      expect(localStorage.getItem('serenity.lang')).toBe('en');

      // No choice in the account, or one the interface does not speak: nothing changes.
      store.verifySession();
      expect(i18n.lang()).toBe('en');
      store.verifySession();
      expect(i18n.lang()).toBe('en');

      store.verifySession();
      expect(i18n.lang()).toBe('es');

      store.setLang('en');
      expect(i18n.lang()).toBe('en');
      expect(JSON.parse(sessionStorage.getItem('serenity.session') ?? '{}').user.lang).toBe('en');
    } finally {
      i18n.set('es');
    }
  });

  it('pauseActive solo cuenta instantes futuros y tolera valores rotos', () => {
    const now = Date.parse('2026-10-09T10:00:00Z');
    expect(pauseActive(null, now)).toBe(false);
    expect(pauseActive(undefined, now)).toBe(false);
    expect(pauseActive('2026-10-09T09:59:59Z', now)).toBe(false);
    expect(pauseActive('2026-10-09T10:00:01Z', now)).toBe(true);
    expect(pauseActive('no-es-una-fecha', now)).toBe(false);
  });
});
