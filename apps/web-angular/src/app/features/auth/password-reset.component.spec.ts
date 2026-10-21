import { Location } from '@angular/common';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { PasswordResetComponent, PasswordResetMode } from './password-reset.component';

describe('PasswordResetComponent (ADR 0036)', () => {
  let http: HttpTestingController;
  let token: string | null;

  beforeEach(async () => {
    token = 'abc.def';
    await TestBed.configureTestingModule({
      imports: [PasswordResetComponent, HttpClientTestingModule],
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

  function render(mode: PasswordResetMode) {
    const fixture = TestBed.createComponent(PasswordResetComponent);
    fixture.componentRef.setInput('mode', mode);
    fixture.detectChanges();
    return fixture;
  }

  it('asks for the link and says the same whatever the API knows', () => {
    const fixture = render('request');
    const component = fixture.componentInstance;
    component.identifier.set('  nube_tinta ');
    component.submit();
    const req = http.expectOne('/api/auth/password-reset');
    expect(req.request.body).toEqual({ identifier: 'nube_tinta' });
    req.flush(null, { status: 202, statusText: 'Accepted' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Si esa cuenta existe, le hemos escrito');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
  });

  it('checks the new password locally before sending, then confirms with the token and drops it from the URL', () => {
    const location = TestBed.inject(Location);
    location.go('/correo/contrasena?token=abc.def');
    const fixture = render('confirm');
    expect(location.path()).toBe('/correo/contrasena');
    const component = fixture.componentInstance;

    component.password.set('corta');
    component.submit();
    http.expectNone('/api/auth/password-reset/confirm');
    expect(component.error()).toBeTruthy();

    component.password.set('NuevaClave2026');
    component.submit();
    const req = http.expectOne('/api/auth/password-reset/confirm');
    expect(req.request.body).toEqual({ token: 'abc.def', password: 'NuevaClave2026' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Contraseña cambiada');
    expect(component.password()).toBe('');
  });

  it('shows the API problem for a used link and offers another one', () => {
    const fixture = render('confirm');
    fixture.componentInstance.password.set('NuevaClave2026');
    fixture.componentInstance.submit();
    http.expectOne('/api/auth/password-reset/confirm').flush(
      { detail: 'El enlace no es válido, ha caducado o ya se usó.' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('ya se usó');
    expect(text).toContain('Pedir otro enlace');
  });

  it('without a token the confirm page asks to open the mail link as it came', () => {
    token = null;
    const fixture = render('confirm');
    expect(fixture.nativeElement.textContent).toContain('Al enlace le falta el código');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
  });
});
