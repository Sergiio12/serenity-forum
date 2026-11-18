import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EMPTY, Subject, of, throwError } from 'rxjs';

import { SanctionGateComponent } from './sanction-gate.component';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { AuthStore } from '../../core/auth-store';
import { SanctionView } from '../../core/models/api.models';
import { I18nService } from '../../core/i18n/i18n.service';
import { SanctionAppealOperations } from './sanction-appeal-operations';

const FIXED_NOW = new Date('2026-09-15T12:00:00Z');

const buildSanction = (over: Partial<SanctionView> = {}): SanctionView => ({
  banned: true,
  banId: 23,
  reason: 'Compartir contenido sensible sin marcar.',
  issuedByUsername: 'Eva',
  createdAt: '2026-09-10T08:00:00Z',
  expiresAt: null,
  remainingSeconds: -1,
  appeal: null,
  isolatedFrom: [],
  ...over,
});

describe('SanctionGateComponent — puerta de sanción', () => {
  let fixture: ComponentFixture<SanctionGateComponent>;
  let createCalls: string[];
  let banIds: Array<number | null | undefined>;
  let logouts: number;
  let createFails: boolean;
  let emptyResponse: boolean;
  let pending: Subject<{ id: number }> | null;
  let toasts: Array<{ kind: string; message: string }>;
  const authenticated = signal(true);
  const user = signal<{ id: number; username: string } | null>({ id: 1, username: 'primera' });
  const boundary = signal(0);

  const setup = (sanction = buildSanction()) => {
    TestBed.configureTestingModule({
      imports: [SanctionGateComponent],
      providers: [
        {
          provide: ForumApi,
          useValue: {
            createAppeal: (message: string, banId?: number | null) => {
              createCalls.push(message);
              banIds.push(banId);
              return pending ?? (emptyResponse ? EMPTY : createFails
                ? throwError(() => ({ error: { detail: 'Ya tienes una apelación en revisión.' } }))
                : of({ id: 9 }));
            },
          },
        },
        {
          provide: FeedbackService,
          useValue: {
            info: (message: string) => toasts.push({ kind: 'info', message }),
            error: (message: string) => toasts.push({ kind: 'error', message }),
          },
        },
        { provide: AuthStore, useValue: { logout: () => logouts++, isAuthenticated: authenticated,
          user, sessionBoundary: boundary } },
      ],
    });
    fixture = TestBed.createComponent(SanctionGateComponent);
    fixture.componentRef.setInput('sanction', sanction);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    jest.useFakeTimers({ now: FIXED_NOW });
    createCalls = [];
    banIds = [];
    createFails = false;
    emptyResponse = false;
    pending = null;
    logouts = 0;
    toasts = [];
    authenticated.set(true);
    user.set({ id: 1, username: 'primera' });
    boundary.set(0);
  });

  afterEach(() => {
    fixture.destroy(); // detiene el ticker del contador
    jest.useRealTimers();
  });

  it('una sanción sin fecha muestra el sello permanente', () => {
    const component = setup();
    expect(component.remainingLabel()).toBe('permanente');
  });

  it('la cuenta atrás formatea días y hh:mm:ss con ceros', () => {
    const component = setup(buildSanction({
      expiresAt: '2026-09-16T14:30:15Z',
      remainingSeconds: 95_415,
    }));
    expect(component.remainingLabel()).toBe('1d 02:30:15');
  });

  it('la cuenta atrás bajo un día omite los días', () => {
    const component = setup(buildSanction({
      expiresAt: '2026-09-15T18:05:01Z',
      remainingSeconds: 21_901,
    }));
    expect(component.remainingLabel()).toBe('06:05:01');
  });

  it('conserva el último segundo parcial hasta el instante de vencimiento', () => {
    const component = setup(buildSanction({
      expiresAt: '2026-09-15T12:00:01.500Z', remainingSeconds: 2,
    }));
    expect(component.remainingLabel()).toBe('00:00:02');
    jest.advanceTimersByTime(1000);
    expect(component.remainingLabel()).toBe('00:00:01');
    jest.advanceTimersByTime(1000);
    expect(component.remainingLabel()).toBe('00:00:00');
  });

  it('el reloj utiliza el tiempo del servidor aunque el reloj del dispositivo esté desajustado', () => {
    const component = setup(buildSanction({
      expiresAt: '2026-09-15T10:00:00Z', remainingSeconds: 12,
    }));
    const reached = jest.spyOn(component.expiryReached, 'emit');
    expect(component.remainingLabel()).toBe('00:00:12');
    jest.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(component.remainingLabel()).toBe('00:00:11');
    expect(component.hasExpired()).toBe(false);
    expect(reached).not.toHaveBeenCalled();
  });

  it('al terminar comprueba una vez, conserva el foco y permite reintentar sin enviar una apelación', () => {
    const sanction = buildSanction({ expiresAt: '2026-09-15T12:00:02Z', remainingSeconds: 2 });
    const component = setup(sanction);
    component.appealBox.set('Solicito revisar esta sanción.');
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement;
    button.focus();
    const reached = jest.spyOn(component.expiryReached, 'emit');
    jest.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(reached).toHaveBeenCalledTimes(1);
    expect(component.hasExpired()).toBe(true);
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-busy')).toBeNull();
    button.click();
    component.fileAppeal();
    expect(createCalls).toEqual([]);
    expect(fixture.nativeElement.querySelector('.expiry-check [role="status"]').textContent)
      .toContain('Comprueba el estado');

    fixture.componentRef.setInput('checking', true);
    fixture.detectChanges();
    const retry = fixture.nativeElement.querySelector('.gate-status-check') as HTMLButtonElement;
    expect(retry.getAttribute('aria-busy')).toBe('true');
    retry.click();
    expect(reached).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('checking', false);
    fixture.componentRef.setInput('checkFailed', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.expiry-check [role="status"]').textContent)
      .toContain('Inténtalo de nuevo');
    retry.click();
    expect(reached).toHaveBeenCalledTimes(2);

    // An unchanged expired response must not start a request loop.
    fixture.componentRef.setInput('sanction', { ...sanction, remainingSeconds: 0 });
    fixture.detectChanges();
    jest.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(reached).toHaveBeenCalledTimes(2);
    // If the server says there is still time, check again when it actually runs out.
    fixture.componentRef.setInput('sanction', { ...sanction, remainingSeconds: 1 });
    fixture.detectChanges();
    jest.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(reached).toHaveBeenCalledTimes(3);
  });

  it('una respuesta de apelación no avisa ni actualiza otra sesión', () => {
    pending = new Subject();
    const component = setup();
    const emit = jest.spyOn(component.appealed, 'emit');
    component.appealBox.set('Solicito una revisión de mi sanción.');
    component.fileAppeal();
    expect(createCalls).toHaveLength(1);
    user.set({ id: 2, username: 'segunda' });
    boundary.update((value) => value + 1);
    pending.next({ id: 9 });
    expect(toasts).toEqual([]);
    expect(emit).not.toHaveBeenCalled();
  });

  it('al cambiar la sanción no mezcla su borrador ni el resultado de una petición anterior', () => {
    pending = new Subject();
    const component = setup();
    const emit = jest.spyOn(component.appealed, 'emit');
    component.appealBox.set('Apelación sobre la primera decisión.');
    component.fileAppeal();
    fixture.componentRef.setInput('sanction', buildSanction({
      banId: 24, reason: 'Otra decisión', createdAt: '2026-09-15T10:00:00Z',
    }));
    fixture.detectChanges();
    expect(component.appealBox()).toBe('');
    expect(component.changedDecision()).toBe(true);
    expect(fixture.nativeElement.querySelector('.decision-notice').textContent).toContain('La sanción cambió');
    pending.next({ id: 9 });
    expect(toasts).toEqual([]);
    expect(emit).not.toHaveBeenCalled();
  });

  it('un envío sigue bloqueado tras destruir la puerta y volver a la misma cuenta', () => {
    pending = new Subject();
    const component = setup();
    const changes: number[] = [];
    const subscription = TestBed.inject(SanctionAppealOperations).changes.subscribe((id) => changes.push(id));
    component.appealBox.set('Solicito una revisión de mi sanción.');
    component.fileAppeal();
    fixture.destroy();
    boundary.update((value) => value + 1);

    fixture = TestBed.createComponent(SanctionGateComponent);
    fixture.componentRef.setInput('sanction', buildSanction());
    fixture.detectChanges();
    const next = fixture.componentInstance;
    expect(pending.observed).toBe(true);
    expect(next.sending()).toBe(true);
    next.appealBox.set('Otro intento de la misma apelación.');
    next.fileAppeal();
    expect(createCalls).toHaveLength(1);
    pending.next({ id: 9 });
    expect(next.sending()).toBe(false);
    expect(toasts).toEqual([]);
    expect(changes).toEqual([1]);
    subscription.unsubscribe();
  });

  it('un envío sin respuesta conserva el borrador, explica la incertidumbre y comprueba el estado', () => {
    emptyResponse = true;
    const component = setup();
    const emit = jest.spyOn(component.appealed, 'emit');
    component.appealBox.set('Solicito una revisión de mi sanción.');
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement;
    button.focus();
    button.click();
    fixture.detectChanges();

    expect(createCalls).toHaveLength(1);
    expect(component.sending()).toBe(false);
    expect(component.appealBox()).toBe('Solicito una revisión de mi sanción.');
    expect(toasts).toEqual([]);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button);
    expect(fixture.nativeElement.querySelector('#appeal-error[role="alert"]')?.textContent)
      .toContain('No se pudo confirmar el envío');
    expect(fixture.nativeElement.querySelector('#appeal-box').getAttribute('aria-describedby')).toContain('appeal-error');

    const check = fixture.nativeElement.querySelector('.gate-status-check') as HTMLButtonElement;
    expect(check.getAttribute('aria-describedby')).toBe('appeal-error');
    const reached = jest.spyOn(component.expiryReached, 'emit');
    fixture.componentRef.setInput('checking', true);
    fixture.detectChanges();
    expect(check.getAttribute('aria-busy')).toBe('true');
    check.click();
    expect(reached).not.toHaveBeenCalled();
    fixture.componentRef.setInput('checking', false);
    fixture.detectChanges();
    check.focus();
    check.click();
    expect(reached).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(check);
  });

  it.each([null, {}, { id: 0 }])('un envío sin identificador válido (%p) no se anuncia como éxito', (response) => {
    const component = setup();
    const emit = jest.spyOn(component.appealed, 'emit');
    jest.spyOn(TestBed.inject(ForumApi), 'createAppeal').mockReturnValueOnce(of(response as never));
    component.appealBox.set('Solicito una revisión de mi sanción.');
    component.fileAppeal();
    fixture.detectChanges();
    expect(component.sending()).toBe(false);
    expect(component.appealBox()).toBe('Solicito una revisión de mi sanción.');
    expect(fixture.nativeElement.querySelector('#appeal-error[role="alert"]')?.textContent)
      .toContain('No se pudo confirmar el envío');
    expect(emit).toHaveBeenCalledTimes(1);
    expect(toasts).toEqual([]);
  });

  it('el botón de comprobación conserva el foco si la sanción vence tras una respuesta vacía', () => {
    emptyResponse = true;
    const component = setup(buildSanction({ expiresAt: '2026-09-15T12:00:02Z', remainingSeconds: 2 }));
    component.appealBox.set('Solicito una revisión de mi sanción.');
    component.fileAppeal();
    fixture.detectChanges();
    const retry = fixture.nativeElement.querySelector('.gate-status-check') as HTMLButtonElement;
    expect(retry).not.toBeNull();
    retry.focus();
    jest.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(component.hasExpired()).toBe(true);
    expect(document.activeElement).toBe(retry);
    expect(retry.getAttribute('aria-describedby')).toBe('gate-check-status');
    expect(fixture.nativeElement.querySelectorAll('.gate-status-check')).toHaveLength(1);
  });

  it('un envío vacío que termina tras salir no muestra avisos ajenos y revalida su cuenta', () => {
    pending = new Subject();
    const component = setup();
    const emit = jest.spyOn(component.appealed, 'emit');
    const changes: number[] = [];
    const subscription = TestBed.inject(SanctionAppealOperations).changes.subscribe((id) => changes.push(id));
    component.appealBox.set('Solicito una revisión de mi sanción.');
    component.fileAppeal();
    fixture.destroy();
    boundary.update((value) => value + 1);
    fixture = TestBed.createComponent(SanctionGateComponent);
    fixture.componentRef.setInput('sanction', buildSanction());
    fixture.detectChanges();
    expect(fixture.componentInstance.sending()).toBe(true);
    pending.complete();
    expect(fixture.componentInstance.sending()).toBe(false);
    expect(fixture.componentInstance.appealError()).toBeNull();
    expect(toasts).toEqual([]);
    expect(emit).not.toHaveBeenCalled();
    expect(changes).toEqual([1]);
    subscription.unsubscribe();
  });

  it('una actualización de la misma sanción conserva el borrador y la petición en curso', () => {
    pending = new Subject();
    const component = setup();
    component.appealBox.set('Solicito una revisión de mi sanción.');
    component.fileAppeal();
    fixture.componentRef.setInput('sanction', buildSanction({ reason: 'Motivo actualizado' }));
    fixture.detectChanges();
    expect(component.appealBox()).toBe('Solicito una revisión de mi sanción.');
    expect(component.sending()).toBe(true);
    expect(component.changedDecision()).toBe(false);
    pending.next({ id: 9 });
    expect(toasts).toHaveLength(1);
  });

  it('la puerta nunca imprime el nombre de quien sancionó ni de quien revisa la apelación (S-91)', () => {
    setup(buildSanction({
      issuedByUsername: 'Eva',
      appeal: {
        id: 7, message: 'Creo que fue un error.', status: 'PENDING', assignedToUsername: 'Eva',
        resolutionNote: null, createdAt: '2026-09-11T08:00:00Z', resolvedAt: null,
      },
    }));
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('El equipo de moderación');
    expect(text).toContain('El equipo la tiene en su cola');
    expect(text).not.toContain('Eva');
  });

  it('mapea el estado de la apelación a lenguaje de persona', () => {
    const component = setup();
    expect(component.appealLabel('PENDING')).toBe('en revisión');
    expect(component.appealLabel('ACCEPTED')).toBe('aceptada');
    expect(component.appealLabel('REJECTED')).toBe('rechazada');
  });

  it('en inglés la puerta explica la sanción y el estado de la apelación traducidos (B-44)', async () => {
    const component = setup();
    const i18n = TestBed.inject(I18nService);
    await i18n.set('en');
    try {
      fixture.detectChanges();
      expect(component.appealLabel('PENDING')).toBe('under review');
      expect(component.appealLabel('REJECTED')).toBe('rejected');
      expect(fixture.nativeElement.textContent).toContain('Account suspended');
      expect(fixture.nativeElement.textContent).not.toContain('Cuenta suspendida');
    } finally {
      i18n.set('es');
    }
  });

  it('la caja de apelación llena la señal sin FormsModule y el formulario envía sin recargar', () => {
    const component = setup();
    fixture.detectChanges();
    const box = fixture.nativeElement.querySelector('#appeal-box') as HTMLTextAreaElement | null;
    expect(box).not.toBeNull();
    box!.value = 'Pido revisión porque el mensaje estaba marcado.';
    box!.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.appealBox()).toBe('Pido revisión porque el mensaje estaba marcado.');
    expect(fixture.nativeElement.textContent).toContain('47/1000');

    const form = fixture.nativeElement.querySelector('form.appeal-form') as HTMLFormElement;
    const submit = new Event('submit', { cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(createCalls).toHaveLength(1);
  });

  it('la apelación exige diez caracteres y no se envía dos veces mientras está en curso', () => {
    pending = new Subject();
    const component = setup();
    component.appealBox.set('corta');
    component.fileAppeal();
    expect(createCalls).toEqual([]);

    component.appealBox.set('Pido revisión porque el mensaje estaba marcado.');
    const emit = jest.spyOn(component.appealed, 'emit');
    component.fileAppeal();
    expect(component.sending()).toBe(true);
    component.fileAppeal();
    expect(createCalls).toEqual(['Pido revisión porque el mensaje estaba marcado.']);
    expect(banIds).toEqual([23]);
    pending.next({ id: 9 });
    expect(toasts).toEqual([{ kind: 'info', message: 'Apelación enviada. El equipo que te sancionó la revisará.' }]);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(component.sending()).toBe(false);
  });

  it('la sanción temporal ofrece el porcentaje cumplido y la fecha exacta de fin', () => {
    const component = setup(buildSanction({
      createdAt: '2026-09-15T06:00:00Z',
      expiresAt: '2026-09-15T18:00:00Z',
      remainingSeconds: 21_600,
    }));
    expect(component.elapsedPercent()).toBe(50);
    expect(component.expiryLabel()).toContain('septiembre de 2026');
    expect(component.isPermanent()).toBe(false);
    expect(component.issuedLabel()).toContain('septiembre de 2026');
  });

  it('la permanente no informa de porcentaje y marca el tipo', () => {
    const component = setup();
    expect(component.isPermanent()).toBe(true);
    expect(component.elapsedPercent()).toBe(0);
  });

  it('cerrar sesión limpia la sesión y avisa', () => {
    const component = setup();
    component.logout();
    expect(logouts).toBe(1);
    expect(toasts).toEqual([{ kind: 'info', message: 'Sesión cerrada.' }]);
  });

  it('un rechazo del backend desbloquea y muestra su mensaje', () => {
    createFails = true;
    const component = setup();
    component.appealBox.set('Pido revisión porque el mensaje estaba marcado.');
    component.fileAppeal();

    expect(createCalls).toHaveLength(1);
    expect(component.sending()).toBe(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent)
      .toContain('Ya tienes una apelación en revisión.');
    expect(toasts).toEqual([]);
  });
});
