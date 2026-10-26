/**
 * Text helpers of the member profile, shared by the page and its wall:
 * dates in the tone of a forum and the «a X le gusta esto» line. Every helper
 * takes the translator of the caller (`I18nService.t`); without it the text
 * comes out in Spanish, the source language.
 */

import { tk, Translate, untranslated } from '../../core/i18n/i18n.service';

export const MONTHS = [tk('ene'), tk('feb'), tk('mar'), tk('abr'), tk('may'), tk('jun'),
  tk('jul'), tk('ago'), tk('sep'), tk('oct'), tk('nov'), tk('dic')];

/** Short absolute date (e.g. "8 jun 2020") for the joined line. */
export function shortDate(iso: string, t: Translate = untranslated): string {
  const date = new Date(iso);
  return `${date.getDate()} ${t(MONTHS[date.getMonth()])} ${date.getFullYear()}`;
}

/** XenForo style timestamp: "Hoy a las 20:15", "Ayer a las 10:27", "12 sep 2025 a las 09:30". */
export function xenDate(iso: string, t: Translate = untranslated, locale = 'es-ES'): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  const dayOf = (d: Date) => Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000);
  const diff = dayOf(today) - dayOf(date);
  if (diff === 0) {
    return t('Hoy a las {time}', { time });
  }
  if (diff === 1) {
    return t('Ayer a las {time}', { time });
  }
  const day = date.getDate() + ' ' + t(MONTHS[date.getMonth()]);
  return date.getFullYear() === today.getFullYear()
    ? t('{day} a las {time}', { day, time })
    : t('{day} {year} a las {time}', { day, year: date.getFullYear(), time });
}

/** Heading of a day in a timeline: "Hoy", "Ayer", "12 sep" or "12 sep 2019". */
export function dayLabel(iso: string, t: Translate = untranslated): string {
  const date = new Date(iso);
  const today = new Date();
  const dayOf = (d: Date) => Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000);
  const diff = dayOf(today) - dayOf(date);
  if (diff === 0) {
    return t('Hoy');
  }
  if (diff === 1) {
    return t('Ayer');
  }
  const day = date.getDate() + ' ' + t(MONTHS[date.getMonth()]);
  return date.getFullYear() === today.getFullYear() ? day : t('{day} {year}', { day, year: date.getFullYear() });
}

/** Time of day alone ("20:15"), for rows already under a day heading. */
export function clockTime(iso: string, locale = 'es-ES'): string {
  return new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

/** "A X le gusta esto." / "A X y Y les gusta esto." / "A X, Y y a 2 persona(s) más les gusta esto." */
export function likeSummary(usernames: string[], total: number, t: Translate = untranslated): string {
  if (usernames.length === 0) {
    return '';
  }
  let who = usernames.length === 1
    ? usernames[0]
    : t('{a} y {b}', { a: usernames.slice(0, -1).join(', '), b: usernames[usernames.length - 1] });
  const extra = total - usernames.length;
  if (extra > 0) {
    who = t('{who} y a {n} persona(s) más', { who, n: extra });
  }
  return usernames.length === 1 && extra <= 0
    ? t('A {who} le gusta esto.', { who })
    : t('A {who} les gusta esto.', { who });
}
