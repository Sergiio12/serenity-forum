/**
 * The password rule of the forum, in one place.
 *
 * It is the same rule —shape, words and all— that `PasswordPolicy` enforces on
 * the API, mirrored here so the member learns it while typing instead of from a
 * rejection: the interface and the server refuse the same passwords for the same
 * reason, and neither invents its own version of the sentence.
 */

/** Ten to seventy-two characters mixing upper case, lower case and digits. */
export const PASSWORD_PATTERN = /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d).{10,72}$/;

/** The shape of the rule, as the member reads it. */
export const PASSWORD_RULE =
  'La contraseña debe tener al menos 10 caracteres, con mayúsculas, minúsculas y números.';

/** The rule about the member's own name, as the member reads it. */
export const PASSWORD_IDENTITY_RULE =
  'La contraseña no puede llevar tu nombre de usuario ni tu correo electrónico, ni en parte.';

/**
 * A run of characters this long, shared with the member's own name, is the
 * password carrying that name; shorter runs turn up inside ordinary words by
 * chance, and a member called "ana" has to be able to use "Banana2026".
 */
const MINIMUM_SIGNAL = 5;

/** Whose name a password must not carry. */
export interface PasswordIdentity {
  username?: string | null;
  email?: string | null;
}

/**
 * Why a candidate is rejected, or `null` when the password holds. The identity
 * is compared as a name, not as its exact text: "nube_tinta" and "NubeTinta" are
 * the same name written twice, the trailing digit of "ana_cardenal_1" does not
 * keep "Anacardenal2026" out, and the address counts with and without its domain
 * because the part before the `@` is the part people reuse.
 */
export function passwordProblem(candidate: string, identity: PasswordIdentity = {}): string | null {
  if (!PASSWORD_PATTERN.test(candidate)) {
    return PASSWORD_RULE;
  }
  const password = words(candidate);
  const email = (identity.email ?? '').trim();
  const localPart = email.includes('@') ? email.slice(0, email.indexOf('@')) : '';
  const carried = [identity.username ?? '', email, localPart].some((piece) => carries(password, piece));
  return carried ? PASSWORD_IDENTITY_RULE : null;
}

/** Lower case letters and digits only. */
function words(value: string): string {
  return value.trim().toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** Whether the password and the piece of identity hold a long stretch in common. */
function carries(password: string, piece: string): boolean {
  return longestCommonRun(password, words(piece)) >= MINIMUM_SIGNAL;
}

/** How long the stretch two names hold in common is. */
function longestCommonRun(a: string, b: string): number {
  if (!a.length || !b.length) {
    return 0;
  }
  let above = new Array<number>(b.length + 1).fill(0);
  let longest = 0;
  for (let i = 1; i <= a.length; i += 1) {
    const row = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j += 1) {
      if (a[i - 1] === b[j - 1]) {
        row[j] = above[j - 1] + 1;
        longest = Math.max(longest, row[j]);
      }
    }
    above = row;
  }
  return longest;
}
