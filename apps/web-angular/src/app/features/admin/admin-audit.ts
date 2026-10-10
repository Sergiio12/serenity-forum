import { AuditActionCount } from '../../core/models/api.models';

/**
 * Vocabulary of the security trail as the administration console reads it:
 * the label of each event code, which ones mean someone was kept out, and
 * the options of the event filter built from what the trail actually holds.
 * Kept apart from the component so the table can be checked against the Java
 * sources and the option builder tested without a fixture.
 */

/**
 * Human labels of the security trail events, one per code the API records
 * (`audit.record(actor, "code", …)` and `AuthRejectionAuditor`). A code without
 * a label renders raw; a spec checks this table against the Java sources.
 */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  register: 'Registro de cuenta',
  login_failed: 'Acceso rechazado',
  totp_enabled: 'Segundo factor activado',
  totp_disabled: 'Segundo factor desactivado',
  password_changed: 'Contraseña cambiada',
  sessions_revoked: 'Sesiones cerradas',
  data_exported: 'Datos propios descargados',
  invite_created: 'Invitación creada',
  invite_revoked: 'Invitación retirada',
  invite_used: 'Invitación usada',
  record_deleted: 'Registro eliminado',
  record_restored: 'Registro restaurado',
  related_accounts_checked: 'Consulta de cuentas relacionadas',
  request_unauthenticated: 'Petición sin sesión',
  request_forbidden: 'Petición rechazada por rol',
  permission_denied: 'Permiso denegado',
  access_mode_changed: 'Modo de acceso cambiado',
  config_changed: 'Configuración cambiada',
  tag_renamed: 'Etiqueta renombrada',
  tag_alias_added: 'Sinónimo de etiqueta añadido',
  tag_alias_removed: 'Sinónimo de etiqueta retirado',
  tag_merged: 'Etiquetas fusionadas',
  post_held_on_edit: 'Mensaje retenido tras una edición',
  safety_signal_opened: 'Señal de apoyo abierta',
  safety_signal_reviewed: 'Señal de apoyo revisada',
  safety_signals_erased: 'Señales de apoyo borradas con la cuenta',
  safety_signals_purged: 'Señales de apoyo purgadas por retención',
  account_deletion_requested: 'Baja de cuenta pedida',
  account_deletion_cancelled: 'Baja de cuenta cancelada',
  personal_data_erased: 'Datos personales borrados con la cuenta',
  digest_requested: 'Resumen por correo pedido',
  digest_confirmed: 'Resumen por correo confirmado',
  digest_unsubscribed: 'Baja del resumen por correo',
  search_reindexed: 'Índice de búsqueda reconstruido',
};

/** Security events that deserve a red badge: someone was kept out. */
export const AUDIT_ALERT_ACTIONS: ReadonlySet<string> = new Set(['login_failed', 'request_unauthenticated',
  'request_forbidden', 'permission_denied']);

/** One entry of the event filter; `count` is -1 for the «every event» entry. */
export interface AuditActionOption {
  value: string;
  label: string;
  count: number;
}

/** Human label for an audited event; unknown codes render as-is. */
export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

/**
 * The options of the event filter: every labelled event plus any code the
 * trail holds that has no label yet, each with its count when known, sorted
 * in Spanish after the «every event» entry. Events that never happened stay
 * listed —the filter also documents what the board records— but read as such.
 */
export function auditActionOptions(counts: readonly AuditActionCount[]): AuditActionOption[] {
  const known = new Map(counts.map((row) => [row.action, row.count]));
  const codes = new Set([...Object.keys(AUDIT_ACTION_LABELS), ...known.keys()]);
  const options = [...codes]
    .map((value) => ({ value, label: auditActionLabel(value), count: known.get(value) ?? 0 }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  return [{ value: '', label: 'Todos los eventos', count: -1 }, ...options];
}
