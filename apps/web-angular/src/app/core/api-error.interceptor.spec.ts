import { HttpErrorResponse, HttpRequest } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';

import { apiErrorInterceptor } from './api-error.interceptor';
import { AuthStore } from './auth-store';

describe('apiErrorInterceptor — reconducción de invitados', () => {
  let expired: number;
  let redirected: number;
  let authenticated: boolean;

  const setup = () => {
    expired = 0;
    redirected = 0;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: () => authenticated,
            sessionExpired: () => expired++,
            redirectGuestToLogin: () => redirected++,
          },
        },
      ],
    });
  };

  const fire = (url: string, method: string, status = 401): Promise<HttpErrorResponse> => {
    const request = new HttpRequest<never>(method as 'GET', url);
    const handler = () => throwError(() => new HttpErrorResponse({ status }));
    return TestBed.runInInjectionContext(() => apiErrorInterceptor(request, handler))
      .toPromise()
      .then(
        () => { throw new Error('expected error'); },
        (error: HttpErrorResponse) => error,
      );
  };

  it('un 401 con sesión activa caduca la sesión, como siempre', async () => {
    setup();
    authenticated = true;
    await fire('/api/threads', 'POST');
    expect(expired).toBe(1);
    expect(redirected).toBe(0);
  });

  it('un 401 de invitado en una acción (POST) reconduce al login', async () => {
    setup();
    authenticated = false;
    await fire('/api/threads', 'POST');
    expect(expired).toBe(0);
    expect(redirected).toBe(1);
  });

  it('una contraseña errónea al confirmar la identidad (reauth) no caduca la sesión', async () => {
    setup();
    authenticated = true;
    await fire('/api/auth/reauth', 'POST');
    await fire('/api/auth/reauth/passkey', 'POST');
    expect(expired).toBe(0);
    expect(redirected).toBe(0);
  });

  it('un 401 de invitado en una lectura (GET) no mueve al visitante', async () => {
    setup();
    authenticated = false;
    await fire('/api/notifications', 'GET');
    expect(expired).toBe(0);
    expect(redirected).toBe(0);
  });

  it('el 401 propio del login no toca a nadie (credenciales rechazadas)', async () => {
    setup();
    authenticated = false;
    const error = await fire('/api/auth/login', 'POST');
    expect(error.status).toBe(401);
    expect(expired).toBe(0);
    expect(redirected).toBe(0);
  });
});
