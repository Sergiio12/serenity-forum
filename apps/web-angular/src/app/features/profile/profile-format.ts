/**
 * Text helpers of the member profile, shared by the page and its wall:
 * dates in the tone of a forum and the «a X le gusta esto» line.
 */

export const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Short absolute date (e.g. "8 jun 2020") for the joined line. */
export function shortDate(iso: string): string {
  const date = new Date(iso);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** XenForo style timestamp: "Hoy a las 20:15", "Ayer a las 10:27", "12 sep 2025 a las 09:30". */
export function xenDate(iso: string): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  const dayOf = (d: Date) => Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000);
  const diff = dayOf(today) - dayOf(date);
  if (diff === 0) {
    return 'Hoy a las ' + time;
  }
  if (diff === 1) {
    return 'Ayer a las ' + time;
  }
  const day = date.getDate() + ' ' + MONTHS[date.getMonth()];
  return date.getFullYear() === today.getFullYear()
    ? day + ' a las ' + time
    : day + ' ' + date.getFullYear() + ' a las ' + time;
}

/** "A X le gusta esto." / "A X y Y les gusta esto." with a count suffix. */
export function likeSummary(usernames: string[], total: number): string {
  if (usernames.length === 0) {
    return '';
  }
  const listed = usernames.length === 1
    ? usernames[0]
    : usernames.slice(0, -1).join(', ') + ' y ' + usernames[usernames.length - 1];
  const verb = usernames.length === 1 ? 'le gusta esto.' : 'les gusta esto.';
  const extra = total > usernames.length ? ' y a ' + (total - usernames.length) + ' persona(s) más' : '';
  return 'A ' + listed + ' ' + verb + (extra ? ' ' + extra.trim() + '.' : '');
}
