import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { AuthStore } from './auth-store';
import { AuthResponse } from './models/api.models';
import { StepUpService } from './step-up.service';
import { WebAuthnService } from './webauthn.service';

describe('StepUpService — reautenticación en el sitio (S-56)', () => {
  let service: StepUpService;
  let http: HttpTestingController;
  let adopted: AuthResponse[];
  let passkeyCount: number;
  let supported: boolean;

  beforeEach(() => {
    adopted = [];
    passkeyCount = 0;
    supported = true;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthStore, useValue: { applyResponse: (r: AuthResponse) => adopted.push(r), user: () => ({ passkeyCount }) } },
        { provide: WebAuthnService, useValue: { supported: () => supported, get: async () => ({ id: 'cred', response: {} }) } },
      ],
    });
    service = TestBed.inject(StepUpService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('abre un único diálogo para varias peticiones a la vez y lo cierra al confirmar con la contraseña', async () => {
    const first = service.prove();
    const second = service.prove();
    expect(service.open()).toBe(true);
    expect(first).toBe(second);

    const proving = service.withPassword('Serenidad2026');
    const request = http.expectOne('/api/auth/reauth');
    expect(request.request.body).toEqual({ password: 'Serenidad2026' });
    request.flush({ token: 'nuevo', user: { username: 'admin' } });
    await proving;

    await expect(first).resolves.toBe(true);
    expect(adopted).toHaveLength(1);
    expect(adopted[0].token).toBe('nuevo');
    expect(service.open()).toBe(false);
    expect(service.busy()).toBe(false);
  });

  it('una contraseña rechazada deja el diálogo abierto y propaga el error', async () => {
    const pending = service.prove();
    const proving = service.withPassword('mala');
    http.expectOne('/api/auth/reauth').flush({ detail: 'Contraseña incorrecta.' }, { status: 401, statusText: 'Unauthorized' });
    await expect(proving).rejects.toMatchObject({ status: 401 });
    expect(service.open()).toBe(true);
    expect(service.busy()).toBe(false);
    service.cancel();
    await expect(pending).resolves.toBe(false);
    expect(service.open()).toBe(false);
  });

  it('la llave pide opciones, firma y adopta el token; solo se ofrece con llave y soporte', async () => {
    expect(service.passkeyAvailable()).toBe(false);
    passkeyCount = 1;
    expect(service.passkeyAvailable()).toBe(true);
    supported = false;
    expect(service.passkeyAvailable()).toBe(false);
    supported = true;

    const pending = service.prove();
    const proving = service.withPasskey();
    http.expectOne('/api/auth/reauth/passkey/options').flush({ challenge: 'abc' });
    await Promise.resolve();
    await Promise.resolve();
    const answer = http.expectOne('/api/auth/reauth/passkey');
    expect(answer.request.body).toEqual({ credential: { id: 'cred', response: {} } });
    answer.flush({ token: 'con-llave', user: { username: 'admin' } });
    await proving;
    await expect(pending).resolves.toBe(true);
    expect(adopted[0].token).toBe('con-llave');
  });
});
