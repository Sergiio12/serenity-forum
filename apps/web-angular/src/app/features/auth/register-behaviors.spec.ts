import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { RegisterComponent } from './register.component';

describe('RegisterComponent — alta con disponibilidad en vivo', () => {
  let fixture: ComponentFixture<RegisterComponent>;
  let availabilityCalls: string[];
  let available: boolean;
  let registerCalls: Array<{ username: string; email: string; password: string; inviteCode: string | undefined }>;
  let registerFails: boolean;
  let registerPending: boolean;
  let router: Router;
  let queryParams: Record<string, string>;

  const setup = (): RegisterComponent => {
    fixture = TestBed.createComponent(RegisterComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    availabilityCalls = [];
    available = true;
    registerCalls = [];
    registerFails = false;
    registerPending = false;
    queryParams = {};
    TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: { get: (key: string) => queryParams[key] ?? null } } },
        },
        {
          provide: ForumApi,
          useValue: {
            site: () => of({ accessMode: 'PUBLIC', name: 'Serenity', privateMessage: '', announcements: [], minimumAge: 16 }),
            usernameAvailable: (name: string) => {
              availabilityCalls.push(name);
              return of({ available, reason: available ? '¡Está libre!' : 'Ya está en uso.' });
            },
          },
        },
        {
          provide: AuthStore,
          useValue: {
            register: (username: string, email: string, password: string, inviteCode?: string) => {
              registerCalls.push({ username, email, password, inviteCode });
              if (registerFails) {
                return throwError(() => ({ error: { detail: 'Ya existe una cuenta con ese correo.' } }));
              }
              return registerPending
                ? of({ token: null, user: null, emailVerificationPending: true })
                : of({ token: 'jwt', user: null });
            },
          },
        },
        { provide: FeedbackService, useValue: { error: () => undefined } },
      ],
    });
    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  it('el usuario disponible se confirma tras la pausa de escritura', fakeAsync(() => {
    const component = setup();
    component.onUsernameInput('  viento_sur ');
    expect(component.usernameStatus()).toBe('checking');
    expect(availabilityCalls).toEqual([]); // todavía en la pausa de 350 ms

    tick(350);
    expect(availabilityCalls).toEqual(['viento_sur']); // consulta recortada
    expect(component.usernameStatus()).toBe('free');
    expect(component.usernameMessage()).toBe('¡Está libre!');
  }));

  it('escribir de nuevo cancela la consulta anterior (debounce)', fakeAsync(() => {
    const component = setup();
    component.onUsernameInput('nube');
    tick(200);
    component.onUsernameInput('nube_de_tinta');
    tick(350);

    expect(availabilityCalls).toEqual(['nube_de_tinta']); // solo la última
    expect(component.usernameStatus()).toBe('free');
  }));

  it('el formato ilegal se explica al momento, sin consultar la API', fakeAsync(() => {
    const component = setup();
    component.onUsernameInput('a');
    expect(component.usernameStatus()).toBe('invalid');
    expect(component.usernameMessage()).toBe('Debe tener entre 3 y 20 caracteres.');

    component.onUsernameInput('nombre con espacios');
    expect(component.usernameMessage()).toBe('Solo letras, números y guion bajo, sin espacios ni acentos.');

    tick(500);
    expect(availabilityCalls).toEqual([]);

    component.onUsernameInput('');
    expect(component.usernameStatus()).toBe('idle');
    expect(component.usernameMessage()).toBe('');
  }));

  it('el campo de usuario anuncia su pista, su estado y su error (aria-describedby / aria-invalid)', fakeAsync(() => {
    const component = setup();
    const field = (): HTMLInputElement => fixture.nativeElement.querySelector('#username');
    expect(field().getAttribute('aria-describedby')).toBe('username-hint');
    expect(field().hasAttribute('aria-invalid')).toBe(false);

    component.onUsernameInput('a');
    fixture.detectChanges();
    expect(field().getAttribute('aria-describedby')).toBe('username-hint username-status');
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(fixture.nativeElement.querySelector('#username-status')?.textContent).toContain('entre 3 y 20');
    tick(500);
  }));

  it('un usuario ocupado bloquea el alta sin llamar al servidor', fakeAsync(() => {
    available = false;
    const component = setup();
    component.onUsernameInput('admin_root');
    tick(350);
    expect(component.usernameStatus()).toBe('taken');

    component.email.set('x@y.z');
    component.password.set('Password123');
    component.acceptsRules.set(true);
    component.confirmsAge.set(true);
    component.submit();

    expect(registerCalls).toEqual([]);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  }));

  it('una respuesta tardía OTRA consulta más nueva manda', fakeAsync(() => {
    const component = setup();
    component.onUsernameInput('primera');
    tick(350);
    expect(availabilityCalls).toEqual(['primera']);

    // La usuaria cambia de idea antes de que se use la respuesta:
    component.onUsernameInput('segunda');
    tick(350); // resuelve la segunda; la primera ya no confirma nada

    expect(component.usernameStatus()).toBe('free'); // solo la actual manda
  }));

  it('el alta navega a presentaciones y el error del servidor se muestra en la tarjeta', () => {
    const component = setup();
    component.username.set('viento_sur');
    component.usernameStatus.set('free');
    component.email.set('viento@correo.es');
    component.password.set('Password123');
    component.acceptsRules.set(true);
    component.confirmsAge.set(true);

    component.submit();
    expect(registerCalls).toEqual([{ username: 'viento_sur', email: 'viento@correo.es', password: 'Password123', inviteCode: undefined }]);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/c/presentaciones');

    registerFails = true;
    component.submit();
    expect(component.error()).toBe('Ya existe una cuenta con ese correo.');
    expect(component.sending()).toBe(false);
    // Lo que importa es que la persona lo lea: en la tarjeta, como alerta.
    fixture.detectChanges();
    const alert = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Ya existe una cuenta con ese correo.');
  });

  it('«Crear cuenta» siempre se alcanza con Tab: sin las casillas, explica y lleva el foco a la primera que falta', () => {
    const component = setup();
    component.username.set('viento_sur');
    component.usernameStatus.set('free');
    component.email.set('viento@correo.es');
    component.password.set('Password123');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const submit = el.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(submit.disabled).toBe(false);

    component.submit();
    fixture.detectChanges();
    expect(registerCalls).toEqual([]);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('marca las dos casillas');
    expect(document.activeElement).toBe(el.querySelector('#rules'));
    expect(el.querySelector('#rules')?.getAttribute('aria-invalid')).toBe('true');
    expect(el.querySelector('#age')?.getAttribute('aria-invalid')).toBe('true');

    component.acceptsRules.set(true);
    component.submit();
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('#age'));
    expect(el.querySelector('#rules')?.getAttribute('aria-invalid')).toBeNull();

    component.confirmsAge.set(true);
    component.submit();
    expect(registerCalls).toHaveLength(1);
    expect(component.consentMissing()).toBe(false);
  });

  it('con verificación por correo, el alta no navega: muestra a qué dirección se escribió', () => {
    registerPending = true;
    const component = setup();
    component.username.set('brisa_leve');
    component.usernameStatus.set('free');
    component.email.set('brisa@correo.es');
    component.password.set('Password123');
    component.acceptsRules.set(true);
    component.confirmsAge.set(true);

    component.submit();
    fixture.detectChanges();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(component.awaitingEmail()).toBe('brisa@correo.es');
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Revisa tu correo');
    expect(el.textContent).toContain('brisa@correo.es');
    expect(el.querySelector('form')).toBeNull();
  });

  it('con returnUrl, el alta vuelve a donde iba el visitante y «Entrar» lo conserva', () => {
    queryParams = { returnUrl: '/t/abc-123#post-k9' };
    const component = setup();
    expect(component.loginParams()).toEqual({ returnUrl: '/t/abc-123#post-k9' });
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector<HTMLAnchorElement>('.auth-switch a')!.getAttribute('href'))
      .toBe('/login?returnUrl=%2Ft%2Fabc-123%23post-k9');

    component.username.set('viento_sur');
    component.usernameStatus.set('free');
    component.email.set('viento@correo.es');
    component.password.set('Password123');
    component.acceptsRules.set(true);
    component.confirmsAge.set(true);
    component.submit();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/t/abc-123#post-k9');
  });

  it('un returnUrl externo no manda: el alta va a presentaciones', () => {
    queryParams = { returnUrl: '//evil.example/' };
    const component = setup();
    expect(component.returnUrl()).toBeNull();
    expect(component.loginParams()).toBeNull();
  });
});
