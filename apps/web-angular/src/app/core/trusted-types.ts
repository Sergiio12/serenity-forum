/**
 * Política de Trusted Types propia de la SPA (S-50).
 *
 * La CSP de producción exige `require-trusted-types-for 'script'`: ningún
 * sumidero peligroso del DOM (`innerHTML`, `eval`, la URL de un worker…)
 * acepta ya una cadena suelta, solo valores creados por una política
 * declarada en `trusted-types`. Angular aporta la suya (`angular`) para lo
 * que pasa por su saneador; lo único que la SPA hace fuera de él es
 * registrar el service worker, y `serviceWorker.register()` es un sumidero
 * de `TrustedScriptURL`. Esta política solo sabe firmar esa ruta: cualquier
 * otra URL lanza, que es exactamente lo que se quiere de un XSS que intente
 * registrar un worker ajeno.
 *
 * Sin soporte de Trusted Types (Firefox, Safari, jsdom) devuelve la cadena
 * tal cual: el navegador tampoco la exigiría.
 */

/** Nombre declarado en la directiva `trusted-types` de la CSP (deploy/nginx). */
export const TRUSTED_TYPES_POLICY = 'serenity';

/** Las únicas URL de script que la SPA registra fuera del cargador de Angular. */
const WORKER_SCRIPTS: ReadonlySet<string> = new Set(['/sw.js']);

interface ScriptUrlPolicy {
  createScriptURL(input: string): unknown;
}

interface PolicyFactory {
  createPolicy(name: string, rules: { createScriptURL: (input: string) => string }): ScriptUrlPolicy;
}

let policy: ScriptUrlPolicy | null | undefined;

function current(): ScriptUrlPolicy | null {
  if (policy === undefined) {
    const factory = (globalThis as { trustedTypes?: PolicyFactory }).trustedTypes;
    if (!factory) {
      policy = null;
    } else {
      try {
        policy = factory.createPolicy(TRUSTED_TYPES_POLICY, {
          createScriptURL: (input: string): string => {
            if (!WORKER_SCRIPTS.has(input)) {
              throw new TypeError(`URL de worker no permitida: ${input}`);
            }
            return input;
          },
        });
      } catch {
        // La política ya existía (recarga en caliente) o la CSP no la admite:
        // sin política no hay valor firmado y el registro fallará de forma visible.
        policy = null;
      }
    }
  }
  return policy;
}

/**
 * La URL del service worker firmada para `navigator.serviceWorker.register()`.
 * El tipo de retorno es `string` por el DOM de TypeScript; en un navegador con
 * Trusted Types el valor real es un `TrustedScriptURL`.
 */
export function workerScriptUrl(path: string): string {
  const signed = current();
  return signed ? (signed.createScriptURL(path) as string) : path;
}

/** Solo para pruebas: olvida la política creada. */
export function resetTrustedTypesForTests(): void {
  policy = undefined;
}
