import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AuthStore } from './auth-store';
import { AuthResponse, PasskeyCredentialJson, WebAuthnOptionsJson } from './models/api.models';
import { WebAuthnService } from './webauthn.service';

/**
 * Re-authentication in place (S-56, ADR 0044). When the API answers a
 * sensitive action with `step-up-required`, the interceptor asks this
 * service to {@link prove} the credentials: the shell renders one dialog
 * (`<app-step-up-outlet>`), the person types the password or touches the
 * passkey, the API hands back a token issued now, the store adopts it and the
 * interceptor repeats the original call. Concurrent rejections share one
 * dialog; cancelling rejects every one of them with the original error.
 */
@Injectable({ providedIn: 'root' })
export class StepUpService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthStore);
  private readonly webauthn = inject(WebAuthnService);

  private readonly pending = signal<((proven: boolean) => void) | null>(null);
  private inFlight: Promise<boolean> | null = null;

  /** Whether the dialog is open. */
  readonly open = signal(false);

  /** Whether a proof is being sent right now. */
  readonly busy = signal(false);

  /** Asks the person to re-prove the credentials; resolves true once the token was renewed. */
  prove(): Promise<boolean> {
    if (this.inFlight) {
      return this.inFlight;
    }
    this.inFlight = new Promise<boolean>((resolve) => {
      this.pending.set(resolve);
      this.open.set(true);
    }).finally(() => {
      this.inFlight = null;
      this.pending.set(null);
      this.open.set(false);
      this.busy.set(false);
    });
    return this.inFlight;
  }

  /** The person gave up: the pending actions fail with their original error. */
  cancel(): void {
    this.pending()?.(false);
  }

  /** Password path; throws the HTTP error so the dialog can show it. */
  async withPassword(password: string): Promise<void> {
    this.busy.set(true);
    try {
      const response = await firstValueFrom(this.http.post<AuthResponse>('/api/auth/reauth', { password }));
      this.adopt(response);
    } finally {
      this.busy.set(false);
    }
  }

  /** Passkey path; throws `WebAuthnError` or the HTTP error. */
  async withPasskey(): Promise<void> {
    this.busy.set(true);
    try {
      const options = await firstValueFrom(
        this.http.post<WebAuthnOptionsJson>('/api/auth/reauth/passkey/options', {}));
      const credential: PasskeyCredentialJson = await this.webauthn.get(options);
      const response = await firstValueFrom(
        this.http.post<AuthResponse>('/api/auth/reauth/passkey', { credential }));
      this.adopt(response);
    } finally {
      this.busy.set(false);
    }
  }

  /** Whether the signed-in account can answer with a passkey on this device. */
  passkeyAvailable(): boolean {
    return (this.auth.user()?.passkeyCount ?? 0) > 0 && this.webauthn.supported();
  }

  private adopt(response: AuthResponse): void {
    this.auth.applyResponse(response);
    this.pending()?.(true);
  }
}
