import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { SanctionGateComponent } from './sanction-gate.component';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { AuthStore } from '../../core/auth-store';
import { SanctionView } from '../../core/models/api.models';
import { I18nService } from '../../core/i18n/i18n.service';

const FIXED_NOW = new Date('2026-09-15T12:00:00Z');

const buildSanction = (over: Partial<SanctionView> = {}): SanctionView => ({
  banned: true,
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
  let logouts: number;
  let createFails: boolean;
  let toasts: Array<{ kind: string; message: string }>;

  const setup = (sanction = buildSanction()) => {
    TestBed.configureTestingModule({
      imports: [SanctionGateComponent],
      providers: [
        {
          provide: ForumApi,
          useValue: {
            createAppeal: (message: string) => {
              createCalls.push(message);
              return createFails
                ? throwError(() => ({ error: { message: 'Ya tienes una apelación en revisión.' } }))
                : of({ id: 9 });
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
        { provide: AuthStore, useValue: { logout: () => logouts++ } },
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
    createFails = false;
    logouts = 0;
    toasts = [];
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

  it('la apelación exige al menos diez caracteres y respeta el envío en curso', () => {
    const component = setup();
    component.appealBox.set('corta');
    component.fileAppeal();
    expect(createCalls).toEqual([]);

    component.sending.set(true);
    component.appealBox.set('Pido revisión porque el mensaje estaba marcado.');
    component.fileAppeal();
    expect(createCalls).toEqual([]);

    component.sending.set(false);
    const emit = jest.spyOn(component.appealed, 'emit');
    component.fileAppeal();
    expect(createCalls).toEqual(['Pido revisión porque el mensaje estaba marcado.']);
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
    expect(toasts).toEqual([{ kind: 'error', message: 'Ya tienes una apelación en revisión.' }]);
  });
});
