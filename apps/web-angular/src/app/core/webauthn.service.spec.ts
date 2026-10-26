import { TestBed } from '@angular/core/testing';

import { WebAuthnError, WebAuthnService, fromBase64Url, toBase64Url } from './webauthn.service';

/**
 * jsdom has neither `PublicKeyCredential` nor `navigator.credentials`; the
 * specs install a stub authenticator and check that the service speaks the
 * JSON dialect the API expects on both sides of the ceremony.
 */
describe('WebAuthnService — puente con el autenticador', () => {
  let service: WebAuthnService;
  let created: Array<{ publicKey: PublicKeyCredentialCreationOptions }>;
  let requested: Array<{ publicKey: PublicKeyCredentialRequestOptions }>;
  let answer: () => Promise<unknown>;
  const bytes = (...values: number[]) => new Uint8Array(values).buffer;

  const fakeCredential = (response: Record<string, ArrayBuffer | null>) => ({
    id: 'cred-1',
    rawId: bytes(1),
    type: 'public-key',
    response: { ...response, getTransports: () => ['internal'] },
  });

  beforeEach(() => {
    created = [];
    requested = [];
    answer = async () => fakeCredential({ clientDataJSON: bytes(1, 2), attestationObject: bytes(3) });
    Object.defineProperty(window, 'PublicKeyCredential', { configurable: true, value: function PublicKeyCredential() {} });
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: (options: { publicKey: PublicKeyCredentialCreationOptions }) => { created.push(options); return answer(); },
        get: (options: { publicKey: PublicKeyCredentialRequestOptions }) => { requested.push(options); return answer(); },
      },
    });
    TestBed.configureTestingModule({});
    service = TestBed.inject(WebAuthnService);
  });

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>)['PublicKeyCredential'];
    delete (navigator as unknown as Record<string, unknown>)['credentials'];
  });

  it('base64url va y vuelve sin relleno ni caracteres reservados', () => {
    const buffer = bytes(251, 255, 191, 0, 62, 63);
    const text = toBase64Url(buffer);
    expect(text).not.toMatch(/[+/=]/);
    expect(Array.from(new Uint8Array(fromBase64Url(text)))).toEqual([251, 255, 191, 0, 62, 63]);
    expect(Array.from(new Uint8Array(fromBase64Url('AQID')))).toEqual([1, 2, 3]);
  });

  it('sin PublicKeyCredential el navegador no está soportado y la ceremonia lo dice', async () => {
    delete (window as unknown as Record<string, unknown>)['PublicKeyCredential'];
    expect(service.supported()).toBe(false);
    await expect(service.create({ challenge: 'AQID' })).rejects.toMatchObject({ kind: 'unsupported' });
  });

  it('el registro convierte challenge, user.id y excludeCredentials a bytes y serializa la respuesta', async () => {
    const result = await service.create({
      challenge: 'AQID',
      rp: { id: 'localhost', name: 'Serenity' },
      user: { id: 'BAU', name: 'nube', displayName: 'nube' },
      excludeCredentials: [{ type: 'public-key', id: 'Bgc' }],
    });

    expect(created).toHaveLength(1);
    const options = created[0].publicKey;
    expect(Array.from(new Uint8Array(options.challenge as ArrayBuffer))).toEqual([1, 2, 3]);
    expect(Array.from(new Uint8Array(options.user.id as ArrayBuffer))).toEqual([4, 5]);
    expect(Array.from(new Uint8Array(options.excludeCredentials![0].id as ArrayBuffer))).toEqual([6, 7]);
    expect(result).toEqual({
      id: 'cred-1',
      type: 'public-key',
      response: { clientDataJSON: 'AQI', attestationObject: 'Aw', transports: ['internal'] },
    });
  });

  it('la firma de entrada convierte allowCredentials y omite userHandle cuando es null', async () => {
    answer = async () => fakeCredential({
      clientDataJSON: bytes(1), authenticatorData: bytes(2), signature: bytes(3), userHandle: null,
    });

    const result = await service.get({ challenge: 'AQID', allowCredentials: [{ type: 'public-key', id: 'Bgc' }] });

    expect(Array.from(new Uint8Array(requested[0].publicKey.allowCredentials![0].id as ArrayBuffer))).toEqual([6, 7]);
    expect(result.response).toEqual({
      clientDataJSON: 'AQ', authenticatorData: 'Ag', signature: 'Aw', transports: ['internal'],
    });
  });

  it('prefiere toJSON() del navegador cuando existe', async () => {
    answer = async () => ({
      ...fakeCredential({ clientDataJSON: bytes(1) }),
      toJSON: () => ({ id: 'cred-1', type: 'public-key', response: { clientDataJSON: 'ya-serializado' }, extra: 1 }),
    });

    const result = await service.create({ challenge: 'AQID', user: { id: 'BAU' } });

    expect(result).toEqual({ id: 'cred-1', type: 'public-key', response: { clientDataJSON: 'ya-serializado' } });
  });

  it('traduce los errores del navegador: cancelado, duplicado y fallo genérico', async () => {
    const domError = (name: string) => Object.assign(new Error(name), { name });
    answer = () => Promise.reject(domError('NotAllowedError'));
    await expect(service.get({ challenge: 'AQID' })).rejects.toMatchObject({ kind: 'cancelled' });
    answer = () => Promise.reject(domError('InvalidStateError'));
    await expect(service.create({ challenge: 'AQID', user: { id: 'BAU' } })).rejects.toMatchObject({ kind: 'duplicate' });
    answer = () => Promise.reject(domError('SecurityError'));
    await expect(service.get({ challenge: 'AQID' })).rejects.toBeInstanceOf(WebAuthnError);
    answer = async () => null;
    await expect(service.get({ challenge: 'AQID' })).rejects.toMatchObject({ kind: 'failed' });
  });
});
