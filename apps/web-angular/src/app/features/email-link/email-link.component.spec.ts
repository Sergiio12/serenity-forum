import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { EmailLinkAction, EmailLinkComponent } from './email-link.component';

describe('EmailLinkComponent', () => {
  let http: HttpTestingController;
  let token: string | null;

  beforeEach(async () => {
    token = 'abc.def';
    await TestBed.configureTestingModule({
      imports: [EmailLinkComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return token === null ? convertToParamMap({}) : convertToParamMap({ token });
              },
            },
          },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function render(action: EmailLinkAction) {
    const fixture = TestBed.createComponent(EmailLinkComponent);
    fixture.componentRef.setInput('action', action);
    fixture.detectChanges();
    return fixture;
  }

  it('confirms with the token from the link, without a session', () => {
    const fixture = render('confirm');
    const req = http.expectOne('/api/digest/confirm');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ token: 'abc.def' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Dirección confirmada');
  });

  it('unsubscribes on arrival: the link is the one click the mail promised', () => {
    const fixture = render('unsubscribe');
    http.expectOne('/api/digest/unsubscribe').flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Ya no recibirás más resúmenes');
  });

  it('shows the API problem for a stale link and points to Settings', () => {
    const fixture = render('confirm');
    http.expectOne('/api/digest/confirm').flush(
      { title: 'Bad Request', detail: 'El enlace no es válido o ha caducado.' },
      { status: 400, statusText: 'Bad Request' },
    );
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('No hemos podido confirmar la dirección');
    expect(text).toContain('El enlace no es válido o ha caducado.');
    expect(text).toContain('Ajustes › Notificaciones');
  });

  it('activates the account from the link and opens the session (ADR 0035)', () => {
    const fixture = render('verify');
    const req = http.expectOne('/api/auth/verify-email');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ token: 'abc.def' });
    req.flush({ token: 'jwt', user: { id: 7, username: 'brisa_leve', role: 'MEMBER' } });
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Cuenta activada');
    expect(sessionStorage.getItem('serenity.session') ?? '').toContain('brisa_leve');
    // Opening the session also opens the live notification channel: drain it.
    http.match(() => true).forEach((pending) => pending.flush(null, { status: 204, statusText: 'No Content' }));
    sessionStorage.clear();
  });

  it('a stale activation link says how to get a new one', () => {
    const fixture = render('verify');
    http.expectOne('/api/auth/verify-email').flush(
      { title: 'Bad Request', detail: 'El enlace no es válido o ha caducado.' },
      { status: 400, statusText: 'Bad Request' },
    );
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('No hemos podido activar la cuenta');
    expect(text).toContain('te enviaremos uno nuevo');
  });

  it('confirms the new address from the link and points to Settings (ADR 0046)', () => {
    const fixture = render('change');
    const req = http.expectOne('/api/auth/change-email/confirm');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ token: 'abc.def' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Dirección de correo actualizada');
    expect(fixture.nativeElement.textContent).toContain('resumen semanal');
  });

  it('a stale change link says the account keeps its previous address', () => {
    const fixture = render('change');
    http.expectOne('/api/auth/change-email/confirm').flush(
      { detail: 'El enlace no es válido, ha caducado o ya se usó.' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No hemos podido cambiar la dirección');
    expect(fixture.nativeElement.textContent).toContain('sigue con su dirección anterior');
  });

  it('takes the token out of the address once it has been used', () => {
    const location = TestBed.inject(Location);
    location.go('/correo/verificar?token=abc.def');
    render('verify');
    http.expectOne('/api/auth/verify-email').flush(
      { title: 'Bad Request', detail: 'caducado' }, { status: 400, statusText: 'Bad Request' });
    expect(location.path()).toBe('/correo/verificar');
  });

  it('does not call the API when the link has no token', () => {
    token = null;
    const fixture = render('unsubscribe');
    http.expectNone('/api/digest/unsubscribe');
    expect(fixture.nativeElement.textContent).toContain('Al enlace le falta el código');
  });
});
