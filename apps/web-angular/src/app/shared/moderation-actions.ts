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
  BAN: 'Suspensión',
  UNBAN: 'Levantó suspensión',
  BAN_EXPIRED: 'Sanción expirada',
  MUTE: 'Silencio',
  UNMUTE: 'Levantó silencio',
  WARN: 'Aviso emitido',
  CHANGE_ROLE: 'Cambio de rol',
  PERMISSION_CHANGE: 'Permisos ajustados',
  DELETE_ACCOUNT: 'Cuenta eliminada',
  MEMBER_NOTE: 'Nota del equipo',
  MEMBER_NOTE_REMOVED: 'Nota del equipo retirada',
  RENAME_THREAD: 'Hilo renombrado',
  MOVE_THREAD: 'Hilo movido',
  DELETE_THREAD: 'Hilo eliminado',
  RESTORE_THREAD: 'Hilo restaurado',
  STICKY_THREAD: 'Fijar/cerrar hilo',
  LOCK_THREAD: 'Cerrar hilo',
  BEST_ANSWER: 'Mejor respuesta',
  CLOSE_POLL: 'Encuesta cerrada',
  DELETE_POST: 'Mensaje eliminado',
  PIN_POST: 'Mensaje fijado',
  SPAM_FLAG: 'Marcado como spam',
  POST_APPROVED: 'Cuarentena: aprobado',
  POST_REJECTED: 'Cuarentena: rechazado',
  EDIT_PROFILE_POST: 'Muro: mensaje editado',
  DELETE_PROFILE_POST: 'Muro: mensaje eliminado',
  RESOLVE_REPORT: 'Denuncia resuelta',
  DISMISS_REPORT: 'Denuncia descartada',
  APPEAL_ASSIGN: 'Apelación asignada',
  APPEAL_RESOLVE: 'Apelación resuelta',
  ISOLATE: 'Aislamiento creado',
  UNISOLATE: 'Aislamiento retirado',
  CREATE_CATEGORY: 'Categoría creada',
  CREATE_FORUM: 'Foro creado',
  UPDATE_FORUM: 'Foro actualizado',
  WORD_FILTER_CREATED: 'Filtro creado',
  WORD_FILTER_TOGGLED: 'Filtro pausado/reactivado',
  WORD_FILTER_REMOVED: 'Filtro eliminado',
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
  PERMISSION_CHANGE: 'info', MOVE_THREAD: 'info', RENAME_THREAD: 'info',
};

export type ActionTone = 'danger' | 'warn' | 'calm' | 'info' | 'neutral';

/** Spanish label of an action; an unknown code renders as-is rather than vanish. */
export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

/** Tone family of an action, `neutral` when it has no strong reading. */
export function actionTone(action: string): ActionTone {
  return ACTION_TONES[action] ?? 'neutral';
}
