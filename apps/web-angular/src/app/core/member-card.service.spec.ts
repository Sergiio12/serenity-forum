import { WritableSignal, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { of, throwError, Subject } from 'rxjs';

import { AuthStore } from './auth-store';
import { FeedbackService } from './feedback.service';
import { ForumApi } from './forum-api.service';
import { MemberCard, MemberProfile } from './models/api.models';
import { MemberCardService } from './member-card.service';

function card(username: string): MemberCard {
  return {
    username,
    role: 'MEMBER',
    title: 'Voz amable',
    trophyPoints: 12,
    postCount: 34,
    likesReceived: 5,
    staff: false,
    online: false,
    createdAt: '2024-01-01T00:00:00Z',
    banned: false,
  };
}

function profile(username: string, over: Partial<MemberProfile> = {}): MemberProfile {
  return {
    member: card(username),
    bio: null,
    location: null,
    trophies: [],
    recentThreads: [],
    recentPosts: [],
    followersCount: 2,
    followingCount: 1,
    viewerFollows: false,
    viewerIgnores: false,
    birthdayToday: false,
    birthDate: null,
    birthday: null,
    coverStyle: 'AURORA',
    viewerCanIgnore: false,
    viewerCanReport: true,
    ...over,
  } as MemberProfile;
}

/** Anchor fija a 100px from the left, 200 from the top, 40×20 px grande. */
function anchor(rect: Partial<DOMRect> = {}): HTMLElement {
  const el = document.createElement('a');
  el.getBoundingClientRect = () =>
    ({
      left: 100,
      top: 200,
      right: 140,
      bottom: 220,
      width: 40,
      height: 20,
      ...rect,
    }) as DOMRect;
  return el;
}

describe('MemberCardService — tarjeta emergente de miembros', () => {
  let service: MemberCardService;
  let profileCalls: string[];
  let profileFail: boolean;
  let followFail: HttpErrorResponse | null;
  let followCalls: string[];
  let unfollowCalls: string[];
  let sessionEpoch: WritableSignal<number>;

  const bootService = (): void => {
    service = TestBed.inject(MemberCardService);
  };

  beforeEach(() => {
    profileCalls = [];
    profileFail = false;
    followFail = null;
    sessionEpoch = signal(0);
    followCalls = [];
    unfollowCalls = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthStore, useValue: { sessionEpoch } },
        {
          provide: ForumApi,
          useValue: {
            member: (username: string) => {
              profileCalls.push(username);
              return profileFail
                ? throwError(() => new Error('404'))
                : of(profile(username));
            },
            followUser: (username: string) => {
              followCalls.push(username);
              return followFail ? throwError(() => followFail) : of({});
            },
            unfollowUser: (username: string) => {
              unfollowCalls.push(username);
              return of({});
            },
          },
        },
      ],
    });
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 800 });
    bootService();
  });

  afterEach(() => {
    service.hideNow();
    jest.restoreAllMocks();
  });

  it('la tarjeta aparece tras 180 ms y procede al perfil del backend', fakeAsync(() => {
    service.enter(card('nube_tinta'), anchor());

    expect(service.popup()).toBeNull(); // aún no
    tick(180);

    const state = service.popup()!;
    expect(state.username).toBe('nube_tinta');
    expect(state.pinned).toBe(false);
    expect(state.card!.username).toBe('nube_tinta');
    expect(profileCalls).toEqual(['nube_tinta']);
    // observable síncrono: el perfil llega en el mismo ciclo y libera el spinner
    expect(service.popup()!.loading).toBe(false);
    expect(service.popup()!.profile!.followersCount).toBe(2);
  }));

  it('mientras el perfil no responde la tarjeta enseña el estado de carga', fakeAsync(() => {
    TestBed.resetTestingModule();
    const pendiente = new Subject<MemberProfile>();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthStore, useValue: { sessionEpoch } },
        {
          provide: ForumApi,
          useValue: {
            member: (username: string) => {
              profileCalls.push(username);
              return pendiente.asObservable();
            },
          },
        },
      ],
    });
    service = TestBed.inject(MemberCardService);
    service.enter('paciente', anchor());
    tick(180);

    expect(service.popup()!.loading).toBe(true);
    expect(service.popup()!.profile).toBeNull();

    pendiente.next(profile('paciente'));
    expect(service.popup()!.loading).toBe(false);
    expect(service.popup()!.profile!.member.username).toBe('paciente');
  }));

  it('volar al segundo usuario mientras esperaba el primero cancela al primero', fakeAsync(() => {
    service.enter('primero', anchor());
    tick(100);
    service.enter('segundo', anchor());
    tick(180);

    expect(service.popup()!.username).toBe('segundo');
    expect(profileCalls).toEqual(['segundo']); // jamás se cargó "primero"
  }));

  it('se cierra con retardo al salir y NO si el puntero llega a la tarjeta', fakeAsync(() => {
    service.enter('nube_tinta', anchor());
    tick(180);
    expect(service.popup()).not.toBeNull();

    service.leave();
    tick(100);
    service.keep(); // puntero sobre la tarjeta antes del retardo
    tick(220);
    expect(service.popup()).not.toBeNull();

    service.leave();
    tick(220);
    expect(service.popup()).toBeNull();
  }));

  it('usa la caché del perfil en la segunda visita sin rellamar a la API', fakeAsync(() => {
    service.enter('nube_tinta', anchor());
    tick(180);
    tick(0);
    service.hideNow();

    service.enter('nube_tinta', anchor());
    tick(180); // segundo pase
    expect(profileCalls).toEqual(['nube_tinta']); // una sola llamada
    expect(service.popup()!.loading).toBe(false);
    expect(service.popup()!.profile!.followersCount).toBe(2); // directo de caché
  }));

  it('la caché no sobrevive a un cambio de sesión: el perfil es relativo a quien lo mira (S-87)', fakeAsync(() => {
    service.enter('nube_tinta', anchor());
    tick(180);
    tick(0);
    service.hideNow();

    sessionEpoch.set(sessionEpoch() + 1); // login o logout en la misma pestaña
    service.enter('nube_tinta', anchor());
    tick(180);
    tick(0);
    expect(profileCalls).toEqual(['nube_tinta', 'nube_tinta']); // se vuelve a pedir
    expect(service.popup()!.profile!.followersCount).toBe(2);
  }));

  it('un perfil inexistente libera el spinner y muestra la tarjeta mínima', fakeAsync(() => {
    profileFail = true;
    service.enter('fantasma', anchor());
    tick(180);
    tick(0);

    expect(service.popup()!.profile).toBeNull();
    expect(service.popup()!.loading).toBe(false);
  }));

  it('el perfil tardío de otra tarjeta no pisa la tarjeta ya abierta', fakeAsync(() => {
    // Abre y NO cierra: la usuaria va por "antigua" en caché…
    service.enter('antigua', anchor());
    tick(180);
    service.hideNow(); // se cierra el popup pero la petición sigue su camino
    service.enter('reciente', anchor());
    tick(180);
    tick(0); // ambas responden
    expect(service.popup()!.username).toBe('reciente');
    expect(service.popup()!.profile!.member.username).toBe('reciente');
  }));

  it('la colocación cae abajo si hay espacio, arriba si no, y nunca sale de la ventana', fakeAsync(() => {
    service.enter('debajo', anchor({ top: 200, bottom: 220 }));
    tick(180);
    let state = service.popup()!;
    expect(state.placement).toBe('below');
    expect(state.top).toBe(230); // rect.bottom + 10
    // centrado: 100+40/2 - 340/2 = -50 → clamp a 10
    expect(state.left).toBe(10);
    service.hideNow();

    service.enter('arriba', anchor({ top: 760, bottom: 780 }));
    tick(180);
    state = service.popup()!;
    expect(state.placement).toBe('above');
    expect(state.top).toBeNull();
    expect(state.bottom).toBeGreaterThan(0);
  }));

  it('la altura máxima es el hueco real hasta el borde opuesto, para que los botones no queden fuera', fakeAsync(() => {
    // Ventana de 800: ancla a 200–220 → abajo desde 230, caben 800 − 230 − 12 = 558.
    service.enter('debajo', anchor({ top: 200, bottom: 220 }));
    tick(180);
    expect(service.popup()!.maxHeight).toBe(558);
    service.hideNow();

    // Ancla a 760–780 → arriba, borde inferior a 800 − 760 + 10 = 50; caben 800 − 50 − 12 = 738.
    service.enter('arriba', anchor({ top: 760, bottom: 780 }));
    tick(180);
    expect(service.popup()!.bottom).toBe(50);
    expect(service.popup()!.maxHeight).toBe(738);
    service.hideNow();

    // Teléfono bajo: 667 de alto, ancla centrada → abajo desde 353, caben 302 (antes 374 y los
    // botones a 698–728 px, fuera de una ventana de 667).
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 667 });
    service.enter('bajo', anchor({ top: 323, bottom: 343 }));
    tick(180);
    expect(service.popup()!.placement).toBe('below');
    expect(service.popup()!.maxHeight).toBe(302);
    service.hideNow();

    // Con la barra inferior del móvil (58 px) el hueco de abajo cuenta sin ella: ancla a 100–120
    // → abajo desde 130, caben 667 − 130 − 58 − 12 = 467; con el ancla centrada ya hay más sitio
    // arriba (323) que abajo (266) y la tarjeta sube: borde inferior a 354, caben 667 − 354 − 12 = 301.
    const dock = document.createElement('nav');
    dock.className = 'mobile-dock';
    dock.getBoundingClientRect = () => ({ height: 58, width: 390, top: 609, bottom: 667, left: 0, right: 390, x: 0, y: 609, toJSON: () => ({}) }) as DOMRect;
    document.body.appendChild(dock);
    service.enter('con-barra-abajo', anchor({ top: 100, bottom: 120 }));
    tick(180);
    expect(service.popup()!.placement).toBe('below');
    expect(service.popup()!.maxHeight).toBe(467);
    service.hideNow();
    service.enter('con-barra-arriba', anchor({ top: 323, bottom: 343 }));
    tick(180);
    expect(service.popup()!.placement).toBe('above');
    expect(service.popup()!.maxHeight).toBe(301);
    dock.remove();
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 800 });
  }));

  it('Escape en la tarjeta fijada devuelve el foco al enlace que la abrió, o al más cercano al avatar', () => {
    const link = document.createElement('a');
    link.href = '/miembros/nube_tinta';
    document.body.appendChild(link);
    service.openPinned('nube_tinta', link);
    service.closeFromKeyboard();
    expect(service.popup()).toBeNull();
    expect(document.activeElement).toBe(link);

    // Un avatar (no enfocable) dentro de la ficha del autor: va al enlace del nombre, al lado.
    const postbit = document.createElement('div');
    const avatar = document.createElement('span');
    const name = document.createElement('a');
    name.href = '/miembros/nube_tinta';
    postbit.append(avatar, name);
    document.body.appendChild(postbit);
    service.openPinned('nube_tinta', avatar);
    service.closeFromKeyboard();
    expect(document.activeElement).toBe(name);

    // Una tarjeta solo de hover (sin fijar) se cierra sin mover el foco.
    link.focus();
    service.enter('otra', avatar);
    service.closeFromKeyboard();
    expect(document.activeElement).toBe(link);
    link.remove();
    postbit.remove();
  });

  it('el segundo clic en el mismo nombre fijado cierra (alterna)', () => {
    const el = anchor();
    service.togglePinned('nube_tinta', el);
    expect(service.popup()!.pinned).toBe(true);

    service.togglePinned('nube_tinta', el);
    expect(service.popup()).toBeNull();
  });

  it('la tarjeta fijada no se cierra por salir el puntero ni por clic dentro', fakeAsync(() => {
    service.openPinned('nube_tinta', anchor());
    expect(service.popup()!.pinned).toBe(true);

    service.leave();
    tick(500); // fijada: hover-out no manda aun paseando el tiempo
    expect(service.popup()).not.toBeNull();

    // y un clic dentro de la tarjeta tampoco la tumba
    const capa = document.createElement('div');
    capa.className = 'hover-layer';
    const dentro = document.createElement('span');
    capa.appendChild(dentro);
    service.closeIfOutside(dentro);
    expect(service.popup()).not.toBeNull();

    // un clic en otro lugar sí: la tarjeta fijada se va
    service.closeIfOutside(document.createElement('p'));
    expect(service.popup()).toBeNull();
  }));

  it('seguir suma seguidores, actualiza la tarjeta visible y deja la caché lista', () => {
    service.openPinned('nube_tinta', anchor());
    expect(service.popup()!.profile!.followersCount).toBe(2);

    service.toggleFollow();
    expect(followCalls).toEqual(['nube_tinta']);
    expect(service.popup()!.profile!.viewerFollows).toBe(true);
    expect(service.popup()!.profile!.followersCount).toBe(3);

    // y el camino inverso llama a unfollow y resta
    service.toggleFollow();
    expect(unfollowCalls).toEqual(['nube_tinta']);
    expect(service.popup()!.profile!.viewerFollows).toBe(false);
    expect(service.popup()!.profile!.followersCount).toBe(2);
  });

  it('si la API rehúsa el seguimiento, la tarjeta no cambia y el motivo se anuncia (S-88)', () => {
    followFail = new HttpErrorResponse({
      status: 403,
      error: { detail: 'No puedes seguir a este miembro.' },
    });
    const toast = TestBed.inject(FeedbackService);
    const errors: string[] = [];
    jest.spyOn(toast, 'error').mockImplementation((message: string) => { errors.push(message); });
    service.openPinned('nube_tinta', anchor());

    service.toggleFollow();

    expect(followCalls).toEqual(['nube_tinta']);
    expect(service.popup()!.profile!.viewerFollows).toBe(false);
    expect(service.popup()!.profile!.followersCount).toBe(2);
    expect(errors).toEqual(['No puedes seguir a este miembro.']);
  });
});
