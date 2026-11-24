import { HttpErrorResponse, HttpEvent, HttpRequest, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';

import { AuthStore } from './auth-store';
import { stepUpInterceptor } from './step-up.interceptor';
import { StepUpProof, StepUpService } from './step-up.service';

describe('stepUpInterceptor — repetir solo dentro de la sesión original', () => {
  let proveAnswer: boolean;
  let proves: number;
  let token: string | null;
  let epoch: number;
  let attempts: HttpRequest<unknown>[];
  let proofAnswer: () => Promise<StepUpProof | null>;

  const stepUpProblem = () => new HttpErrorResponse({
    status: 403,
    error: { status: 403, type: 'urn:serenity:problem:step-up-required', detail: 'Confirma que eres tú.' },
  });

  const setup = () => {
    proves = 0;
    epoch = 1;
    token = 'viejo';
    attempts = [];
    proofAnswer = async () => {
      if (!proveAnswer || !token) { return null; }
      const fromToken = token;
      const fromEpoch = epoch;
      token = 'renovado';
      epoch++;
      return { fromToken, fromEpoch, toToken: token, toEpoch: epoch };
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: StepUpService, useValue: { prove: () => { proves++; return proofAnswer(); } } },
        { provide: AuthStore, useValue: { token: () => token, sessionEpoch: () => epoch } },
      ],
    });
  };

  const run = (url: string, firstAnswer: () => Observable<HttpEvent<unknown>>): Promise<HttpEvent<unknown>> => {
    const request = new HttpRequest('PUT', url, { grants: [] });
    const handler = (sent: HttpRequest<unknown>) => {
      attempts.push(sent);
      return attempts.length === 1 ? firstAnswer() : of(new HttpResponse({ status: 200, body: { ok: true } }));
    };
    return TestBed.runInInjectionContext(() => stepUpInterceptor(request, handler)).toPromise() as Promise<HttpEvent<unknown>>;
  };

  it('repite la misma petición con el token renovado', async () => {
    setup();
    proveAnswer = true;
    const event = await run('/api/admin/users/ana/permissions', () => throwError(() => stepUpProblem()));
    expect(proves).toBe(1);
    expect(attempts).toHaveLength(2);
    expect(attempts[1].headers.get('Authorization')).toBe('Bearer renovado');
    expect(attempts[1].body).toEqual({ grants: [] });
    expect((event as HttpResponse<unknown>).status).toBe(200);
  });

  it('si la persona cancela, no se repite la petición', async () => {
    setup();
    proveAnswer = false;
    await expect(run('/api/admin/site', () => throwError(() => stepUpProblem()))).rejects.toMatchObject({ status: 403 });
    expect(proves).toBe(1);
    expect(attempts).toHaveLength(1);
  });

  it('un 403 corriente u otro error pasa sin pedir nada', async () => {
    setup();
    proveAnswer = true;
    const forbidden = new HttpErrorResponse({ status: 403, error: { status: 403, detail: 'No puedes.' } });
    await expect(run('/api/admin/site', () => throwError(() => forbidden))).rejects.toBe(forbidden);
    attempts = [];
    const server = new HttpErrorResponse({ status: 500 });
    await expect(run('/api/admin/site', () => throwError(() => server))).rejects.toBe(server);
    expect(proves).toBe(0);
  });

  it('no interpreta un error de otro estado como petición de confirmación', async () => {
    setup();
    proveAnswer = true;
    const failure = new HttpErrorResponse({ status: 500, error: { type: 'urn:serenity:problem:step-up-required' } });
    await expect(run('/api/admin/site', () => throwError(() => failure))).rejects.toBe(failure);
    expect(proves).toBe(0);
  });

  it.each(['/api/auth/reauth', `${window.location.origin}/api/auth/reauth`, 'https://example.org/api/admin/site'])('no pide confirmación para %s', async (url) => {
    setup();
    proveAnswer = true;
    await expect(run(url, () => throwError(() => stepUpProblem()))).rejects.toMatchObject({ status: 403 });
    expect(proves).toBe(0);
  });

  it('no abre un diálogo para un 403 de una cuenta anterior', async () => {
    setup();
    proveAnswer = true;
    const response = new Subject<HttpEvent<unknown>>();
    const result = run('/api/admin/site', () => response);
    epoch++;
    token = 'otra-cuenta';
    response.error(stepUpProblem());
    await expect(result).rejects.toMatchObject({ status: 403 });
    expect(proves).toBe(0);
    expect(attempts).toHaveLength(1);
  });

  it('no repite una acción anterior si la sesión cambia después de la confirmación', async () => {
    setup();
    let resolveProof!: (proof: StepUpProof) => void;
    proofAnswer = () => new Promise((resolve) => { resolveProof = resolve; });
    const result = run('/api/admin/site', () => throwError(() => stepUpProblem()));
    expect(proves).toBe(1);
    epoch = 3;
    token = 'otra-cuenta';
    resolveProof({ fromEpoch: 1, fromToken: 'viejo', toEpoch: 2, toToken: 'renovado' });
    await expect(result).rejects.toMatchObject({ status: 403 });
    expect(attempts).toHaveLength(1);
  });
});
