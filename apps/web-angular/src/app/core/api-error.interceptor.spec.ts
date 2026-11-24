import { HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, lastValueFrom, of, throwError } from 'rxjs';

import { apiErrorInterceptor } from './api-error.interceptor';
import { AuthStore } from './auth-store';

describe('apiErrorInterceptor — acciones de invitados', () => {
  let expired: number;
  let redirected: number;
  let authenticated: boolean;
  let epoch: number;
  let token: string | null;

  beforeEach(() => {
    expired = 0;
    redirected = 0;
    authenticated = false;
    epoch = 0;
    token = null;
    TestBed.configureTestingModule({
      providers: [{ provide: AuthStore, useValue: {
        isAuthenticated: () => authenticated,
        sessionEpoch: () => epoch,
        token: () => token,
        sessionExpired: () => expired++,
        redirectGuestToLogin: () => redirected++,
      } }],
    });
  });

  const dispatch = (url: string, method: string, status?: number) => {
    const request = new HttpRequest<never>(method as 'GET', url);
    const next = jest.fn(() => status
      ? throwError(() => new HttpErrorResponse({ status }))
      : of(new HttpResponse({ status: 200 })));
    const result = TestBed.runInInjectionContext(() => apiErrorInterceptor(request, next));
    return { next, result };
  };

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('un %s privado de invitado se detiene antes de la red y va al login sin error', async (method) => {
    const { next, result } = dispatch('/api/posts/7/reactions?x=1', method);
    expect(await lastValueFrom(result, { defaultValue: null })).toBeNull();
    expect(next).not.toHaveBeenCalled();
    expect(redirected).toBe(1);
    expect(expired).toBe(0);
  });

  it.each([
    '/api/auth/login', '/api/auth/login/verify', '/api/auth/login/passkey/options',
    '/api/auth/login/passkey', '/api/auth/register', '/api/auth/verify-email',
    '/api/auth/password-reset', '/api/auth/password-reset/confirm', '/api/auth/change-email/confirm',
    '/api/digest/confirm', '/api/digest/unsubscribe', '/api/csp-report',
  ])('el POST público %s sigue funcionando sin sesión', async (url) => {
    const { next, result } = dispatch(url, 'POST');
    await lastValueFrom(result);
    expect(next).toHaveBeenCalledTimes(1);
    expect(redirected).toBe(0);
  });

  it('no confunde una ruta privada que empieza igual que una pública', async () => {
    const { next, result } = dispatch('/api/auth/login-falso', 'POST');
    await lastValueFrom(result, { defaultValue: null });
    expect(next).not.toHaveBeenCalled();
    expect(redirected).toBe(1);
  });

  it('las lecturas públicas y las peticiones externas no fuerzan el login', async () => {
    for (const [url, method] of [['/api/threads', 'GET'], ['https://example.com/api/post', 'POST']]) {
      const { next, result } = dispatch(url, method);
      await lastValueFrom(result);
      expect(next).toHaveBeenCalledTimes(1);
    }
    expect(redirected).toBe(0);
  });

  it('una acción autenticada se envía y un 401 caduca la sesión', async () => {
    authenticated = true;
    const { next, result } = dispatch('/api/threads', 'POST', 401);
    await expect(lastValueFrom(result)).rejects.toMatchObject({ status: 401 });
    expect(next).toHaveBeenCalledTimes(1);
    expect(expired).toBe(1);
    expect(redirected).toBe(0);
  });

  it('un 401 de la cuenta anterior no cierra una sesión nueva', () => {
    authenticated = true;
    epoch = 1;
    token = 'antiguo';
    const pending = new Subject<never>();
    const request = new HttpRequest('GET', '/api/moderation/log');
    const result = TestBed.runInInjectionContext(() => apiErrorInterceptor(request, () => pending));
    result.subscribe({ error: () => undefined });
    epoch = 2;
    token = 'nuevo';
    pending.error(new HttpErrorResponse({ status: 401 }));
    expect(expired).toBe(0);
  });

  it('un 401 de una lectura iniciada como invitado no cierra la sesión recién abierta', () => {
    const pending = new Subject<never>();
    const request = new HttpRequest('GET', '/api/threads');
    const result = TestBed.runInInjectionContext(() => apiErrorInterceptor(request, () => pending));
    result.subscribe({ error: () => undefined });
    authenticated = true;
    epoch = 1;
    token = 'nuevo';
    pending.error(new HttpErrorResponse({ status: 401 }));
    expect(expired).toBe(0);
  });

  it('deja que la verificación de sesión gestione su propio 401 versionado', async () => {
    authenticated = true;
    epoch = 1;
    token = 'vigente';
    const { result } = dispatch('/api/auth/me', 'GET', 401);
    await expect(lastValueFrom(result)).rejects.toMatchObject({ status: 401 });
    expect(expired).toBe(0);
  });

  it('una contraseña errónea en reauth no caduca la sesión', async () => {
    authenticated = true;
    for (const url of ['/api/auth/reauth', '/api/auth/reauth/passkey']) {
      const { result } = dispatch(url, 'POST', 401);
      await expect(lastValueFrom(result)).rejects.toMatchObject({ status: 401 });
    }
    expect(expired).toBe(0);
  });

  it('un 401 propio de un endpoint público permanece en su formulario', async () => {
    const { result } = dispatch('/api/auth/login', 'POST', 401);
    await expect(lastValueFrom(result)).rejects.toMatchObject({ status: 401 });
    expect(expired).toBe(0);
    expect(redirected).toBe(0);
  });
});
