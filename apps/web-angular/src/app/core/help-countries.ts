/**
 * Crisis and support lines per country. Numbers cross-checked against the
 * public directories (sep. 2026): each line lists its own sources below in
 * the code comments — when in doubt, prefer fewer numbers that are official.
 *
 * This data is deliberately local to the frontend: a comfort detail, not an
 * account setting, exactly like calm mode or the reading nudge.
 */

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
    label: 'España',
    // Ministerio de Sanidad (024) y emergencias europeas.
    crisis: { tel: '024', note: 'atención a la conducta suicida, 24h y gratuita' },
    emergency: '112',
    // El 024 atiende también por chat y, con intérprete en vídeo, en lengua de
    // signos; ambos se abren desde la web del Ministerio de Sanidad.
    write: {
      label: 'Chat del 024',
      detail: 'si no puedes o no quieres hablar: chat y atención en lengua de signos desde la web del 024',
      url: 'https://www.sanidad.gob.es/linea024/',
    },
    resources: [
      { name: 'Línea 024', detail: 'atención a la conducta suicida, gratuita, 24 horas, toda España', tel: '024', urgent: true },
      { name: 'Emergencias', detail: 'atención inmediata', tel: '112', urgent: true },
      { name: 'Teléfono de la Esperanza', detail: 'escucha anónima', tel: '717003717', urgent: false },
      // Fundación ANAR: línea para niños, niñas y adolescentes (y otra para familias),
      // gratuita, confidencial y 24 horas; anar.org.
      { name: 'Fundación ANAR', detail: 'si tienes menos de 18 años: ayuda a niños, niñas y adolescentes, gratuita, confidencial, 24 horas', tel: '900202010', url: 'https://www.anar.org/', urgent: false },
      // Confederación SALUD MENTAL ESPAÑA: agrupa las asociaciones autonómicas y
      // locales de personas con problemas de salud mental y familias; consaludmental.org.
      { name: 'Confederación SALUD MENTAL ESPAÑA', detail: 'información y apoyo entre iguales: asociaciones de salud mental de tu comunidad', url: 'https://consaludmental.org/', urgent: false },
    ],
  },
  {
    code: 'MX',
    label: 'México',
    // Línea de la Vida (gobierno federal) y SAPTEL (wikipedia crisis lines).
    crisis: { tel: '8009112000', note: 'Línea de la Vida, 24h y gratuita' },
    emergency: '911',
    // Consejo Ciudadano para la Seguridad y Justicia (CDMX): apoyo psicológico
    // por WhatsApp y teléfono las 24 horas, atiende a todo el país.
    write: {
      label: 'WhatsApp del Consejo Ciudadano',
      detail: 'apoyo psicológico por mensaje, 24 horas, desde cualquier estado',
      url: 'https://wa.me/525555335533',
    },
    resources: [
      { name: 'Línea de la Vida', detail: 'apoyo emocional y prevención, gratuita, 24 horas', tel: '800 911 2000', urgent: true },
      { name: 'Emergencias', detail: 'atención inmediata', tel: '911', urgent: true },
      { name: 'SAPTEL', detail: 'apoyo psicológico telefónico, 24 horas', tel: '55 5259 8121', urgent: false },
      { name: 'Locatel (CDMX)', detail: 'servicio psicológico por teléfono y chat, 24/7', tel: '55 5658 1111', urgent: false },
    ],
  },
  {
    code: 'AR',
    label: 'Argentina',
    // asistenciaalsuicida.com: 135 en CABA/GBA, (011) 5275-1135 en el resto.
    crisis: { tel: '135', note: 'línea gratuita en CABA y Gran Buenos Aires' },
    emergency: '911',
    resources: [
      { name: 'Línea 135', detail: 'prevención del suicidio, gratuita (CABA y Gran Buenos Aires)', tel: '135', urgent: true },
      { name: 'Desde el resto del país', detail: '(011) 5275-1135 — atención al suicida', tel: '01152751135', urgent: true },
      { name: 'Emergencias', detail: 'atención inmediata', tel: '911', urgent: false },
    ],
  },
  {
    code: 'CL',
    label: 'Chile',
    // *4141 (MINSAL, wikipedia crisis lines) y Salud Responde.
    crisis: { tel: '*4141', note: 'línea de prevención del suicidio (MINSAL)' },
    emergency: '131',
    // Saludablemente (MINSAL): orientación y atención en línea.
    write: {
      label: 'Saludablemente',
      detail: 'la plataforma de salud mental del Ministerio de Salud, con orientación en línea',
      url: 'https://saludablemente.gob.cl',
    },
    resources: [
      { name: 'Línea *4141', detail: 'prevención del suicidio, Ministerio de Salud', tel: '*4141', urgent: true },
      { name: 'Salud Responde', detail: 'orientación sanitaria 24 horas', tel: '600 360 7777', urgent: false },
      { name: 'Emergencias médicas', detail: 'atención inmediata', tel: '131', urgent: true },
    ],
  },
  {
    code: 'CO',
    label: 'Colombia',
    // Línea 106 (Bogotá) y línea nacional de salud mental 01 8000 113 113.
    crisis: { tel: '106', note: 'línea de crisis (Bogotá); nacional: 01 8000 113 113' },
    emergency: '123',
    // Línea 106 (Secretaría de Salud de Bogotá): también por WhatsApp.
    write: {
      label: 'WhatsApp de la Línea 106',
      detail: 'la misma línea de crisis de Bogotá, por mensaje, 24 horas',
      url: 'https://wa.me/573007548933',
    },
    resources: [
      { name: 'Línea 106', detail: 'apoyo en crisis en Bogotá, 24 horas', tel: '106', urgent: true },
      { name: 'Línea nacional de salud mental', detail: 'gratuita, todo el país', tel: '018000113113', urgent: true },
      { name: 'Emergencias', detail: 'atención inmediata', tel: '123', urgent: false },
    ],
  },
  {
    code: 'PE',
    label: 'Perú',
    // Ministerio de Salud: 113 opción 5 (gob.pe) e INSM 0800 4 1212.
    crisis: { tel: '113', note: 'marca 113 y elige la opción 5 (Ministerio de Salud)' },
    emergency: '113',
    // Infosalud (Ministerio de Salud): orientación también por WhatsApp.
    write: {
      label: 'WhatsApp de Infosalud',
      detail: 'orientación del Ministerio de Salud por mensaje',
      url: 'https://wa.me/51955557000',
    },
    resources: [
      { name: '113, opción 5', detail: 'atención psicológica del Ministerio de Salud, 24/7 y gratuita', tel: '113', urgent: true },
      { name: 'Instituto Nacional de Salud Mental', detail: 'apoyo emocional (8:00–20:00, lunes a sábado)', tel: '0800 4 1212', urgent: false },
    ],
  },
  {
    code: 'US',
    label: 'Estados Unidos',
    // 988 Suicide & Crisis Lifeline; español: opción 2.
    crisis: { tel: '988', note: '988 Suicide & Crisis Lifeline — pulsa 2 para español' },
    emergency: '911',
    // 988 acepta SMS y chat (español incluido); Crisis Text Line: AYUDA al 741741.
    write: {
      label: 'Escribir al 988',
      detail: 'SMS al 988 (escribe AYUDA para español) o chat en 988lifeline.org, 24/7',
      sms: '988',
      url: 'https://988lifeline.org/chat/',
    },
    resources: [
      { name: 'Línea 988', detail: 'llamada gratuita 24/7; para español pulsa 2', tel: '988', urgent: true },
      { name: 'Crisis Text Line', detail: 'envía AYUDA al 741741 (SMS, gratuito)', urgent: false },
      { name: 'Emergencias', detail: 'atención inmediata', tel: '911', urgent: false },
    ],
  },
  {
    code: 'INTL',
    label: 'Otro país',
    // Directorio internacional de líneas verificadas.
    crisis: { tel: '', note: 'cada país tiene su línea: búscala abajo' },
    emergency: '112',
    // El directorio permite filtrar por chat o SMS.
    write: {
      label: 'Buscar un chat o SMS',
      detail: 'en Find a Helpline puedes filtrar por líneas que atienden por texto',
      url: 'https://findahelpline.com',
    },
    resources: [
      { name: 'Find a Helpline', detail: 'directorio internacional de líneas de crisis, en tu idioma', url: 'https://findahelpline.com', urgent: true },
      { name: 'Befrienders Worldwide', detail: 'centros de escucha en decenas de países', url: 'https://www.befrienders.org', urgent: false },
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
