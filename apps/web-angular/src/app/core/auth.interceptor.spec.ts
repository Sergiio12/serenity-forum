import { HttpRequest, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { AuthStore } from './auth-store';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor — sesión solo para la API del foro', () => {
  let token: string | null;

  beforeEach(() => {
    token = 'sesion-privada';
    TestBed.configureTestingModule({ providers: [{ provide: AuthStore, useValue: { token: () => token } }] });
  });

  const authorization = async (url: string): Promise<string | null> => {
    const request = new HttpRequest('GET', url);
    let sent: HttpRequest<unknown> | undefined;
    await firstValueFrom(TestBed.runInInjectionContext(() => authInterceptor(request, (forwarded) => {
      sent = forwarded;
      return of(new HttpResponse({ status: 200 }));
    })));
    return sent?.headers.get('Authorization') ?? null;
  };

  it('adjunta el token a la API del mismo origen', async () => {
    expect(await authorization('/api/threads')).toBe('Bearer sesion-privada');
    expect(await authorization('api/threads')).toBe('Bearer sesion-privada');
    expect(await authorization(`${window.location.origin}/api/auth/me`)).toBe('Bearer sesion-privada');
  });

  it.each([
    'https://example.org/api/threads', '//example.org/api/auth/me', '/assets/i18n/en.json', '/apiary',
  ])('no envía el token a %s', async (url) => {
    expect(await authorization(url)).toBeNull();
  });

  it('no añade autorización cuando no hay sesión', async () => {
    token = null;
    expect(await authorization('/api/threads')).toBeNull();
  });
});
