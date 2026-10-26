import { tk } from '../core/i18n/i18n.service';

/**
 * Human labels and tones of the audited staff actions (`ModAction` in the API).
 * Shared by the moderation log and the moderation history of a profile so
 * both read the same words; the spec of the log checks the table against the
 * enum read from the Java source tree.
 */

/**
 * Labels for every audited staff action shown in the log, one per constant of
 * the API's `ModAction`. An action without a label used to show its raw
 * constant (`POST_APPROVED`, `MEMBER_NOTE`…) in the table; a spec now checks
 * the table against the enum so a new action cannot slip through unlabeled.
 */
export const ACTION_LABELS: Record<string, string> = {
  BAN: tk('Suspensión'),
  UNBAN: tk('Levantó suspensión'),
  BAN_EXPIRED: tk('Sanción expirada'),
  MUTE: tk('Silencio'),
  UNMUTE: tk('Levantó silencio'),
  WARN: tk('Aviso emitido'),
  CHANGE_ROLE: tk('Cambio de rol'),
  PERMISSION_CHANGE: tk('Permisos ajustados'),
  DELETE_ACCOUNT: tk('Cuenta eliminada'),
  RESET_SECOND_FACTOR: tk('Verificación en dos pasos restablecida'),
  CHANGE_EMAIL: tk('Enlace de cambio de correo enviado'),
  MEMBER_NOTE: tk('Nota del equipo'),
  MEMBER_NOTE_REMOVED: tk('Nota del equipo retirada'),
  RENAME_THREAD: tk('Hilo renombrado'),
  MOVE_THREAD: tk('Hilo movido'),
  DELETE_THREAD: tk('Hilo eliminado'),
  RESTORE_THREAD: tk('Hilo restaurado'),
  STICKY_THREAD: tk('Fijar/cerrar hilo'),
  LOCK_THREAD: tk('Cerrar hilo'),
  BEST_ANSWER: tk('Mejor respuesta'),
  CLOSE_POLL: tk('Encuesta cerrada'),
  DELETE_POST: tk('Mensaje eliminado'),
  PIN_POST: tk('Mensaje fijado'),
  SPAM_FLAG: tk('Marcado como spam'),
  POST_APPROVED: tk('Cuarentena: aprobado'),
  POST_REJECTED: tk('Cuarentena: rechazado'),
  EDIT_PROFILE_POST: tk('Muro: mensaje editado'),
  DELETE_PROFILE_POST: tk('Muro: mensaje eliminado'),
  RESOLVE_REPORT: tk('Denuncia resuelta'),
  DISMISS_REPORT: tk('Denuncia descartada'),
  APPEAL_ASSIGN: tk('Apelación asignada'),
  APPEAL_RESOLVE: tk('Apelación resuelta'),
  ISOLATE: tk('Aislamiento creado'),
  UNISOLATE: tk('Aislamiento retirado'),
  CREATE_CATEGORY: tk('Categoría creada'),
  CREATE_FORUM: tk('Foro creado'),
  UPDATE_FORUM: tk('Foro actualizado'),
  WORD_FILTER_CREATED: tk('Filtro creado'),
  WORD_FILTER_TOGGLED: tk('Filtro pausado/reactivado'),
  WORD_FILTER_REMOVED: tk('Filtro eliminado'),
  SAFETY_REVIEWED: tk('Señal de apoyo revisada'),
  SAFETY_TERM_CREATED: tk('Expresión de apoyo añadida'),
  SAFETY_TERM_TOGGLED: tk('Expresión de apoyo pausada/reactivada'),
  SAFETY_TERM_REMOVED: tk('Expresión de apoyo retirada'),
};

/**
 * Tone of each action in the log: what the eye should catch first. Red for
 * sanctions and removals, amber for holds and warnings, green for what gives
 * something back, blue for structure; the rest stays neutral.
 */
const ACTION_TONES: Record<string, 'danger' | 'warn' | 'calm' | 'info'> = {
  BAN: 'danger', DELETE_ACCOUNT: 'danger', DELETE_THREAD: 'danger', DELETE_POST: 'danger',
  DELETE_PROFILE_POST: 'danger', POST_REJECTED: 'danger', SPAM_FLAG: 'danger', ISOLATE: 'danger',
  MUTE: 'warn', WARN: 'warn', MEMBER_NOTE: 'warn', LOCK_THREAD: 'warn', WORD_FILTER_CREATED: 'warn',
  UNBAN: 'calm', UNMUTE: 'calm', UNISOLATE: 'calm', RESTORE_THREAD: 'calm', POST_APPROVED: 'calm',
  BAN_EXPIRED: 'calm', APPEAL_RESOLVE: 'calm', RESOLVE_REPORT: 'calm', BEST_ANSWER: 'calm',
  CREATE_CATEGORY: 'info', CREATE_FORUM: 'info', UPDATE_FORUM: 'info', CHANGE_ROLE: 'info',
  PERMISSION_CHANGE: 'info', MOVE_THREAD: 'info', RENAME_THREAD: 'info', RESET_SECOND_FACTOR: 'warn',
  CHANGE_EMAIL: 'warn',
};

export type ActionTone = 'danger' | 'warn' | 'calm' | 'info' | 'neutral';

/**
 * Suspension lengths offered wherever the staff suspends (console and
 * profile); `null` is permanent. The second entry is the default.
 */
export const BAN_DURATIONS: ReadonlyArray<{ label: string; seconds: number | null }> = [
  { label: '1 hora', seconds: 3600 },
  { label: '24 horas', seconds: 86400 },
  { label: tk('7 días'), seconds: 7 * 86400 },
  { label: tk('30 días'), seconds: 30 * 86400 },
  { label: tk('Permanente'), seconds: null },
];

/** Human label of a suspension length, for confirmations and records. */
export function banDurationLabel(seconds: number | null): string {
  return BAN_DURATIONS.find((option) => option.seconds === seconds)?.label ?? tk('Permanente');
}

/** Spanish label of an action; an unknown code renders as-is rather than vanish. */
export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

/** Tone family of an action, `neutral` when it has no strong reading. */
export function actionTone(action: string): ActionTone {
  return ACTION_TONES[action] ?? 'neutral';
}

/**
 * How the queue names each report category: the same three the report dialog
 * offers, with the icon and tone the card header uses. «Me preocupa» is a
 * worry about a person, not an accusation, and reads calm on purpose.
 */
export const REPORT_CATEGORIES: Record<string, { label: string; icon: string; tone: ActionTone }> = {
  RULE_BREAK: { label: tk('Normas'), icon: 'flag', tone: 'danger' },
  SPAM: { label: tk('Spam'), icon: 'megaphone', tone: 'warn' },
  CONCERN: { label: tk('Preocupación por la persona'), icon: 'heart', tone: 'calm' },
};

/** Category chip of a report; an unknown code falls back to a neutral chip with the raw code. */
export function reportCategory(category: string): { label: string; icon: string; tone: ActionTone } {
  return REPORT_CATEGORIES[category] ?? { label: category, icon: 'flag', tone: 'neutral' };
}
