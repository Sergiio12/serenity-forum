import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { AuthStore } from './auth-store';
import { AuthResponse, PasskeyCredentialJson } from './models/api.models';
import { StepUpService } from './step-up.service';
import { WebAuthnService } from './webauthn.service';

describe('StepUpService — reautenticación en el sitio (S-56)', () => {
  let service: StepUpService;
  let http: HttpTestingController;
  let adopted: AuthResponse[];
  let passkeyCount: number;
  let supported: boolean;
  let renewAllowed: boolean;
  let getCredential: () => Promise<PasskeyCredentialJson>;
  let epoch: ReturnType<typeof signal<number>>;
  let token: ReturnType<typeof signal<string | null>>;
  let userId: ReturnType<typeof signal<number>>;

  beforeEach(() => {
    adopted = [];
    passkeyCount = 0;
    supported = true;
    renewAllowed = true;
    getCredential = async () => ({ id: 'cred', response: {} } as PasskeyCredentialJson);
    epoch = signal(1);
    token = signal<string | null>('original');
    userId = signal(1);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthStore, useValue: {
          renewStepUp: (response: AuthResponse) => {
            if (!renewAllowed) { return false; }
            adopted.push(response);
            token.set(response.token);
            if (response.user) { userId.set(response.user.id); }
            epoch.update((value) => value + 1);
            return true;
          },
          user: () => ({ id: userId(), passkeyCount }), token, sessionEpoch: epoch,
        } },
        { provide: WebAuthnService, useValue: { supported: () => supported, get: () => getCredential() } },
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
    request.flush({ token: 'nuevo', user: { id: 1, username: 'admin' } });
    await proving;

    await expect(first).resolves.toEqual({ fromEpoch: 1, fromToken: 'original', toEpoch: 2, toToken: 'nuevo' });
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
    await expect(pending).resolves.toBeNull();
    expect(service.open()).toBe(false);
  });

  it('no adopta una respuesta que llega después de cancelar', async () => {
    const pending = service.prove();
    const proving = service.withPassword('contraseña');
    const request = http.expectOne('/api/auth/reauth');
    service.cancel();
    await pending;
    request.flush({ token: 'tardío', user: { id: 1, username: 'admin' } });
    await expect(proving).rejects.toBeDefined();
    expect(adopted).toEqual([]);
    expect(token()).toBe('original');
  });

  it('no adopta la respuesta de una sesión sustituida por otra cuenta', async () => {
    const pending = service.prove();
    const proving = service.withPassword('contraseña');
    const request = http.expectOne('/api/auth/reauth');
    userId.set(2);
    token.set('cuenta-nueva');
    epoch.update((value) => value + 1);
    request.flush({ token: 'tardío', user: { id: 1, username: 'admin' } });
    await expect(proving).rejects.toBeDefined();
    await expect(pending).resolves.toBeNull();
    expect(adopted).toEqual([]);
    expect(token()).toBe('cuenta-nueva');
  });

  it('cierra la prueba si el almacén rechaza la renovación al adoptarla', async () => {
    const pending = service.prove();
    const proving = service.withPassword('contraseña');
    renewAllowed = false;
    http.expectOne('/api/auth/reauth').flush({ token: 'nuevo', user: { id: 1, username: 'admin' } });
    await expect(proving).rejects.toBeDefined();
    await expect(pending).resolves.toBeNull();
    expect(service.open()).toBe(false);
    expect(service.busy()).toBe(false);
    expect(adopted).toEqual([]);
    expect(token()).toBe('original');
  });

  it('rechaza una respuesta de reautenticación de otro usuario', async () => {
    const pending = service.prove();
    const proving = service.withPassword('contraseña');
    http.expectOne('/api/auth/reauth').flush({ token: 'otra', user: { id: 2, username: 'otra' } });
    await expect(proving).rejects.toBeDefined();
    await expect(pending).resolves.toBeNull();
    expect(adopted).toEqual([]);
  });

  it('cierra el diálogo si cambia la sesión, sin esperar una respuesta', async () => {
    const pending = service.prove();
    expect(service.open()).toBe(true);
    token.set('cuenta-nueva');
    userId.set(2);
    epoch.update((value) => value + 1);
    TestBed.tick();
    expect(service.open()).toBe(false);
    await expect(pending).resolves.toBeNull();
  });

  it('no envía la llave si se cancela mientras el navegador espera la credencial', async () => {
    let resolveCredential!: (value: PasskeyCredentialJson) => void;
    getCredential = () => new Promise((resolve) => { resolveCredential = resolve; });
    const pending = service.prove();
    const proving = service.withPasskey();
    http.expectOne('/api/auth/reauth/passkey/options').flush({ challenge: 'abc' });
    await Promise.resolve();
    service.cancel();
    await pending;
    resolveCredential({ id: 'cred', response: {} } as PasskeyCredentialJson);
    await expect(proving).rejects.toBeDefined();
    http.expectNone('/api/auth/reauth/passkey');
    expect(adopted).toEqual([]);
  });

  it('una respuesta cancelada no altera la confirmación nueva que sigue ocupada', async () => {
    const oldPending = service.prove();
    const oldProof = service.withPassword('primera');
    const oldRequest = http.expectOne('/api/auth/reauth');
    service.cancel();
    await oldPending;
    const newPending = service.prove();
    const newProof = service.withPassword('segunda');
    const newRequest = http.expectOne('/api/auth/reauth');
    oldRequest.flush({ token: 'tardío', user: { id: 1, username: 'admin' } });
    await expect(oldProof).rejects.toBeDefined();
    expect(service.open()).toBe(true);
    expect(service.busy()).toBe(true);
    newRequest.flush({ token: 'vigente', user: { id: 1, username: 'admin' } });
    await newProof;
    await expect(newPending).resolves.toMatchObject({ toToken: 'vigente' });
    expect(adopted.map((response) => response.token)).toEqual(['vigente']);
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
    answer.flush({ token: 'con-llave', user: { id: 1, username: 'admin' } });
    await proving;
    await expect(pending).resolves.toEqual({ fromEpoch: 1, fromToken: 'original', toEpoch: 2, toToken: 'con-llave' });
    expect(adopted[0].token).toBe('con-llave');
  });
});
