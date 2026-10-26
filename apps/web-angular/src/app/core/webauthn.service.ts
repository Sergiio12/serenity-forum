import { Injectable } from '@angular/core';

import { PasskeyCredentialJson, WebAuthnOptionsJson } from './models/api.models';

/** Why a ceremony did not end with a credential; the UI picks the wording. */
export type WebAuthnFailure = 'unsupported' | 'cancelled' | 'duplicate' | 'failed';

export class WebAuthnError extends Error {
  constructor(readonly kind: WebAuthnFailure, cause?: unknown) {
    super(kind, { cause });
    this.name = 'WebAuthnError';
  }
}

type BufferFields = Record<string, unknown>;

/**
 * The browser half of passkeys (ADR 0043): turns the JSON options the API
 * hands out into the `BufferSource` shapes `navigator.credentials` wants,
 * runs the ceremony and serialises the answer back to JSON. No cryptography
 * lives here —the authenticator signs, the API verifies— and no DOM sink is
 * touched, so the Trusted Types policy (ADR 0041) stays as it is.
 *
 * Uses the standard `parseCreationOptionsFromJSON`/`toJSON` helpers when the
 * browser has them and does the same conversion by hand otherwise.
 */
@Injectable({ providedIn: 'root' })
export class WebAuthnService {
  /** Whether this browser can create and use passkeys at all. */
  supported(): boolean {
    return typeof window !== 'undefined' && 'PublicKeyCredential' in window
      && typeof navigator !== 'undefined' && !!navigator.credentials?.create;
  }

  /** `navigator.credentials.create()` for the registration options of the API. */
  async create(options: WebAuthnOptionsJson): Promise<PasskeyCredentialJson> {
    if (!this.supported()) {
      throw new WebAuthnError('unsupported');
    }
    const publicKey = this.creationOptions(options);
    const credential = await this.run(() => navigator.credentials.create({ publicKey }));
    return this.serialise(credential, ['clientDataJSON', 'attestationObject']);
  }

  /** `navigator.credentials.get()` for the sign-in options of the API. */
  async get(options: WebAuthnOptionsJson): Promise<PasskeyCredentialJson> {
    if (!this.supported()) {
      throw new WebAuthnError('unsupported');
    }
    const publicKey = this.requestOptions(options);
    const credential = await this.run(() => navigator.credentials.get({ publicKey }));
    return this.serialise(credential, ['clientDataJSON', 'authenticatorData', 'signature', 'userHandle']);
  }

  private async run(ceremony: () => Promise<Credential | null>): Promise<PublicKeyCredential> {
    let credential: Credential | null;
    try {
      credential = await ceremony();
    } catch (error) {
      const name = (error as { name?: string } | null)?.name;
      if (name === 'NotAllowedError' || name === 'AbortError') {
        throw new WebAuthnError('cancelled', error);
      }
      if (name === 'InvalidStateError') {
        throw new WebAuthnError('duplicate', error);
      }
      throw new WebAuthnError('failed', error);
    }
    if (!credential || !('rawId' in credential)) {
      throw new WebAuthnError('failed');
    }
    return credential as PublicKeyCredential;
  }

  private creationOptions(json: WebAuthnOptionsJson): PublicKeyCredentialCreationOptions {
    const parse = (PublicKeyCredential as unknown as {
      parseCreationOptionsFromJSON?: (o: unknown) => PublicKeyCredentialCreationOptions;
    }).parseCreationOptionsFromJSON;
    if (typeof parse === 'function') {
      return parse.call(PublicKeyCredential, json);
    }
    const user = json['user'] as BufferFields;
    return {
      ...(json as object),
      challenge: fromBase64Url(json['challenge'] as string),
      user: { ...user, id: fromBase64Url(user['id'] as string) } as PublicKeyCredentialUserEntity,
      excludeCredentials: descriptors(json['excludeCredentials']),
    } as PublicKeyCredentialCreationOptions;
  }

  private requestOptions(json: WebAuthnOptionsJson): PublicKeyCredentialRequestOptions {
    const parse = (PublicKeyCredential as unknown as {
      parseRequestOptionsFromJSON?: (o: unknown) => PublicKeyCredentialRequestOptions;
    }).parseRequestOptionsFromJSON;
    if (typeof parse === 'function') {
      return parse.call(PublicKeyCredential, json);
    }
    return {
      ...(json as object),
      challenge: fromBase64Url(json['challenge'] as string),
      allowCredentials: descriptors(json['allowCredentials']),
    } as PublicKeyCredentialRequestOptions;
  }

  private serialise(credential: PublicKeyCredential, fields: string[]): PasskeyCredentialJson {
    const toJson = (credential as unknown as { toJSON?: () => PasskeyCredentialJson }).toJSON;
    if (typeof toJson === 'function') {
      const json = toJson.call(credential);
      return { id: json.id, type: json.type, response: json.response };
    }
    const raw = credential.response as unknown as Record<string, ArrayBuffer | null | undefined>;
    const response: Record<string, unknown> = {};
    for (const field of fields) {
      const value = raw[field];
      if (value) {
        response[field] = toBase64Url(value);
      }
    }
    const transports = (credential.response as { getTransports?: () => string[] }).getTransports?.();
    if (transports) {
      response['transports'] = transports;
    }
    return { id: credential.id, type: credential.type, response };
  }
}

function descriptors(list: unknown): PublicKeyCredentialDescriptor[] {
  if (!Array.isArray(list)) {
    return [];
  }
  return list.map((item: BufferFields) => ({
    ...item,
    id: fromBase64Url(item['id'] as string),
  }) as PublicKeyCredentialDescriptor);
}

export function fromBase64Url(text: string): ArrayBuffer {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
