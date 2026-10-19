import { tk } from './i18n/i18n.service';

/**
 * Icon, label and colour family of every notification type the API emits
 * (`NotificationType` in the Java tree). Shared by the bell dropdown and the
 * notifications page so both read the same words; a spec checks the table
 * against the enum read from the source tree, so a new type cannot ship with a
 * generic bell and the label «Aviso».
 */
export type NotificationTone =
  'tone-like' | 'tone-reply' | 'tone-message' | 'tone-mod' | 'tone-ok' | 'tone-social' | 'tone-neutral';

export interface NotificationKind {
  icon: string;
  label: string;
  tone: NotificationTone;
}

export const NOTIFICATION_KINDS: Record<string, NotificationKind> = {
  REPLY: { icon: 'reply', label: tk('Respuesta'), tone: 'tone-reply' },
  LIKE: { icon: 'heart', label: tk('Reacción'), tone: 'tone-like' },
  THANK: { icon: 'star', label: tk('Agradecimiento'), tone: 'tone-social' },
  MESSAGE: { icon: 'mail', label: tk('Mensaje privado'), tone: 'tone-message' },
  PROFILE_POST: { icon: 'message', label: tk('Tu perfil'), tone: 'tone-reply' },
  PROFILE_REPLY: { icon: 'reply', label: tk('Comentario en tu perfil'), tone: 'tone-reply' },
  MENTION: { icon: 'at', label: tk('Mención'), tone: 'tone-reply' },
  SOLUTION: { icon: 'check', label: tk('Solución'), tone: 'tone-ok' },
  THREAD_MODERATED: { icon: 'shield', label: tk('Moderación'), tone: 'tone-mod' },
  SANCTION: { icon: 'lock', label: tk('Sanción'), tone: 'tone-mod' },
  SANCTION_LIFTED: { icon: 'unlock', label: tk('Sanción levantada'), tone: 'tone-ok' },
  WARNING: { icon: 'warn', label: tk('Aviso'), tone: 'tone-mod' },
  SECURITY: { icon: 'shield', label: tk('Seguridad'), tone: 'tone-mod' },
  ROLE_CHANGE: { icon: 'medal', label: tk('Rol'), tone: 'tone-social' },
  FOLLOW: { icon: 'users', label: tk('Seguidor'), tone: 'tone-social' },
  TAG_THREAD: { icon: 'tag', label: tk('Etiqueta vigilada'), tone: 'tone-social' },
  REPORT_CLOSED: { icon: 'flag', label: tk('Denuncia'), tone: 'tone-ok' },
  APPEAL_FILED: { icon: 'restore', label: tk('Apelación'), tone: 'tone-mod' },
  APPEAL_RESOLVED: { icon: 'check', label: tk('Apelación resuelta'), tone: 'tone-ok' },
  SAFETY_SIGNAL: { icon: 'heart', label: tk('Señal de apoyo'), tone: 'tone-mod' },
};

const UNKNOWN_KIND: NotificationKind = { icon: 'bell', label: tk('Aviso'), tone: 'tone-neutral' };

/** Presentation of a notification type; an unknown code degrades to a bell. */
export function notificationKind(type: string): NotificationKind {
  return NOTIFICATION_KINDS[type] ?? UNKNOWN_KIND;
}

/** A notification message split into the member who caused it and the rest. */
export interface NotificationMessageParts {
  /** Actor's username when the message opens with it; `null` otherwise. */
  actor: string | null;
  /** Remainder of the message (the whole message when there is no actor). */
  rest: string;
}

/**
 * Every message the API writes for a member action opens with the actor's
 * username («ana te ha escrito: …»). Splitting it lets the page set the
 * name in bold and drop the redundant «por ana» from the meta line, while
 * system messages without an actor stay untouched.
 */
export function splitActor(message: string, actor: string | null | undefined): NotificationMessageParts {
  if (actor && message.startsWith(actor + ' ')) {
    return { actor, rest: message.slice(actor.length) };
  }
  return { actor: null, rest: message };
}
