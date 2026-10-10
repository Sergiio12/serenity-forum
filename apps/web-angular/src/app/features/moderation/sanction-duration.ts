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
  { label: '7 días', days: 7, hours: 0, minutes: 0, seconds: 0 },
  { label: '30 días', days: 30, hours: 0, minutes: 0, seconds: 0 },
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
export function longDateTime(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  return new Intl.DateTimeFormat('es-ES',
      { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
        second: '2-digit' }).format(new Date(iso));
}
