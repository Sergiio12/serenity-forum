/**
 * Minimum age of the community (ADR 0019), mirrored from `AgePolicy` in the
 * API. The register form reads the live number from `GET /api/site`; this
 * constant is the fallback before that answer arrives and the value the
 * settings page uses to cap the birth-date picker.
 */
export const MINIMUM_AGE = 16;

/** Latest birth date (local calendar, `yyyy-MM-dd`) a member may declare on a given day. */
export function latestAllowedBirthDate(now: Date, minimumAge = MINIMUM_AGE): string {
  const latest = new Date(now.getFullYear() - minimumAge, now.getMonth(), now.getDate());
  const month = String(latest.getMonth() + 1).padStart(2, '0');
  const day = String(latest.getDate()).padStart(2, '0');
  return `${latest.getFullYear()}-${month}-${day}`;
}
