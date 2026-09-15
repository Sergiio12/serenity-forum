import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { AuthResponse } from '../../core/models/api.models';
import { LoginComponent } from './login.component';

const BOARD_PUBLIC = { accessMode: 'PUBLIC' as const, name: 'Serenity', privateMessage: '', announcements: [] };
const BOARD_PRIVATE = { ...BOARD_PUBLIC, accessMode: 'PRIVATE' as const };

describe('LoginComponent — puerta de entrada', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let loginCalls: Array<{ identifier: string; password: string; remember: boolean; totp: string | undefined }>;
  let verifyCalls: Array<{ challenge: string; code: string }>;
  let toasts: string[];
  let remembered: { identifier: string; password: string } | null;
  let loginResponder: () => ReturnType<typeof of>;
  let verifyFails: boolean;
  let board: typeof BOARD_PUBLIC;
  let router: Router;

  const boot = (): LoginComponent => {
    fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    loginCalls = [];
    verifyCalls = [];
    toasts = [];
    remembered = null;
    verifyFails = false;
    board = BOARD_PUBLIC;
    loginResponder = () => of({ token: 'jwt', user: null } as AuthResponse);

    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        { provide: ForumApi, useValue: { site: () => of(board) } },
        {
          provide: AuthStore,
          useValue: {
            rememberedCredentials: () => remembered,
            login: (identifier: string, password: string, remember: boolean, totp?: string) => {
              loginCalls.push({ identifier, password, remember, totp });
              return loginResponder();
            },
            verifyLogin: (challenge: string, code: string) => {
              verifyCalls.push({ challenge, code });
              return verifyFails ? throwError(() => new Error('bad code')) : of({ token: 'jwt', user: null });
            },
          },
        },
        { provide: FeedbackService, useValue: { error: (m: string) => toasts.push(m) } },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);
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

  it('«recuérdame» de una visita anterior prellena el formulario sin entrar', () => {
    remembered = { identifier: 'nube_tinta', password: 'recordada' };
    const component = boot();

    expect(component.identifier()).toBe('nube_tinta');
    expect(component.password()).toBe('recordada');
    expect(component.remember()).toBe(true);
    expect(loginCalls).toEqual([]); // prellena, jamás entra solo
  });

  it('entrar recorta el identificador, manda el recuerdo activo y navega a la portada', () => {
    const component = boot();
    component.identifier.set('  nube_tinta  ');
    component.password.set('secreto');

    component.submit();

    expect(loginCalls).toEqual([{ identifier: 'nube_tinta', password: 'secreto', remember: true, totp: undefined }]);
    expect(router.navigate).toHaveBeenCalledWith(['/']);
    expect(component.sending()).toBe(false);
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
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.sending()).toBe(false);
  });

  it('verificar el TOTP limpia espacios del código, entra y navega', () => {
    const component = boot();
    component.challengeToken.set('ch-99');
    component.totpCode.set('12 34 56');

    component.verifyTotp();

    expect(verifyCalls).toEqual([{ challenge: 'ch-99', code: '123456' }]);
    expect(router.navigate).toHaveBeenCalledWith(['/']);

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
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.sending()).toBe(false);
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
});
