/**
 * Reads the human message out of an API error.
 *
 * The API answers client errors as RFC 7807 documents (`application/problem+json`):
 * `detail` carries the sentence and, when a request body fails bean
 * validation, `errors[]` lists what is wrong field by field. In that case
 * `detail` is the generic «La petición contiene campos inválidos.», so the
 * first entry of `errors[]` is the useful line and takes precedence.
 *
 * Every screen used to read `error.detail` with its own inline cast; this is
 * the one place that knows the shape of the document.
 */
export interface ProblemDocument {
  status?: number;
  detail?: string;
  errors?: string[];
  /** RFC 9457 type; the API only sets it when the client is meant to branch on it. */
  type?: string;
}

/** The problem types the API names (`urn:serenity:problem:<name>`). */
export const PROBLEM_TYPES = {
  /** Right password, address never confirmed; the API already re-sent the link. */
  emailUnverified: 'urn:serenity:problem:email-unverified',
  /** Valid session, but the credentials were proven too long ago for this action (S-56). */
  stepUpRequired: 'urn:serenity:problem:step-up-required',
} as const;

/** Whether the error is a problem document of the given named type. */
export function isProblemType(error: unknown, type: string): boolean {
  return problemOf(error)?.type === type;
}

type ProblemCarrier = {
  status?: number;
  error?: ProblemDocument | string | null;
  headers?: { get(name: string): string | null } | null;
};

/** The problem document of an HTTP error, or null when the body is not one. */
export function problemOf(error: unknown): ProblemDocument | null {
  const body = (error as ProblemCarrier | null | undefined)?.error;
  return body && typeof body === 'object' ? body : null;
}

/** The HTTP status of an error response (0 when the request never reached the API). */
export function problemStatus(error: unknown): number {
  const status = (error as ProblemCarrier | null | undefined)?.status;
  return typeof status === 'number' ? status : 0;
}

/**
 * The most specific message the API gave, or `fallback` when there is none.
 * Field errors come as `campo: mensaje`; the field prefix is dropped when the
 * message already names what it is about (all the custom messages do).
 */
export function problemMessage(error: unknown, fallback: string): string {
  const problem = problemOf(error);
  const first = problem?.errors?.find((entry) => typeof entry === 'string' && entry.trim().length > 0);
  if (first) {
    return humanizeFieldError(first);
  }
  const detail = problem?.detail?.trim();
  const message = detail ? detail : fallback;
  // A rate limit that says when it lifts (Retry-After, seconds) turns «más
  // tarde» into a time the person can plan around.
  const wait = problemStatus(error) === 429 ? retryAfterSeconds(error) : 0;
  return wait > 0 ? `${withFullStop(message)} Podrás volver a intentarlo ${inAbout(wait)}.` : message;
}

/** The `Retry-After` of a response in seconds, 0 when absent or not a delay in seconds. */
export function retryAfterSeconds(error: unknown): number {
  const raw = (error as ProblemCarrier | null | undefined)?.headers?.get?.('Retry-After');
  const seconds = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

/** «en un minuto», «en unos 3 minutos», «en unas 2 horas», «mañana». */
function inAbout(seconds: number): string {
  if (seconds < 60) {
    return seconds === 1 ? 'en un segundo' : `en ${seconds} segundos`;
  }
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) {
    return minutes === 1 ? 'en un minuto' : `en unos ${minutes} minutos`;
  }
  const hours = Math.ceil(minutes / 60);
  if (hours < 24) {
    return hours === 1 ? 'en una hora' : `en unas ${hours} horas`;
  }
  return 'mañana';
}

/**
 * `title: el título debe tener entre 5 y 150 caracteres` → `El título debe
 * tener entre 5 y 150 caracteres.` The custom messages of the API name what
 * they are about, so the field path adds nothing; the default Bean Validation
 * ones («no debe estar vacío») do not, and for those the path stays as context.
 */
const SELF_DESCRIBING = /^(el|la|los|las|cada|indica)\b/i;

function humanizeFieldError(entry: string): string {
  const match = /^([\w.[\]]+): (.+)$/.exec(entry.trim());
  if (!match) {
    return withFullStop(capitalize(entry.trim()));
  }
  const [, path, message] = match;
  return withFullStop(SELF_DESCRIBING.test(message) ? capitalize(message) : `${capitalize(message)} (${path})`);
}

function capitalize(text: string): string {
  return text.length === 0 ? text : text.charAt(0).toLocaleUpperCase('es') + text.slice(1);
}

function withFullStop(text: string): string {
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}
