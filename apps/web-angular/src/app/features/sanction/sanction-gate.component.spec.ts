import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { SanctionGateComponent } from './sanction-gate.component';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { SanctionView } from '../../core/models/api.models';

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

  it('mapea el estado de la apelación a lenguaje de persona', () => {
    const component = setup();
    expect(component.appealLabel('PENDING')).toBe('en revisión');
    expect(component.appealLabel('ACCEPTED')).toBe('aceptada');
    expect(component.appealLabel('REJECTED')).toBe('rechazada');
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
