import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DestroyRef, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { FORUM_HTTP_INTERCEPTORS } from '../app.config';
import { ModerationQueueSession } from '../features/moderation/moderation-queue-session';
import { SafetyReviewCoordinator } from '../features/moderation/safety-review-coordinator';
import { LatestRequests } from '../shared/latest-requests/latest-requests';
import { AuthStore } from './auth-store';
import { FeedbackService } from './feedback.service';
import { I18nService } from './i18n/i18n.service';
import { AuthResponse, SelfUser } from './models/api.models';
import { NotificationStreamService } from './notification-stream.service';
import { StepUpService } from './step-up.service';
import { WebAuthnService } from './webauthn.service';

const user = (id: number): SelfUser => ({ id, username: `cuenta-${id}`, role: 'ADMIN' } as SelfUser);
const session = (id: number, token: string): AuthResponse => ({ token, user: user(id) });
const stepUpRequired = { type: 'urn:serenity:problem:step-up-required' };

describe('cadena real de sesión e interceptores', () => {
  let client: HttpClient;
  let backend: HttpTestingController;
  let auth: AuthStore;
  let stepUp: StepUpService;
  let navigate: jest.Mock;
  let warning: jest.Mock;
  let success: jest.Mock;
  let feedbackError: jest.Mock;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    navigate = jest.fn().mockResolvedValue(true);
    warning = jest.fn();
    success = jest.fn();
    feedbackError = jest.fn();
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptors(FORUM_HTTP_INTERCEPTORS)),
      provideHttpClientTesting(),
      { provide: Router, useValue: { url: '/moderacion', navigate } },
      { provide: FeedbackService, useValue: { warning, success, error: feedbackError } },
      { provide: NotificationStreamService, useValue: { sync: jest.fn(), close: jest.fn() } },
      { provide: I18nService, useValue: { lang: () => 'es', set: jest.fn(), t: (value: string) => value } },
      { provide: WebAuthnService, useValue: { supported: () => false } },
    ] });
    client = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthStore);
    stepUp = TestBed.inject(StepUpService);
  });

  afterEach(() => {
    backend.verify();
    sessionStorage.clear();
    localStorage.clear();
  });

  const queueScope = () => TestBed.runInInjectionContext(() => {
    const owner = inject(DestroyRef);
    return ModerationQueueSession.forAuth(new LatestRequests(owner), owner, auth);
  });

  it('el 401 del reintento confirmado caduca la sesión renovada', async () => {
    auth.applyResponse(session(1, 'original'));
    const result = firstValueFrom(client.put('/api/admin/site', { enabled: true }));
    const failure = result.catch((error: unknown) => error);
    const original = backend.expectOne('/api/admin/site');
    expect(original.request.headers.get('Authorization')).toBe('Bearer original');
    original.flush(stepUpRequired, { status: 403, statusText: 'Forbidden' });
    expect(stepUp.open()).toBe(true);

    const proving = stepUp.withPassword('contraseña');
    backend.expectOne('/api/auth/reauth').flush(session(1, 'renovado'));
    await proving;
    await Promise.resolve();
    await Promise.resolve();
    const retry = backend.expectOne('/api/admin/site');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer renovado');
    retry.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await failure).toMatchObject({ status: 401 });
    expect(auth.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(warning).toHaveBeenCalledTimes(1);
  });

  it('dos acciones simultáneas comparten una confirmación y cada una se reintenta una sola vez', async () => {
    auth.applyResponse(session(1, 'original'));
    const first = firstValueFrom(client.put('/api/admin/site', { first: true }));
    const second = firstValueFrom(client.put('/api/admin/users', { second: true }));
    backend.expectOne('/api/admin/site').flush(stepUpRequired, { status: 403, statusText: 'Forbidden' });
    backend.expectOne('/api/admin/users').flush(stepUpRequired, { status: 403, statusText: 'Forbidden' });
    expect(stepUp.open()).toBe(true);
    const proving = stepUp.withPassword('contraseña');
    backend.expectOne('/api/auth/reauth').flush(session(1, 'renovado'));
    await proving;
    await Promise.resolve();
    await Promise.resolve();
    const firstRetry = backend.expectOne('/api/admin/site');
    const secondRetry = backend.expectOne('/api/admin/users');
    expect(firstRetry.request.headers.get('Authorization')).toBe('Bearer renovado');
    expect(secondRetry.request.headers.get('Authorization')).toBe('Bearer renovado');
    firstRetry.flush({ ok: 1 });
    secondRetry.flush({ ok: 2 });
    await expect(first).resolves.toEqual({ ok: 1 });
    await expect(second).resolves.toEqual({ ok: 2 });
    backend.expectNone('/api/auth/reauth');
  });

  it('una renovación verificada conserva borradores y aplica el resultado de la cola de la misma sesión', async () => {
    auth.applyResponse(session(1, 'original'));
    const epoch = auth.sessionEpoch();
    const boundary = auth.sessionBoundary();
    const queue = queueScope();
    queue.notes.set({ 7: 'borrador que sigue perteneciendo a la misma sesión' });
    const next = jest.fn(), stale = jest.fn(), error = jest.fn();
    client.post('/api/moderation/bans/7/lift', {}).subscribe(queue.guard('bans', stale, { next, error }));
    backend.expectOne('/api/moderation/bans/7/lift').flush(stepUpRequired, { status: 403, statusText: 'Forbidden' });
    const proving = stepUp.withPassword('contraseña');
    backend.expectOne('/api/auth/reauth').flush(session(1, 'renovado'));
    await proving;
    await Promise.resolve();
    await Promise.resolve();
    expect(auth.sessionEpoch()).toBe(epoch + 1);
    expect(auth.sessionBoundary()).toBe(boundary);
    expect(queue.reconcile()).toEqual([]);
    expect(queue.notes()[7]).toBe('borrador que sigue perteneciendo a la misma sesión');
    const retry = backend.expectOne('/api/moderation/bans/7/lift');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer renovado');
    retry.flush({ lifted: true });
    expect(next).toHaveBeenCalledWith({ lifted: true });
    expect(stale).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('una señal revisada tras confirmar identidad conserva su resultado y los demás borradores', async () => {
    auth.applyResponse(session(1, 'original'));
    const reviews = TestBed.inject(SafetyReviewCoordinator);
    const events: unknown[] = [];
    reviews.results.subscribe((event) => events.push(event));
    reviews.rememberDraft('otra', { outcome: 'ESCALATED', note: 'borrador privado' });
    expect(reviews.start('una', { outcome: 'NO_ACTION', note: 'revisada' })).toBe(true);
    backend.expectOne('/api/moderation/safety/una/review').flush(stepUpRequired, { status: 403, statusText: 'Forbidden' });
    const proving = stepUp.withPassword('contraseña');
    backend.expectOne('/api/auth/reauth').flush(session(1, 'renovado'));
    await proving;
    await Promise.resolve();
    await Promise.resolve();
    TestBed.tick();
    expect(reviews.draft('otra')?.note).toBe('borrador privado');
    expect(reviews.pending('una')).toBe(true);
    const retry = backend.expectOne('/api/moderation/safety/una/review');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer renovado');
    retry.flush({ key: 'una', status: 'REVIEWED' });
    expect(events).toEqual([{ key: 'una', reviewed: { key: 'una', status: 'REVIEWED' } }]);
    expect(success).toHaveBeenCalledWith('Señal revisada. Gracias por mirar.');
    expect(feedbackError).not.toHaveBeenCalled();
  });

  it('una renovación no conserva el acceso a permisos retirados durante la prueba', async () => {
    const staff = { ...user(1), role: 'STAFF' as const, permissions: ['moderation.bans', 'moderation.reports'] };
    auth.applyResponse({ token: 'original', user: staff });
    const queue = queueScope();
    queue.notes.set({ 7: 'borrador de denuncias' });
    const next = jest.fn(), stale = jest.fn();
    client.post('/api/moderation/bans/7/lift', {}).subscribe(queue.guard('bans', stale, { next }));
    backend.expectOne('/api/moderation/bans/7/lift').flush(stepUpRequired, { status: 403, statusText: 'Forbidden' });
    const proving = stepUp.withPassword('contraseña');
    backend.expectOne('/api/auth/reauth').flush({ token: 'renovado', user: { ...staff, permissions: ['moderation.reports'] } });
    await proving;
    await Promise.resolve();
    await Promise.resolve();
    // The live permission check protects even before the reconciliation effect runs.
    expect(queue.canShow('bans')).toBe(false);
    backend.expectOne('/api/moderation/bans/7/lift').flush({ lifted: true });
    expect(next).not.toHaveBeenCalled();
    expect(stale).toHaveBeenCalledTimes(1);
    expect(queue.reconcile()).toContain('bans');
    expect(queue.notes()[7]).toBe('borrador de denuncias');
  });

  it('un 401 del token anterior no cierra una reautenticación que ya terminó', async () => {
    auth.applyResponse(session(1, 'original'));
    const oldResult = firstValueFrom(client.get('/api/moderation/log')).catch((error: unknown) => error);
    const oldRequest = backend.expectOne('/api/moderation/log');
    const protectedResult = firstValueFrom(client.put('/api/admin/site', {}));
    backend.expectOne('/api/admin/site').flush(stepUpRequired, { status: 403, statusText: 'Forbidden' });
    const proving = stepUp.withPassword('contraseña');
    backend.expectOne('/api/auth/reauth').flush(session(1, 'renovado'));
    await proving;
    await Promise.resolve();
    await Promise.resolve();
    backend.expectOne('/api/admin/site').flush({ ok: true });
    await expect(protectedResult).resolves.toEqual({ ok: true });
    oldRequest.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await oldResult).toMatchObject({ status: 401 });
    expect(auth.token()).toBe('renovado');
    expect(auth.isAuthenticated()).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    expect(warning).not.toHaveBeenCalled();
  });

  it('una prueba anterior no se adopta tras otro inicio de sesión, aunque sea la misma cuenta y token', async () => {
    auth.applyResponse(session(1, 'original'));
    const boundary = auth.sessionBoundary();
    const result = firstValueFrom(client.put('/api/admin/site', {})).catch((error: unknown) => error);
    backend.expectOne('/api/admin/site').flush(stepUpRequired, { status: 403, statusText: 'Forbidden' });
    const proving = stepUp.withPassword('contraseña');
    const request = backend.expectOne('/api/auth/reauth');
    auth.applyResponse(session(1, 'original'));
    expect(auth.sessionBoundary()).toBe(boundary + 1);
    request.flush(session(1, 'token-antiguo'));
    await expect(proving).rejects.toBeDefined();
    expect(await result).toMatchObject({ status: 403 });
    backend.expectNone('/api/admin/site');
    expect(auth.token()).toBe('original');
  });

  it('una respuesta de reautenticación antigua no adopta ni repite la acción bajo otra cuenta', async () => {
    auth.applyResponse(session(1, 'original'));
    const result = firstValueFrom(client.put('/api/admin/site', { enabled: true }));
    const failure = result.catch((error: unknown) => error);
    backend.expectOne('/api/admin/site').flush(stepUpRequired, { status: 403, statusText: 'Forbidden' });
    const proving = stepUp.withPassword('contraseña');
    const proofRequest = backend.expectOne('/api/auth/reauth');
    auth.applyResponse(session(2, 'otra-cuenta'));
    proofRequest.flush(session(1, 'tardío'));
    await expect(proving).rejects.toBeDefined();
    expect(await failure).toMatchObject({ status: 403 });
    backend.expectNone('/api/admin/site');
    expect(auth.user()?.id).toBe(2);
    expect(auth.token()).toBe('otra-cuenta');
  });

  it('un 403 tardío no abre la confirmación sobre la cuenta siguiente', async () => {
    auth.applyResponse(session(1, 'original'));
    const result = firstValueFrom(client.put('/api/admin/site', {}));
    const failure = result.catch((error: unknown) => error);
    const request = backend.expectOne('/api/admin/site');
    auth.applyResponse(session(2, 'otra-cuenta'));
    request.flush(stepUpRequired, { status: 403, statusText: 'Forbidden' });
    expect(await failure).toMatchObject({ status: 403 });
    expect(stepUp.open()).toBe(false);
    backend.expectNone('/api/admin/site');
    expect(auth.token()).toBe('otra-cuenta');
  });

  it('un /me y un 401 anteriores no cierran la cuenta recién iniciada', async () => {
    auth.applyResponse(session(1, 'original'));
    auth.verifySession();
    const me = backend.expectOne('/api/auth/me');
    const result = firstValueFrom(client.get('/api/moderation/log'));
    const failure = result.catch((error: unknown) => error);
    const log = backend.expectOne('/api/moderation/log');
    auth.applyResponse(session(2, 'otra-cuenta'));
    me.flush({}, { status: 401, statusText: 'Unauthorized' });
    log.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await failure).toMatchObject({ status: 401 });
    expect(auth.token()).toBe('otra-cuenta');
    expect(auth.user()?.id).toBe(2);
    expect(navigate).not.toHaveBeenCalled();
    expect(warning).not.toHaveBeenCalled();
  });

  it('una escritura privada de visitante termina sin red ni aviso y abre login', async () => {
    await new Promise<void>((resolve, reject) => client.post('/api/threads/7/reaction', {}).subscribe({
      complete: resolve, error: reject,
    }));
    backend.expectNone('/api/threads/7/reaction');
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/moderacion' } });
    expect(warning).not.toHaveBeenCalled();
  });
});
