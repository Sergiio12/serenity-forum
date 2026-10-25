import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { AuthResponse } from '../../core/models/api.models';
import { WebAuthnError, WebAuthnService } from '../../core/webauthn.service';
import { LoginComponent } from './login.component';

const BOARD_PUBLIC = { accessMode: 'PUBLIC' as const, name: 'Serenity', privateMessage: '', announcements: [] };
const BOARD_PRIVATE = { ...BOARD_PUBLIC, accessMode: 'PRIVATE' as const };

describe('LoginComponent — puerta de entrada', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let loginCalls: Array<{ identifier: string; password: string; remember: boolean; totp: string | undefined }>;
  let verifyCalls: Array<{ challenge: string; code: string }>;
  let toasts: string[];
  let nudges: string[];
  let remembered: { identifier: string } | null;
  let loginResponder: () => ReturnType<typeof of>;
  let verifyFails: boolean;
  let passkeyOptionsCalls: number;
  let passkeyVerifyCalls: Array<{ challenge: string; credential: unknown }>;
  let passkeyVerifyFails: boolean;
  let ceremony: () => Promise<{ id: string; response: Record<string, unknown> }>;
  let board: typeof BOARD_PUBLIC;
  let router: Router;
  let authenticated: boolean;
  let queryParams: Record<string, string>;

  const boot = (): LoginComponent => {
    fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    loginCalls = [];
    verifyCalls = [];
    toasts = [];
    nudges = [];
    remembered = null;
    verifyFails = false;
    passkeyOptionsCalls = 0;
    passkeyVerifyCalls = [];
    passkeyVerifyFails = false;
    ceremony = async () => ({ id: 'cred', response: {} });
    board = BOARD_PUBLIC;
    authenticated = false;
    queryParams = {};
    loginResponder = () => of({ token: 'jwt', user: null } as AuthResponse);

    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: { get: (key: string) => queryParams[key] ?? null } } },
        },
        { provide: ForumApi, useValue: { site: () => of(board) } },
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: () => authenticated,
            rememberedId: () => remembered,
            login: (identifier: string, password: string, remember: boolean, totp?: string) => {
              loginCalls.push({ identifier, password, remember, totp });
              return loginResponder();
            },
            verifyLogin: (challenge: string, code: string) => {
              verifyCalls.push({ challenge, code });
              return verifyFails ? throwError(() => new Error('bad code')) : of({ token: 'jwt', user: null });
            },
            passkeyOptions: () => {
              passkeyOptionsCalls++;
              return of({ challenge: 'AQID' });
            },
            verifyPasskey: (challenge: string, credential: unknown) => {
              passkeyVerifyCalls.push({ challenge, credential });
              return passkeyVerifyFails ? throwError(() => ({ status: 401 })) : of({ token: 'jwt', user: null });
            },
          },
        },
        { provide: WebAuthnService, useValue: { supported: () => false, get: () => ceremony() } },
        {
          provide: FeedbackService,
          useValue: { error: (m: string) => toasts.push(m), info: (m: string) => nudges.push(m) },
        },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);
    jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => jest.restoreAllMocks());

  it('consulta la configuración del sitio: foro público sin aviso especial', () => {
    const component = boot();
    expect(component.privateBoard()).toBe(false);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('h1')!.textContent).toContain('Entrar');
  });

  it('foro privado activa el mensaje de puerta de entrada', () => {
    board = BOARD_PRIVATE;
    const component = boot();
    expect(component.privateBoard()).toBe(true);
  });

  it('«recuérdame» de una visita anterior prellena SÓLO el identificador', () => {
    remembered = { identifier: 'nube_tinta' };
    const component = boot();

    expect(component.identifier()).toBe('nube_tinta');
    expect(component.password()).toBe(''); // la contraseña nunca se restaura
    expect(component.remember()).toBe(true);
    expect(loginCalls).toEqual([]); // prellena, jamás entra solo
  });

  it('entrar recorta el identificador, manda el recuerdo activo y navega a la portada', () => {
    const component = boot();
    component.identifier.set('  nube_tinta  ');
    component.password.set('secreto');

    component.submit();

    expect(loginCalls).toEqual([{ identifier: 'nube_tinta', password: 'secreto', remember: true, totp: undefined }]);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
    expect(component.sending()).toBe(false);
  });

  it('con returnUrl interno, entrar vuelve a donde iba el visitante y el enlace a registro lo conserva', () => {
    queryParams = { returnUrl: '/t/abc-123?page=2#post-k9' };
    const component = boot();
    expect(component.returnUrl()).toBe('/t/abc-123?page=2#post-k9');
    expect(component.registerParams()).toEqual({ returnUrl: '/t/abc-123?page=2#post-k9' });
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector<HTMLAnchorElement>('.auth-switch a')!.getAttribute('href'))
      .toBe('/register?returnUrl=%2Ft%2Fabc-123%3Fpage%3D2%23post-k9');

    component.identifier.set('nube_tinta');
    component.password.set('secreto');
    component.submit();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/t/abc-123?page=2#post-k9');
  });

  it('un returnUrl externo o hacia el propio login se ignora: se va a la portada', () => {
    queryParams = { returnUrl: 'https://evil.example/' };
    const component = boot();
    expect(component.returnUrl()).toBeNull();
    expect(component.registerParams()).toBeNull();
    component.identifier.set('nube_tinta');
    component.password.set('secreto');
    component.submit();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('quien ya tiene sesión no ve el formulario: sigue al destino sin llamar a la API', () => {
    authenticated = true;
    queryParams = { returnUrl: '/vigilados' };
    boot();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/vigilados');
    expect(loginCalls).toEqual([]);
  });

  it('sin identificador/contraseña o con envío en curso no sale la petición', () => {
    const component = boot();
    component.submit();
    expect(loginCalls).toEqual([]);
    component.identifier.set('x');
    component.password.set('y');
    component.sending.set(true);
    component.submit();
    expect(loginCalls).toEqual([]);
  });

  it('el desafío de segundo factor NO navega: espera el código TOTP', () => {
    loginResponder = () => of({ token: null, user: null, totpRequired: true, challengeToken: 'ch-99' } as AuthResponse);
    const component = boot();
    component.identifier.set('admin');
    component.password.set('secreto');

    component.submit();

    expect(component.challengeToken()).toBe('ch-99');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(component.sending()).toBe(false);
  });

  it('verificar el TOTP limpia espacios del código, entra y navega', () => {
    const component = boot();
    component.challengeToken.set('ch-99');
    component.totpCode.set('12 34 56');

    component.verifyTotp();

    expect(verifyCalls).toEqual([{ challenge: 'ch-99', code: '123456' }]);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');

    // un código de otra longitud jamás sale
    component.challengeToken.set('ch-99');
    component.totpCode.set('12345');
    verifyCalls.length = 0;
    component.verifyTotp();
    expect(verifyCalls).toEqual([]);
  });

  it('TOTP incorrecto avisa con una segunda oportunidad sin navegar', () => {
    verifyFails = true;
    const component = boot();
    component.challengeToken.set('ch-99');
    component.totpCode.set('000000');

    component.verifyTotp();

    expect(toasts).toEqual(['Código incorrecto o caducado. Inténtalo de nuevo.']);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(component.sending()).toBe(false);
  });

  it('el desafío anuncia qué segundos factores valen: solo llave, solo código o ambos', () => {
    loginResponder = () => of({
      token: null, user: null, totpRequired: true, challengeToken: 'ch-1', secondFactor: { totp: false, passkey: true },
    } as AuthResponse);
    const component = boot();
    component.identifier.set('admin');
    component.password.set('secreto');
    component.submit();
    fixture.detectChanges();

    expect(component.passkeyOffered()).toBe(true);
    expect(component.totpOffered()).toBe(false);
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('#passkey-signin')).not.toBeNull();
    expect(page.querySelector('#totp')).toBeNull();
    // jsdom has no authenticator: the button says so instead of failing silently
    expect(page.textContent).toContain('Este navegador no admite llaves de acceso.');

    // without the field (older API) the code step is the only one, as before
    loginResponder = () => of({ token: null, user: null, totpRequired: true, challengeToken: 'ch-2' } as AuthResponse);
    component.challengeToken.set(null);
    component.submit();
    fixture.detectChanges();
    expect(component.totpOffered()).toBe(true);
    expect(component.passkeyOffered()).toBe(false);
    expect(page.querySelector('#totp')).not.toBeNull();
    expect(page.querySelector('#passkey-signin')).toBeNull();
  });

  it('entrar con la llave: opciones → autenticador → verificación → navega; cancelar no avisa', async () => {
    const component = boot();
    component.challengeToken.set('ch-1');
    component.passkeyOffered.set(true);
    component.passkeySupported.set(true);

    component.verifyPasskey();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(passkeyOptionsCalls).toBe(1);
    expect(passkeyVerifyCalls).toEqual([{ challenge: 'ch-1', credential: { id: 'cred', response: {} } }]);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
    expect(component.sending()).toBe(false);

    ceremony = () => Promise.reject(new WebAuthnError('cancelled'));
    component.verifyPasskey();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(toasts).toEqual([]);
    expect(component.challengeToken()).toBe('ch-1');
    expect(component.sending()).toBe(false);
  });

  it('una llave rechazada por la API vuelve al primer paso con aviso', async () => {
    passkeyVerifyFails = true;
    const component = boot();
    component.challengeToken.set('ch-1');
    component.passkeyOffered.set(true);
    component.passkeySupported.set(true);

    component.verifyPasskey();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(toasts).toEqual(['La llave de acceso no se pudo verificar. Vuelve a entrar.']);
    expect(component.challengeToken()).toBeNull();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('un error de la API enseña el detalle del servidor o el mensaje genérico', () => {
    loginResponder = () => throwError(() => ({ error: { detail: 'Cuenta suspendida.' } }));
    const component = boot();
    component.identifier.set('nube_tinta');
    component.password.set('mala');

    component.submit();

    expect(toasts).toEqual(['Cuenta suspendida.']);
    expect(component.sending()).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();

    loginResponder = () => throwError(() => new Error('network'));
    toasts.length = 0;
    component.submit();
    expect(toasts).toEqual(['No se pudo iniciar sesión.']);
  });

  it('una cuenta sin confirmar el correo recibe un aviso, no un error (ADR 0035)', () => {
    loginResponder = () => throwError(() => ({
      status: 403,
      error: { status: 403, type: 'urn:serenity:problem:email-unverified', detail: 'Confirma tu dirección de correo.' },
    }));
    const component = boot();
    component.identifier.set('brisa_leve');
    component.password.set('correcta');

    component.submit();

    expect(nudges).toEqual(['Confirma tu dirección de correo.']);
    expect(toasts).toEqual([]);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(component.sending()).toBe(false);
  });
});
