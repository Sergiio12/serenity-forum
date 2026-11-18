/** A same-origin /api/ path, or null for assets, other origins and malformed URLs. */
export function sameOriginApiPath(url: string, origin: string | undefined): string | null {
  if (!origin) { return null; }
  try {
    const parsed = new URL(url, origin);
    return parsed.origin === origin && parsed.pathname.startsWith('/api/') ? parsed.pathname : null;
  } catch {
    return null;
  }
}
