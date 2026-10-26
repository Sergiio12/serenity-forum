import { TRUSTED_TYPES_POLICY, resetTrustedTypesForTests, workerScriptUrl } from './trusted-types';

describe('trusted-types (S-50)', () => {
  const scope = globalThis as { trustedTypes?: unknown };

  afterEach(() => {
    delete scope.trustedTypes;
    resetTrustedTypesForTests();
  });

  it('sin soporte del navegador devuelve la ruta tal cual', () => {
    expect(workerScriptUrl('/sw.js')).toBe('/sw.js');
  });

  it('con Trusted Types crea la política «serenity» una sola vez y firma solo el worker propio', () => {
    const created: string[] = [];
    scope.trustedTypes = {
      createPolicy: (name: string, rules: { createScriptURL: (input: string) => string }) => {
        created.push(name);
        return { createScriptURL: (input: string) => ({ signed: rules.createScriptURL(input) }) };
      },
    };
    expect(workerScriptUrl('/sw.js')).toEqual({ signed: '/sw.js' });
    expect(workerScriptUrl('/sw.js')).toEqual({ signed: '/sw.js' });
    expect(created).toEqual([TRUSTED_TYPES_POLICY]);
    // Un XSS que intente registrar otro worker no obtiene una URL firmada.
    expect(() => workerScriptUrl('https://malo.example/w.js')).toThrow(TypeError);
    expect(() => workerScriptUrl('/otro.js')).toThrow(TypeError);
  });

  it('si la política no se puede crear (nombre repetido), no rompe: devuelve la cadena', () => {
    scope.trustedTypes = {
      createPolicy: () => {
        throw new TypeError('Policy "serenity" already exists');
      },
    };
    expect(workerScriptUrl('/sw.js')).toBe('/sw.js');
  });
});
