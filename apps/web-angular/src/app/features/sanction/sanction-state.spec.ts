import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY, Subject, of } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { SanctionView } from '../../core/models/api.models';
import { SanctionState } from './sanction-state';
import { SanctionAppealOperations } from './sanction-appeal-operations';

const view = (reason: string): SanctionView => ({
  banned: true, reason, issuedByUsername: null, createdAt: '2026-09-01T12:00:00Z',
  expiresAt: null, remainingSeconds: -1, appeal: null, isolatedFrom: [],
});

describe('SanctionState — la puerta pertenece a la sesión', () => {
  const authenticated = signal(true);
  const boundary = signal(0);
  const user = signal<{ id: number; username: string } | null>({ id: 1, username: 'primera' });
  let calls: Subject<SanctionView>[];
  let state: SanctionState;

  beforeEach(() => {
    authenticated.set(true);
    boundary.set(0);
    user.set({ id: 1, username: 'primera' });
    calls = [];
    TestBed.configureTestingModule({ providers: [
      SanctionState,
      { provide: AuthStore, useValue: { isAuthenticated: authenticated, sessionBoundary: boundary, user } },
      { provide: ForumApi, useValue: { mySanction: () => {
        const result = new Subject<SanctionView>();
        calls.push(result);
        return result;
      } } },
    ] });
    state = TestBed.inject(SanctionState);
    TestBed.tick();
  });

  it('oculta la cuenta anterior inmediatamente y rechaza su respuesta tardía al cambiar de sesión', () => {
    state.refresh();
    calls[0].next(view('Motivo privado de la primera'));
    expect(state.value()?.reason).toBe('Motivo privado de la primera');
    state.refresh();
    const previous = calls[1];

    user.set({ id: 2, username: 'segunda' });
    boundary.update((value) => value + 1);
    // Before effects or a route change, the old private gate must already be hidden.
    expect(state.value()).toBeNull();
    previous.next(view('Respuesta tardía'));
    expect(state.value()).toBeNull();

    TestBed.tick();
    expect(previous.observed).toBe(false);
    expect(calls).toHaveLength(3);
    calls[2].next(view('Motivo privado de la segunda'));
    expect(state.value()?.reason).toBe('Motivo privado de la segunda');
  });

  it('una lectura más reciente gana y un fallo transitorio no borra una sanción conocida', () => {
    state.refresh();
    const older = calls[0];
    state.refresh();
    const newer = calls[1];
    expect(older.observed).toBe(false);
    newer.next(view('Estado más reciente'));
    older.next(view('Estado obsoleto'));
    expect(state.value()?.reason).toBe('Estado más reciente');

    state.refresh();
    calls[2].error(new Error('sin conexión'));
    expect(state.value()?.reason).toBe('Estado más reciente');
  });

  it('anuncia la comprobación y su fallo solo en la sesión que pidió la lectura', () => {
    state.refresh();
    expect(state.checking()).toBe(true);
    expect(state.failed()).toBe(false);
    calls[0].next(view('Sanción temporal'));
    expect(state.checking()).toBe(false);
    state.refresh();
    calls[1].error(new Error('sin conexión'));
    expect(state.value()?.reason).toBe('Sanción temporal');
    expect(state.checking()).toBe(false);
    expect(state.failed()).toBe(true);

    state.refresh();
    expect(state.checking()).toBe(true);
    expect(state.failed()).toBe(false);
    boundary.update((value) => value + 1);
    expect(state.checking()).toBe(false);
    expect(state.failed()).toBe(false);
    TestBed.tick();
    expect(state.checking()).toBe(true);
    calls[3].next({ ...view(''), banned: false });
    expect(state.checking()).toBe(false);
    expect(state.value()).toBeNull();
  });

  it('una lectura vacía conserva la sanción y ofrece reintento, pero completar tras un dato no es un fallo', () => {
    state.refresh();
    calls[0].next(view('Último estado confirmado'));
    calls[0].complete();
    expect(state.checking()).toBe(false);
    expect(state.failed()).toBe(false);

    jest.spyOn(TestBed.inject(ForumApi), 'mySanction').mockReturnValueOnce(EMPTY);
    state.refresh();
    expect(state.value()?.reason).toBe('Último estado confirmado');
    expect(state.checking()).toBe(false);
    expect(state.failed()).toBe(true);

    state.refresh();
    expect(state.checking()).toBe(true);
    calls[1].next({ ...view(''), banned: false });
    calls[1].complete();
    expect(state.value()).toBeNull();
    expect(state.checking()).toBe(false);
    expect(state.failed()).toBe(false);
  });

  it.each([null, {}])('una respuesta sin estado válido (%p) no libera una sanción conocida', (response) => {
    state.refresh();
    calls[0].next(view('Última sanción confirmada'));
    jest.spyOn(TestBed.inject(ForumApi), 'mySanction').mockReturnValueOnce(of(response as SanctionView));
    state.refresh();
    expect(state.value()?.reason).toBe('Última sanción confirmada');
    expect(state.checking()).toBe(false);
    expect(state.failed()).toBe(true);
  });

  it('un envío antiguo revalida solo si vuelve a estar abierta la misma cuenta', () => {
    const operations = TestBed.inject(SanctionAppealOperations);
    state.refresh();
    calls[0].next(view('Antes de enviar'));
    operations.invalidate(2);
    expect(calls).toHaveLength(1);
    operations.invalidate(1);
    expect(calls).toHaveLength(2);
    calls[1].next(view('Después del envío'));
    expect(state.value()?.reason).toBe('Después del envío');

    user.set({ id: 2, username: 'segunda' });
    boundary.update((value) => value + 1);
    TestBed.tick();
    expect(calls).toHaveLength(3);
    operations.invalidate(1);
    expect(calls).toHaveLength(3);
    operations.invalidate(2);
    expect(calls).toHaveLength(4);
  });

  it('al cerrar sesión cancela la lectura, borra el dato y no consulta como invitado', () => {
    state.refresh();
    calls[0].next(view('Datos privados'));
    state.refresh();
    const pending = calls[1];
    authenticated.set(false);
    user.set(null);
    boundary.update((value) => value + 1);
    expect(state.value()).toBeNull();
    pending.next(view('Respuesta tras salir'));
    expect(state.value()).toBeNull();
    TestBed.tick();
    expect(pending.observed).toBe(false);
    expect(calls).toHaveLength(2);
  });

  it('una sesión nueva de la misma cuenta no reutiliza datos anteriores', () => {
    state.refresh();
    calls[0].next(view('Estado de la sesión anterior'));
    boundary.update((value) => value + 1);
    expect(state.value()).toBeNull();
    TestBed.tick();
    expect(calls).toHaveLength(2);
    calls[1].next({ ...view(''), banned: false });
    expect(state.value()).toBeNull();
  });
});
