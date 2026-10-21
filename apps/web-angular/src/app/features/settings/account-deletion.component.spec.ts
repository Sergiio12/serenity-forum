import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { SelfUser } from '../../core/models/api.models';
import { AccountDeletionComponent } from './account-deletion.component';

describe('AccountDeletionComponent', () => {
  let http: HttpTestingController;
  let user: Partial<SelfUser>;
  const updated: unknown[] = [];
  const toasts: string[] = [];

  beforeEach(async () => {
    user = { username: 'indecisa', totpEnabled: false, deletionScheduledFor: null };
    updated.length = 0;
    toasts.length = 0;
    await TestBed.configureTestingModule({
      imports: [AccountDeletionComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { user: () => user, updateUser: (u: unknown) => updated.push(u) } },
        { provide: FeedbackService, useValue: { info: (m: string) => toasts.push(m), error: (m: string) => toasts.push('!' + m) } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const text = (fixture: { nativeElement: HTMLElement }) => fixture.nativeElement.textContent ?? '';

  it('asks for the password, explains what stays and what goes, and sends the request', () => {
    const fixture = TestBed.createComponent(AccountDeletionComponent);
    fixture.detectChanges();
    expect(text(fixture)).toContain('catorce días después de pedirlo');
    expect(fixture.nativeElement.querySelector('input[type="password"]')).toBeNull();

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(text(fixture)).toContain('Permanecen');
    expect(text(fixture)).toContain('descargar tus datos');
    expect(fixture.nativeElement.querySelector('a[href="/ayuda"]')).not.toBeNull();
    // No second-factor field for an account without it.
    expect(fixture.nativeElement.querySelector('input[inputmode="numeric"]')).toBeNull();

    fixture.componentInstance.password.set('Password123');
    fixture.componentInstance.request();
    const call = http.expectOne('/api/members/me/deletion');
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual({ password: 'Password123', totp: null });
    call.flush({ ...user, deletionScheduledFor: '2026-10-23T12:00:00Z' });

    expect(updated).toHaveLength(1);
    expect(toasts[0]).toContain('Baja registrada');
    expect(toasts[0]).toContain('23 de octubre de 2026');
    expect(fixture.componentInstance.password()).toBe('');
  });

  it('shows the second-factor field when the account uses one and sends the code', () => {
    user.totpEnabled = true;
    const fixture = TestBed.createComponent(AccountDeletionComponent);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('input[inputmode="numeric"]')).not.toBeNull();

    fixture.componentInstance.password.set('Password123');
    fixture.componentInstance.totp.set('123456');
    fixture.componentInstance.request();
    expect(http.expectOne('/api/members/me/deletion').request.body).toEqual({ password: 'Password123', totp: '123456' });
  });

  it('shows the date and the way back while a request is pending, and cancels it', () => {
    user.deletionScheduledFor = '2026-10-23T12:00:00Z';
    const fixture = TestBed.createComponent(AccountDeletionComponent);
    fixture.detectChanges();
    expect(text(fixture)).toContain('23 de octubre de 2026');
    expect(text(fixture)).toContain('Cancelar la baja y quedarme');

    fixture.componentInstance.cancel();
    const call = http.expectOne('/api/members/me/deletion');
    expect(call.request.method).toBe('DELETE');
    call.flush({ ...user, deletionScheduledFor: null });
    expect(updated).toHaveLength(1);
    expect(toasts[0]).toContain('Baja cancelada');
  });

  it('reads the API sentence when the password is wrong', () => {
    const fixture = TestBed.createComponent(AccountDeletionComponent);
    fixture.componentInstance.open.set(true);
    fixture.componentInstance.password.set('mal');
    fixture.componentInstance.request();
    http.expectOne('/api/members/me/deletion').flush(
      { status: 400, detail: 'La contraseña no es correcta.' }, { status: 400, statusText: 'Bad Request' });
    expect(toasts[0]).toBe('!La contraseña no es correcta.');
    expect(updated).toHaveLength(0);
    expect(fixture.componentInstance.busy()).toBe(false);
  });
});
