/**
 * Where to land after signing in. The login page receives `returnUrl` from
 * the guard, from an expired session and from a guest who tried an action;
 * only an in-app path is honoured: a scheme, a protocol-relative `//host`,
 * or a backslash trick would turn the login page into an open redirect, and
 * the auth pages themselves would loop. Anything else falls back to home.
 */
export const DEFAULT_AFTER_LOGIN = '/';

const AUTH_PAGES = ['/login', '/register'];

export function safeReturnUrl(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const value = raw.trim();
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return null;
  }
  // Control characters and blanks have no place in a path; a regex with
  // \u0000 trips the linter, so the check walks the code points instead.
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f || /\s/.test(char)) {
      return null;
    }
  }
  const path = value.split(/[?#]/, 1)[0];
  if (AUTH_PAGES.some((page) => path === page || path.startsWith(page + '/'))) {
    return null;
  }
  return value;
}

/** The destination to use after signing in: the safe return URL or home. */
export function afterLoginUrl(raw: string | null | undefined): string {
  return safeReturnUrl(raw) ?? DEFAULT_AFTER_LOGIN;
}
