import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { Passkey } from '../../core/models/api.models';
import { WebAuthnError, WebAuthnService } from '../../core/webauthn.service';
import { PasskeysComponent } from './passkeys.component';

const KEY: Passkey = {
  id: 7, label: 'Móvil', createdAt: '2026-10-20T10:00:00Z', lastUsedAt: null, userVerified: true, transports: 'internal',
};

describe('PasskeysComponent — llaves de acceso en ajustes', () => {
  let fixture: ComponentFixture<PasskeysComponent>;
  let keys: Passkey[];
  let supported: boolean;
  let ceremony: () => Promise<{ id: string; response: Record<string, unknown> }>;
  let registered: Array<{ label: string; credential: unknown }>;
  let removed: Array<{ id: number; password: string }>;
  let removeFails: boolean;
  let successes: string[];
  let refreshes: number;
  let totpEnabled: boolean;

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const click = (selector: string) => {
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(selector)!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    keys = [KEY];
    supported = true;
    registered = [];
    removed = [];
    removeFails = false;
    successes = [];
    refreshes = 0;
    totpEnabled = false;
    ceremony = async () => ({ id: 'cred', response: { clientDataJSON: 'x', attestationObject: 'y' } });

    TestBed.configureTestingModule({
      imports: [PasskeysComponent],
      providers: [
        {
          provide: ForumApi,
          useValue: {
            listPasskeys: () => of(keys),
            passkeyCreationOptions: () => of({ challenge: 'AQID' }),
            registerPasskey: (label: string, credential: unknown) => {
              registered.push({ label, credential });
              return of({ ...KEY, id: 8, label });
            },
            removePasskey: (id: number, password: string) => {
              removed.push({ id, password });
              return removeFails ? throwError(() => ({ error: { detail: 'La contraseña no es correcta.' } })) : of(void 0);
            },
          },
        },
        { provide: WebAuthnService, useValue: { supported: () => supported, create: () => ceremony() } },
        { provide: FeedbackService, useValue: { success: (m: string) => successes.push(m), error: () => undefined } },
        { provide: AuthStore, useValue: { verifySession: () => { refreshes++; }, user: () => ({ totpEnabled }) } },
      ],
    }).compileComponents();
  });

  const boot = () => {
    fixture = TestBed.createComponent(PasskeysComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('lista las llaves con su fecha y ofrece añadir otra', () => {
    boot();
    expect(text()).toContain('Móvil');
    expect(text()).toContain('sin usar todavía');
    expect((fixture.nativeElement as HTMLElement).querySelector('#passkey-add')?.textContent).toContain('Añadir otra llave');
  });

  it('en un navegador sin WebAuthn no ofrece el alta y lo explica', () => {
    supported = false;
    boot();
    expect((fixture.nativeElement as HTMLElement).querySelector('#passkey-add')).toBeNull();
    expect(text()).toContain('Este navegador no admite llaves de acceso');
  });

  it('con cinco llaves el alta se cierra', () => {
    keys = [1, 2, 3, 4, 5].map((id) => ({ ...KEY, id }));
    boot();
    expect((fixture.nativeElement as HTMLElement).querySelector('#passkey-add')).toBeNull();
    expect(text()).toContain('máximo de cinco llaves');
  });

  it('añadir: opciones de la API → autenticador → registro con la etiqueta escrita', async () => {
    const component = boot();
    click('#passkey-add');
    component.label.set('  Portátil ');
    component.add();
    await settle();

    expect(registered).toEqual([{ label: 'Portátil', credential: { id: 'cred', response: { clientDataJSON: 'x', attestationObject: 'y' } } }]);
    expect(component.keys()!.map((key) => key.label)).toEqual(['Móvil', 'Portátil']);
    expect(component.adding()).toBe(false);
    expect(successes).toHaveLength(1);
    expect(refreshes).toBe(1); // the cached user learns about the new key (staff-bar nudge)
  });

  it('con el código TOTP aún activo recuerda que la llave sola es la opción resistente al phishing', () => {
    totpEnabled = true;
    boot();
    expect(text()).toContain('Mientras el código de la app siga activo');
    totpEnabled = false;
    boot();
    expect(text()).not.toContain('Mientras el código de la app siga activo');
  });

  it('cancelar el aviso del navegador no es un error; un duplicado sí se explica', async () => {
    const component = boot();
    component.label.set('Otra');
    ceremony = () => Promise.reject(new WebAuthnError('cancelled'));
    component.add();
    await settle();
    expect(component.error()).toBeNull();
    expect(component.busy()).toBe(false);

    ceremony = () => Promise.reject(new WebAuthnError('duplicate'));
    component.add();
    await settle();
    expect(component.error()).toBe('Este dispositivo ya tiene una llave para tu cuenta.');
    expect(registered).toEqual([]);
  });

  it('retirar pide la contraseña y la envía con la petición; una contraseña mala deja la llave', () => {
    const component = boot();
    click('.passkey-row .btn-ghost');
    expect(component.removing()).toBe(7);
    component.confirmRemove(KEY);
    expect(removed).toEqual([]); // sin contraseña no sale nada

    component.password.set('Serenidad2026');
    component.confirmRemove(KEY);
    expect(removed).toEqual([{ id: 7, password: 'Serenidad2026' }]);
    expect(component.keys()).toEqual([]);
    expect(component.removing()).toBeNull();
    expect(refreshes).toBe(1);

    keys = [KEY];
    removeFails = true;
    const again = boot();
    again.startRemove(KEY);
    again.password.set('mala');
    again.confirmRemove(KEY);
    expect(again.error()).toBe('La contraseña no es correcta.');
    expect(again.keys()).toEqual([KEY]);
  });
});
