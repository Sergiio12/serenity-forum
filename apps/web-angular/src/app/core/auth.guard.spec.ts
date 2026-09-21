import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { Component } from '@angular/core';

import { adminGuard, authGuard, staffGuard } from './auth.guard';
import { AuthStore } from './auth-store';

@Component({ standalone: true, template: '' })
class DummyComponent {}

/**
 * The three guards are the only seatbelt of the client against route-level
 * access: anonymous visitors go to login, non-staff go home.
 */

describe('Guardias de acceso', () => {
  let authenticated: boolean;
  let staff: boolean;
  let admin: boolean;
  let router: Router;

  const run = <T>(fn: (...args: unknown[]) => T): T => TestBed.runInInjectionContext(() => fn());

  beforeEach(() => {
    authenticated = false;
    staff = false;
    admin = false;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'login', component: DummyComponent },
          { path: '', component: DummyComponent },
        ]),
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: () => authenticated,
            isStaff: () => staff,
            isAdmin: () => admin,
          },
        },
      ],
    });
    router = TestBed.inject(Router);
  });

  const urlOf = (result: unknown): string => (result as UrlTree).toString();

  it('authGuard deja pasar con sesión y redirige al login sin ella', () => {
    authenticated = true;
    expect(run(() => authGuard({} as never, {} as never))).toBe(true);

    authenticated = false;
    const redirect = run(() => authGuard({} as never, {} as never));
    expect(urlOf(redirect)).toBe('/login');
  });

  it('authGuard recuerda a dónde iba el visitante para volver tras entrar', () => {
    authenticated = false;
    const redirect = run(() => authGuard({} as never, { url: '/vigilados?page=2' } as never));
    expect(urlOf(redirect)).toBe('/login?returnUrl=%2Fvigilados%3Fpage%3D2');
  });

  it('staffGuard solo abre la puerta al equipo: STAFF o ADMIN', () => {
    staff = true;
    expect(run(() => staffGuard({} as never, {} as never))).toBe(true);

    staff = false;
    const redirect = run(() => staffGuard({} as never, {} as never));
    expect(urlOf(redirect)).toBe('/');
    // Un miembro con sesión pero sin rango de equipo tampoco pasa.
    authenticated = true;
    expect(urlOf(run(() => staffGuard({} as never, {} as never)))).toBe('/');
  });

  it('adminGuard solo deja entrar a ADMIN; el equipo de apoyo se queda fuera', () => {
    admin = true;
    expect(run(() => adminGuard({} as never, {} as never))).toBe(true);

    // STAFF que no es ADMIN: fuera.
    admin = false;
    staff = true;
    expect(urlOf(run(() => adminGuard({} as never, {} as never)))).toBe('/');

    // Visitante: fuera también.
    staff = false;
    expect(urlOf(run(() => adminGuard({} as never, {} as never)))).toBe('/');
  });

  it('el fallback siempre navega por el Router (UrlTree), no por strings sueltos', async () => {
    authenticated = false;
    const redirect = run(() => authGuard({} as never, {} as never)) as UrlTree;
    expect(await router.navigateByUrl(redirect)).toBe(true); // ruta interpretable
  });
});
