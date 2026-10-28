import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';

import { PollBoxComponent } from './poll-box.component';
import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';
import { Poll } from '../../core/models/api.models';
import { I18nService } from '../../core/i18n/i18n.service';

const buildPoll = (over: Partial<Poll> = {}): Poll => ({
  id: 12,
  question: '¿Qué os ayuda más a dormir?',
  closed: false,
  options: [
    { id: 1, label: 'Rutina previa', votes: 5 },
    { id: 2, label: 'Música suave', votes: 2 },
    { id: 3, label: 'Silencio total', votes: 0 },
  ],
  myVotedOptionId: null,
  totalVotes: 7,
  canVote: true,
  ...over,
});

describe('PollBoxComponent — encuesta del hilo', () => {
  let voteResponse: Poll | { fail: true };
  let pendingVotes: Subject<Poll>[];
  let voteCalls: number[];
  let closeCalls: number[];
  let confirmAnswer: boolean;
  let toasts: string[];
  let component: PollBoxComponent;
  let authenticated: boolean;
  let redirectGuest: jest.Mock;

  const setup = (poll = buildPoll()) => {
    TestBed.configureTestingModule({
      imports: [PollBoxComponent],
      providers: [
        {
          provide: ForumApi,
          useValue: {
            votePoll: (_threadId: number, optionId: number) => {
              voteCalls.push(optionId);
              if ('fail' in voteResponse) {
                return throwError(() => voteResponse.fail);
              }
              // Respuesta diferida: el test decide cuándo confirma el servidor.
              const pending = new Subject<Poll>();
              pendingVotes.push(pending);
              return pending.asObservable();
            },
            closePoll: () => {
              closeCalls.push(9);
              return of(buildPoll({ closed: true, totalVotes: 8 }));
            },
          },
        },
        { provide: AuthStore, useValue: { isAuthenticated: () => authenticated, redirectGuestToLogin: () => redirectGuest() } },
        { provide: FeedbackService, useValue: { error: (message: string) => toasts.push('error: ' + message), success: (message: string) => toasts.push('success: ' + message) } },
        { provide: ConfirmService, useValue: { confirm: async () => confirmAnswer } },
      ],
    });
    const fixture = TestBed.createComponent(PollBoxComponent);
    fixture.componentRef.setInput('poll', poll);
    fixture.componentRef.setInput('threadId', 9);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(() => {
    authenticated = true;
    redirectGuest = jest.fn();
    voteResponse = buildPoll();
    pendingVotes = [];
    voteCalls = [];
    closeCalls = [];
    confirmAnswer = true;
    toasts = [];
  });

  it('en inglés el recuento de votos y la nota de la encuesta cerrada salen traducidos (B-44)', async () => {
    setup(buildPoll({ closed: true, totalVotes: 8 }));
    const i18n = TestBed.inject(I18nService);
    await i18n.set('en');
    try {
      const fixture = TestBed.createComponent(PollBoxComponent);
      fixture.componentRef.setInput('poll', buildPoll({ closed: true, totalVotes: 8 }));
      fixture.componentRef.setInput('threadId', 9);
      fixture.detectChanges();
      const text = (fixture.nativeElement as HTMLElement).textContent!;
      expect(text).toContain('Poll closed');
      expect(text).toContain('8 votes');
      expect(text).not.toContain('voto');
    } finally {
      i18n.set('es');
    }
  });

  it('calcula los porcentajes sobre el total actual, con cero seguro', () => {
    setup();
    expect(component.percent(5)).toBe(71); // 5/7
    expect(component.percent(0)).toBe(0);

    TestBed.resetTestingModule();
    setup(buildPoll({ totalVotes: 0, options: [{ id: 1, label: 'Sí', votes: 0 }] }));
    expect(component.percent(0)).toBe(0);
  });

  it('un invitado va al login antes del voto, sin cambiar la encuesta ni mostrar errores', () => {
    authenticated = false;
    setup();
    component.vote(2);
    expect(redirectGuest).toHaveBeenCalledTimes(1);
    expect(voteCalls).toEqual([]);
    expect(component.current()).toEqual(buildPoll());
    expect(component.busy()).toBe(false);
    expect(toasts).toEqual([]);
  });

  it('primer voto: la barra se mueve al instante y luego manda el servidor', () => {
    setup();
    component.vote(2);

    expect(voteCalls).toEqual([2]);
    // UI optimista: +1 en la opción elegida y +1 al total.
    expect(component.current().options[1].votes).toBe(3);
    expect(component.current().totalVotes).toBe(8);
    expect(component.current().myVotedOptionId).toBe(2);
    expect(component.busy()).toBe(true);

    // La respuesta del servidor sustituye al borrador optimista y libera.
    const authoritative = buildPoll({
      options: [{ id: 1, label: 'Rutina previa', votes: 5 }, { id: 2, label: 'Música suave', votes: 4 }, { id: 3, label: 'Silencio total', votes: 0 }],
      totalVotes: 9,
      myVotedOptionId: 2,
    });
    pendingVotes.at(-1)!.next(authoritative);
    expect(component.current()).toEqual(authoritative);
    expect(component.busy()).toBe(false);
  });

  it('cambiar de voto descuenta la opción anterior sin inflar el total', () => {
    setup(buildPoll({ myVotedOptionId: 1, options: [{ id: 1, label: 'Rutina previa', votes: 5 }, { id: 2, label: 'Música suave', votes: 2 }], totalVotes: 7 }));
    component.vote(2);

    const draft = component.current();
    expect(draft.options[0].votes).toBe(4); // 5 - 1
    expect(draft.options[1].votes).toBe(3); // 2 + 1
    expect(draft.totalVotes).toBe(7); // el total no cambia al mover el voto
    expect(draft.myVotedOptionId).toBe(2);
    pendingVotes.at(-1)!.next(buildPoll({ myVotedOptionId: 2 }));
    expect(component.busy()).toBe(false);
  });

  it('ignora pulsaciones mientras hay un voto en vuelo', () => {
    setup();
    component.busy.set(true);
    component.vote(1);
    expect(voteCalls).toEqual([]);
    expect(component.current()).toEqual(buildPoll());
  });

  it('un rechazo del backend revierte el borrador y muestra su motivo', () => {
    setup();
    voteResponse = { fail: Object.assign(new Error('409'), { error: { detail: 'La encuesta está cerrada.' } }) };
    component.vote(3);

    expect(component.current()).toEqual(buildPoll()); // rollback exacto
    expect(component.busy()).toBe(false);
    expect(toasts).toEqual(['error: La encuesta está cerrada.']);
  });

  it('cerrar pide confirmación y publica el resultado final; cancelar no llama', async () => {
    setup();
    confirmAnswer = false;
    await component.close();
    expect(closeCalls).toEqual([]);

    confirmAnswer = true;
    await component.close();
    expect(closeCalls).toEqual([9]);
    expect(component.current().closed).toBe(true);
    expect(component.current().totalVotes).toBe(8);
    expect(toasts).toEqual(['success: Encuesta cerrada: se muestran los resultados finales.']);
  });
});
