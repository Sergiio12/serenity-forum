/**
 * Crisis and support lines per country. Numbers cross-checked against the
 * public directories (sep. 2026): each line lists its own sources below in
 * the code comments — when in doubt, prefer fewer numbers that are official.
 *
 * This data is deliberately local to the frontend: a comfort detail, not an
 * account setting, exactly like calm mode or the reading nudge.
 */

import { tk } from './i18n/i18n.service';

export interface HelpResource {
  name: string;
  detail: string;
  tel?: string;
  url?: string;
  urgent: boolean;
}

/**
 * A way of asking for help without speaking —chat, SMS or messaging— for who
 * cannot call: no voice, no privacy at home, or just not able to say it out
 * loud yet. Only listed where an official or long-standing service offers it;
 * a country without one simply shows its phone lines.
 */
export interface HelpWrite {
  /** Short name, e.g. «Chat del 024». */
  label: string;
  /** How it works, in one line (hours, keyword to send…). */
  detail: string;
  /** Number that accepts SMS, when the service is text-based. */
  sms?: string;
  /** Web chat, messaging link or the page that opens it. */
  url?: string;
}

export interface HelpCountry {
  /** Code persisted in localStorage (`serenity.help-country`). */
  code: string;
  /** Human name shown on the selector chip. */
  label: string;
  /** Main crisis line used by the top banner. */
  crisis: { tel: string; note: string };
  /** General emergencies number of the country. */
  emergency: string;
  /** The written alternative to the main line, when the country has one. */
  write?: HelpWrite;
  resources: HelpResource[];
}

export const HELP_COUNTRIES: readonly HelpCountry[] = [
  {
    code: 'ES',
    label: tk('España'),
    // Ministerio de Sanidad (024) y emergencias europeas.
    crisis: { tel: '024', note: tk('atención a la conducta suicida, 24h y gratuita') },
    emergency: '112',
    // El 024 atiende también por chat y, con intérprete en vídeo, en lengua de
    // signos; ambos se abren desde la web del Ministerio de Sanidad.
    write: {
      label: tk('Chat del 024'),
      detail: tk('si no puedes o no quieres hablar: chat y atención en lengua de signos desde la web del 024'),
      url: 'https://www.sanidad.gob.es/linea024/',
    },
    resources: [
      { name: tk('Línea 024'), detail: tk('atención a la conducta suicida, gratuita, 24 horas, toda España'), tel: '024', urgent: true },
      { name: tk('Emergencias'), detail: tk('atención inmediata'), tel: '112', urgent: true },
      { name: tk('Teléfono de la Esperanza'), detail: tk('escucha anónima'), tel: '717003717', urgent: false },
      // Fundación ANAR: línea para niños, niñas y adolescentes (y otra para familias),
      // gratuita, confidencial y 24 horas; anar.org.
      { name: tk('Fundación ANAR'), detail: tk('si tienes menos de 18 años: ayuda a niños, niñas y adolescentes, gratuita, confidencial, 24 horas'), tel: '900202010', url: 'https://www.anar.org/', urgent: false },
      // Confederación SALUD MENTAL ESPAÑA: agrupa las asociaciones autonómicas y
      // locales de personas con problemas de salud mental y familias; consaludmental.org.
      { name: tk('Confederación SALUD MENTAL ESPAÑA'), detail: tk('información y apoyo entre iguales: asociaciones de salud mental de tu comunidad'), url: 'https://consaludmental.org/', urgent: false },
    ],
  },
  {
    code: 'MX',
    label: tk('México'),
    // Línea de la Vida (gobierno federal) y SAPTEL (wikipedia crisis lines).
    crisis: { tel: '8009112000', note: tk('Línea de la Vida, 24h y gratuita') },
    emergency: '911',
    // Consejo Ciudadano para la Seguridad y Justicia (CDMX): apoyo psicológico
    // por WhatsApp y teléfono las 24 horas, atiende a todo el país.
    write: {
      label: tk('WhatsApp del Consejo Ciudadano'),
      detail: tk('apoyo psicológico por mensaje, 24 horas, desde cualquier estado'),
      url: 'https://wa.me/525555335533',
    },
    resources: [
      { name: tk('Línea de la Vida'), detail: tk('apoyo emocional y prevención, gratuita, 24 horas'), tel: '800 911 2000', urgent: true },
      { name: tk('Emergencias'), detail: tk('atención inmediata'), tel: '911', urgent: true },
      { name: tk('SAPTEL'), detail: tk('apoyo psicológico telefónico, 24 horas'), tel: '55 5259 8121', urgent: false },
      { name: tk('Locatel (CDMX)'), detail: tk('servicio psicológico por teléfono y chat, 24/7'), tel: '55 5658 1111', urgent: false },
    ],
  },
  {
    code: 'AR',
    label: tk('Argentina'),
    // asistenciaalsuicida.com: 135 en CABA/GBA, (011) 5275-1135 en el resto.
    crisis: { tel: '135', note: tk('línea gratuita en CABA y Gran Buenos Aires') },
    emergency: '911',
    resources: [
      { name: tk('Línea 135'), detail: tk('prevención del suicidio, gratuita (CABA y Gran Buenos Aires)'), tel: '135', urgent: true },
      { name: tk('Desde el resto del país'), detail: tk('(011) 5275-1135 — atención al suicida'), tel: '01152751135', urgent: true },
      { name: tk('Emergencias'), detail: tk('atención inmediata'), tel: '911', urgent: false },
    ],
  },
  {
    code: 'CL',
    label: tk('Chile'),
    // *4141 (MINSAL, wikipedia crisis lines) y Salud Responde.
    crisis: { tel: '*4141', note: tk('línea de prevención del suicidio (MINSAL)') },
    emergency: '131',
    // Saludablemente (MINSAL): orientación y atención en línea.
    write: {
      label: tk('Saludablemente'),
      detail: tk('la plataforma de salud mental del Ministerio de Salud, con orientación en línea'),
      url: 'https://saludablemente.gob.cl',
    },
    resources: [
      { name: tk('Línea *4141'), detail: tk('prevención del suicidio, Ministerio de Salud'), tel: '*4141', urgent: true },
      { name: tk('Salud Responde'), detail: tk('orientación sanitaria 24 horas'), tel: '600 360 7777', urgent: false },
      { name: tk('Emergencias médicas'), detail: tk('atención inmediata'), tel: '131', urgent: true },
    ],
  },
  {
    code: 'CO',
    label: tk('Colombia'),
    // Línea 106 (Bogotá) y línea nacional de salud mental 01 8000 113 113.
    crisis: { tel: '106', note: tk('línea de crisis (Bogotá); nacional: 01 8000 113 113') },
    emergency: '123',
    // Línea 106 (Secretaría de Salud de Bogotá): también por WhatsApp.
    write: {
      label: tk('WhatsApp de la Línea 106'),
      detail: tk('la misma línea de crisis de Bogotá, por mensaje, 24 horas'),
      url: 'https://wa.me/573007548933',
    },
    resources: [
      { name: tk('Línea 106'), detail: tk('apoyo en crisis en Bogotá, 24 horas'), tel: '106', urgent: true },
      { name: tk('Línea nacional de salud mental'), detail: tk('gratuita, todo el país'), tel: '018000113113', urgent: true },
      { name: tk('Emergencias'), detail: tk('atención inmediata'), tel: '123', urgent: false },
    ],
  },
  {
    code: 'PE',
    label: tk('Perú'),
    // Ministerio de Salud: 113 opción 5 (gob.pe) e INSM 0800 4 1212.
    crisis: { tel: '113', note: tk('marca 113 y elige la opción 5 (Ministerio de Salud)') },
    emergency: '113',
    // Infosalud (Ministerio de Salud): orientación también por WhatsApp.
    write: {
      label: tk('WhatsApp de Infosalud'),
      detail: tk('orientación del Ministerio de Salud por mensaje'),
      url: 'https://wa.me/51955557000',
    },
    resources: [
      { name: tk('113, opción 5'), detail: tk('atención psicológica del Ministerio de Salud, 24/7 y gratuita'), tel: '113', urgent: true },
      { name: tk('Instituto Nacional de Salud Mental'), detail: tk('apoyo emocional (8:00–20:00, lunes a sábado)'), tel: '0800 4 1212', urgent: false },
    ],
  },
  {
    code: 'US',
    label: tk('Estados Unidos'),
    // 988 Suicide & Crisis Lifeline; español: opción 2.
    crisis: { tel: '988', note: tk('988 Suicide & Crisis Lifeline — pulsa 2 para español') },
    emergency: '911',
    // 988 acepta SMS y chat (español incluido); Crisis Text Line: AYUDA al 741741.
    write: {
      label: tk('Escribir al 988'),
      detail: tk('SMS al 988 (escribe AYUDA para español) o chat en 988lifeline.org, 24/7'),
      sms: '988',
      url: 'https://988lifeline.org/chat/',
    },
    resources: [
      { name: tk('Línea 988'), detail: tk('llamada gratuita 24/7; para español pulsa 2'), tel: '988', urgent: true },
      { name: tk('Crisis Text Line'), detail: tk('envía AYUDA al 741741 (SMS, gratuito)'), urgent: false },
      { name: tk('Emergencias'), detail: tk('atención inmediata'), tel: '911', urgent: false },
    ],
  },
  {
    code: 'INTL',
    label: tk('Otro país'),
    // Directorio internacional de líneas verificadas.
    crisis: { tel: '', note: tk('cada país tiene su línea: búscala abajo') },
    emergency: '112',
    // El directorio permite filtrar por chat o SMS.
    write: {
      label: tk('Buscar un chat o SMS'),
      detail: tk('en Find a Helpline puedes filtrar por líneas que atienden por texto'),
      url: 'https://findahelpline.com',
    },
    resources: [
      { name: tk('Find a Helpline'), detail: tk('directorio internacional de líneas de crisis, en tu idioma'), url: 'https://findahelpline.com', urgent: true },
      { name: tk('Befrienders Worldwide'), detail: tk('centros de escucha en decenas de países'), url: 'https://www.befrienders.org', urgent: false },
    ],
  },
];

/** Timezone → country guesses, tuned for Spanish-speaking zones. */
const TIMEZONE_TO_COUNTRY: ReadonlyArray<readonly [string, string]> = [
  ['Europe/Madrid', 'ES'],
  ['America/Mexico', 'MX'],
  ['America/Cancun', 'MX'],
  ['America/Tijuana', 'MX'],
  ['America/Argentina/', 'AR'],
  ['America/Santiago', 'CL'],
  ['America/Bogota', 'CO'],
  ['America/Lima', 'PE'],
  ['America/New_York', 'US'],
  ['America/Chicago', 'US'],
  ['America/Denver', 'US'],
  ['America/Phoenix', 'US'],
  ['America/Los_Angeles', 'US'],
];

/** Best-effort country from the device timezone; fallback: España. */
export function detectCountryCode(timeZone: string): string {
  const hit = TIMEZONE_TO_COUNTRY.find(([prefix]) => timeZone.startsWith(prefix));
  return hit ? hit[1] : 'ES';
}
