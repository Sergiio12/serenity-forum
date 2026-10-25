import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { StepUpService } from '../../core/step-up.service';
import { WebAuthnError } from '../../core/webauthn.service';
import { StepUpOutletComponent } from './step-up-outlet.component';

describe('StepUpOutletComponent — el diálogo de confirmar la identidad', () => {
  let fixture: ComponentFixture<StepUpOutletComponent>;
  let passwords: string[];
  let cancels: number;
  let passkeyUses: number;
  let passwordAnswer: () => Promise<void>;
  let passkeyAnswer: () => Promise<void>;
  const open = signal(false);
  const busy = signal(false);
  let passkey = false;

  const el = <T extends Element>(selector: string): T | null => fixture.nativeElement.querySelector(selector);

  beforeEach(() => {
    passwords = [];
    cancels = 0;
    passkeyUses = 0;
    passkey = false;
    open.set(true);
    busy.set(false);
    passwordAnswer = async () => undefined;
    passkeyAnswer = async () => undefined;
    TestBed.configureTestingModule({
      imports: [StepUpOutletComponent],
      providers: [{
        provide: StepUpService,
        useValue: {
          open, busy,
          cancel: () => { cancels++; open.set(false); },
          withPassword: (p: string) => { passwords.push(p); return passwordAnswer(); },
          withPasskey: () => { passkeyUses++; return passkeyAnswer(); },
          passkeyAvailable: () => passkey,
        },
      }],
    });
    fixture = TestBed.createComponent(StepUpOutletComponent);
    fixture.detectChanges();
  });

  const type = (value: string) => {
    const input = el<HTMLInputElement>('#step-up-password')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  it('envía la contraseña con el formulario y, si falla, la vacía y lo dice', async () => {
    expect(el('[role="dialog"]')).not.toBeNull();
    expect(el<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    type('Serenidad2026');
    expect(el<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);

    passwordAnswer = async () => { throw { status: 401, error: { detail: 'Contraseña incorrecta.' } }; };
    el<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(passwords).toEqual(['Serenidad2026']);
    expect(el('[role="alert"]')?.textContent).toContain('Contraseña incorrecta.');
    expect(el<HTMLInputElement>('#step-up-password')!.value).toBe('');

    type('Serenidad2026');
    passwordAnswer = async () => undefined;
    el<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el('[role="alert"]')).toBeNull();
    expect(fixture.componentInstance.password()).toBe('');
  });

  it('ofrece la llave solo cuando la cuenta la tiene, y una cancelación del navegador no es un error', async () => {
    expect(fixture.nativeElement.textContent).not.toContain('Usar llave de acceso');
    passkey = true;
    open.set(false);
    fixture.detectChanges();
    open.set(true);
    fixture.detectChanges();
    const button = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Usar llave de acceso'))!;
    expect(button).toBeDefined();
    passkeyAnswer = async () => { throw new WebAuthnError('cancelled'); };
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(passkeyUses).toBe(1);
    expect(el('[role="alert"]')).toBeNull();
  });

  it('Escape y el fondo cancelan', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(cancels).toBe(1);
    open.set(true);
    fixture.detectChanges();
    el<HTMLElement>('.modal-backdrop')!.click();
    expect(cancels).toBe(2);
  });
});
