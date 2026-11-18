import { tk } from '../../core/i18n/i18n.service';

/**
 * Duración de una sanción en el diálogo de la consola: atajos y la suma de
 * días/horas/minutos/segundos. Puro, sin Angular, para probarlo sin montar
 * la consola entera.
 */

export interface DurationParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export interface DurationPreset extends DurationParts {
  label: string;
}

/** Quick durations for the sanction dialog; the fields stay editable. */
export const DURATION_PRESETS: readonly DurationPreset[] = [
  { label: '1 h', days: 0, hours: 1, minutes: 0, seconds: 0 },
  { label: '24 h', days: 1, hours: 0, minutes: 0, seconds: 0 },
  { label: tk('7 días'), days: 7, hours: 0, minutes: 0, seconds: 0 },
  { label: tk('30 días'), days: 30, hours: 0, minutes: 0, seconds: 0 },
];

/** Total en segundos; `null` cuando no suma nada (la API lo leería como permanente). */
export function durationSeconds(parts: DurationParts): number | null {
  const total = parts.days * 86_400 + parts.hours * 3_600 + parts.minutes * 60 + parts.seconds;
  return total > 0 ? total : null;
}

/** Duration in «2d 5h 12m 43s» style, every unit present, for live countdowns. */
export function durationText(seconds: number): string {
  if (seconds <= 0) {
    return '0s';
  }
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor(seconds % 86_400 / 3_600);
  const minutes = Math.floor(seconds % 3_600 / 60);
  const rest = Math.floor(seconds % 60);
  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m ${rest}s`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m ${rest}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${rest}s`;
  }
  return `${rest}s`;
}

/** Exact date with time (seconds included) for the sanction audit detail. */
export function longDateTime(iso: string | null, locale = 'es-ES'): string {
  if (!iso) {
    return '—';
  }
  return new Intl.DateTimeFormat(locale,
      { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
        second: '2-digit' }).format(new Date(iso));
}

/** The part of a sanction these helpers read; `Ban` of the API satisfies it. */
export interface SanctionWindow {
  createdAt: string;
  expiresAt: string | null;
  remainingSeconds: number;
  liftedAt: string | null;
  liftedByUsername?: string | null;
  liftNote?: string | null;
}

/** Live remaining seconds of a sanction at `nowMs`: -1 permanent, 0 over or lifted. */
export function liveSeconds(ban: SanctionWindow, nowMs: number): number {
  if (ban.liftedAt) {
    return 0;
  }
  if (ban.remainingSeconds < 0) {
    return -1;
  }
  if (ban.remainingSeconds === 0) {
    return 0;
  }
  if (ban.expiresAt) {
    // The last fraction of a second is still active, just as on the server.
    return Math.max(0, Math.ceil((new Date(ban.expiresAt).getTime() - nowMs) / 1000));
  }
  return ban.remainingSeconds;
}

/** The API records an automatic expiry with this note and no lifting moderator. */
export function isExpired(ban: SanctionWindow, nowMs: number): boolean {
  const swept = !!ban.liftedAt && !!ban.expiresAt && !ban.liftedByUsername && ban.liftNote === 'Sanción expirada';
  return swept || (!ban.liftedAt && liveSeconds(ban, nowMs) === 0);
}

/** Compact remaining time for the table («2d 5h», «3h 12m», «4m 10s»), or the state word. */
export function remainingLabel(ban: SanctionWindow, nowMs: number): string {
  if (isExpired(ban, nowMs)) {
    return tk('Expirada');
  }
  if (ban.liftedAt) {
    return tk('Levantada');
  }
  if (ban.remainingSeconds < 0) {
    return tk('Permanente');
  }
  const seconds = liveSeconds(ban, nowMs);
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor(seconds % 86_400 / 3_600);
  const minutes = Math.floor(seconds % 3_600 / 60);
  if (days > 0) {
    return days + 'd ' + hours + 'h';
  }
  if (hours > 0) {
    return hours + 'h ' + minutes + 'm';
  }
  return minutes + 'm ' + (seconds % 60) + 's';
}

/** Duration of the sanction as it was issued. */
export function originalDuration(ban: SanctionWindow): string {
  if (!ban.expiresAt || ban.remainingSeconds < 0) {
    return tk('Permanente');
  }
  const span = Math.floor((new Date(ban.expiresAt).getTime() - new Date(ban.createdAt).getTime()) / 1000);
  return durationText(Math.max(0, span));
}

/** Share (0–100, one decimal) of the sanction window already served at `nowMs`. */
export function banProgress(ban: SanctionWindow, nowMs: number): number {
  if (!ban.expiresAt || ban.remainingSeconds < 0) {
    return 100;
  }
  const start = new Date(ban.createdAt).getTime();
  const end = new Date(ban.expiresAt).getTime();
  if (end <= start) {
    return 100;
  }
  const served = Math.min(Math.max(nowMs - start, 0), end - start);
  return Math.round((served / (end - start)) * 1000) / 10;
}
