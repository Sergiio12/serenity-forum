import { HttpErrorResponse, HttpEvent, HttpRequest, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';

import { AuthStore } from './auth-store';
import { stepUpInterceptor } from './step-up.interceptor';
import { StepUpService } from './step-up.service';

describe('stepUpInterceptor — repetir la acción tras confirmar la identidad (S-56)', () => {
  let proveAnswer: boolean;
  let proves: number;
  let token: string | null;
  let attempts: HttpRequest<unknown>[];

  const stepUpProblem = () => new HttpErrorResponse({
    status: 403,
    error: { status: 403, type: 'urn:serenity:problem:step-up-required', detail: 'Confirma que eres tú.' },
  });

  const setup = () => {
    proves = 0;
    attempts = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: StepUpService, useValue: { prove: () => { proves++; return Promise.resolve(proveAnswer); } } },
        { provide: AuthStore, useValue: { token: () => token } },
      ],
    });
  };

  /** First answer is the given error; the retry succeeds. */
  const run = (url: string, firstAnswer: () => Observable<HttpEvent<unknown>>): Promise<HttpEvent<unknown>> => {
    const request = new HttpRequest('PUT', url, { grants: [] });
    const handler = (sent: HttpRequest<unknown>) => {
      attempts.push(sent);
      return attempts.length === 1 ? firstAnswer() : of(new HttpResponse({ status: 200, body: { ok: true } }));
    };
    return TestBed.runInInjectionContext(() => stepUpInterceptor(request, handler)).toPromise() as Promise<HttpEvent<unknown>>;
  };

  it('con la identidad confirmada repite la misma petición con el token nuevo', async () => {
    setup();
    proveAnswer = true;
    token = 'renovado';
    const event = await run('/api/admin/users/ana/permissions', () => throwError(() => stepUpProblem()));
    expect(proves).toBe(1);
    expect(attempts).toHaveLength(2);
    expect(attempts[1].headers.get('Authorization')).toBe('Bearer renovado');
    expect(attempts[1].body).toEqual({ grants: [] });
    expect((event as HttpResponse<unknown>).status).toBe(200);
  });

  it('si la persona cancela, la petición falla con su error original y no se repite', async () => {
    setup();
    proveAnswer = false;
    token = 'viejo';
    await expect(run('/api/admin/site', () => throwError(() => stepUpProblem()))).rejects.toMatchObject({ status: 403 });
    expect(proves).toBe(1);
    expect(attempts).toHaveLength(1);
  });

  it('un 403 corriente, u otro error, pasa de largo sin pedir nada', async () => {
    setup();
    proveAnswer = true;
    token = 'x';
    const forbidden = new HttpErrorResponse({ status: 403, error: { status: 403, detail: 'No puedes.' } });
    await expect(run('/api/admin/site', () => throwError(() => forbidden))).rejects.toBe(forbidden);
    attempts = [];
    const server = new HttpErrorResponse({ status: 500 });
    await expect(run('/api/admin/site', () => throwError(() => server))).rejects.toBe(server);
    expect(proves).toBe(0);
  });

  it('las propias llamadas de reautenticación nunca se repiten', async () => {
    setup();
    proveAnswer = true;
    token = 'x';
    await expect(run('/api/auth/reauth', () => throwError(() => stepUpProblem()))).rejects.toMatchObject({ status: 403 });
    expect(proves).toBe(0);
  });
});
