import { HttpClient } from '@angular/common/http';
import { effect, Injectable, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AuthStore } from './auth-store';
import { AuthResponse, PasskeyCredentialJson, WebAuthnOptionsJson } from './models/api.models';
import { WebAuthnService } from './webauthn.service';

/** The session that requested a proof and the specific session it renewed. */
export interface StepUpProof {
  fromEpoch: number;
  fromToken: string;
  toEpoch: number;
  toToken: string;
}

interface ProofScope {
  epoch: number;
  token: string;
  userId: number;
}

/**
 * Re-authentication in place (S-56, ADR 0044). Concurrent actions from the
 * same session share one dialog. A cancelled or replaced session can neither
 * adopt a late response nor use it to retry an action under another account.
 */
@Injectable({ providedIn: 'root' })
export class StepUpService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthStore);
  private readonly webauthn = inject(WebAuthnService);

  private readonly pending = signal<((proof: StepUpProof | null) => void) | null>(null);
  private inFlight: Promise<StepUpProof | null> | null = null;
  private scope: ProofScope | null = null;

  readonly open = signal(false);
  readonly busy = signal(false);

  constructor() {
    effect(() => {
      const epoch = this.auth.sessionEpoch();
      const token = this.auth.token();
      const userId = this.auth.user()?.id;
      untracked(() => {
        const scope = this.scope;
        if (scope && (scope.epoch !== epoch || scope.token !== token || scope.userId !== userId)) {
          this.cancel();
        }
      });
    });
  }

  /** Resolves with the original and renewed session, or null on cancellation. */
  prove(): Promise<StepUpProof | null> {
    if (this.inFlight) {
      return this.inFlight;
    }
    const token = this.auth.token();
    const userId = this.auth.user()?.id;
    if (!token || userId === undefined) {
      return Promise.resolve(null);
    }
    const scope: ProofScope = { epoch: this.auth.sessionEpoch(), token, userId };
    this.scope = scope;
    this.inFlight = new Promise<StepUpProof | null>((resolve) => {
      this.pending.set(resolve);
      this.open.set(true);
    }).finally(() => {
      this.inFlight = null;
      this.pending.set(null);
      if (this.scope === scope) { this.scope = null; }
      this.open.set(false);
      this.busy.set(false);
    });
    return this.inFlight;
  }

  /** The person gave up: pending actions fail with their original error. */
  cancel(): void {
    this.scope = null;
    this.open.set(false);
    this.busy.set(false);
    this.pending()?.(null);
  }

  /** Password path; throws the HTTP error so the dialog can show it. */
  async withPassword(password: string): Promise<void> {
    const scope = this.requireScope();
    this.busy.set(true);
    try {
      const response = await firstValueFrom(this.http.post<AuthResponse>('/api/auth/reauth', { password }));
      this.adopt(scope, response);
    } finally {
      if (this.scope === scope) { this.busy.set(false); }
    }
  }

  /** Passkey path; throws `WebAuthnError` or the HTTP error. */
  async withPasskey(): Promise<void> {
    const scope = this.requireScope();
    this.busy.set(true);
    try {
      const options = await firstValueFrom(
        this.http.post<WebAuthnOptionsJson>('/api/auth/reauth/passkey/options', {}));
      this.assertCurrent(scope);
      const credential: PasskeyCredentialJson = await this.webauthn.get(options);
      this.assertCurrent(scope);
      const response = await firstValueFrom(
        this.http.post<AuthResponse>('/api/auth/reauth/passkey', { credential }));
      this.adopt(scope, response);
    } finally {
      if (this.scope === scope) { this.busy.set(false); }
    }
  }

  passkeyAvailable(): boolean {
    return (this.auth.user()?.passkeyCount ?? 0) > 0 && this.webauthn.supported();
  }

  private requireScope(): ProofScope {
    const scope = this.scope;
    if (!scope || this.busy()) { throw new Error('No active re-authentication.'); }
    this.assertCurrent(scope);
    return scope;
  }

  private assertCurrent(scope: ProofScope): void {
    if (this.scope === scope && this.auth.sessionEpoch() === scope.epoch
      && this.auth.token() === scope.token && this.auth.user()?.id === scope.userId) {
      return;
    }
    if (this.scope === scope) { this.cancel(); }
    throw new Error('The re-authentication session has changed.');
  }

  private adopt(scope: ProofScope, response: AuthResponse): void {
    this.assertCurrent(scope);
    if (!response.token || response.user?.id !== scope.userId) {
      this.cancel();
      throw new Error('The re-authentication response does not match the session.');
    }
    // The token epoch advances, but a verified renewal is still the same session.
    this.scope = null;
    try {
      if (!this.auth.renewStepUp(response, scope)) {
        throw new Error('The re-authentication session has changed.');
      }
    } catch (error) {
      this.cancel();
      throw error;
    }
    const proof: StepUpProof = {
      fromEpoch: scope.epoch,
      fromToken: scope.token,
      toEpoch: this.auth.sessionEpoch(),
      toToken: response.token,
    };
    this.open.set(false);
    this.pending()?.(proof);
  }
}
