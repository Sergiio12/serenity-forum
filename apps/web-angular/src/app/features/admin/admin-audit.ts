import { AuditActionCount } from '../../core/models/api.models';
import { Translate, tk, untranslated } from '../../core/i18n/i18n.service';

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
  register: tk('Registro de cuenta'),
  email_verified: tk('Correo confirmado'),
  register_existing_email: tk('Alta con correo ya registrado'),
  register_expired: tk('Alta sin confirmar eliminada'),
  login_failed: tk('Acceso rechazado'),
  login_new_address: tk('Acceso desde una dirección nueva'),
  step_up: tk('Identidad confirmada para una acción delicada'),
  totp_enabled: tk('Segundo factor activado'),
  totp_disabled: tk('Segundo factor desactivado'),
  totp_reset: tk('Segundo factor restablecido por la administración'),
  passkey_added: tk('Llave de acceso añadida'),
  passkey_removed: tk('Llave de acceso retirada'),
  passkey_rejected: tk('Llave de acceso rechazada'),
  password_changed: tk('Contraseña cambiada'),
  email_change_requested: tk('Cambio de correo pedido'),
  email_changed: tk('Correo de la cuenta cambiado'),
  password_reset: tk('Contraseña restablecida por correo'),
  sessions_revoked: tk('Sesiones cerradas'),
  sessions_revoked_others: tk('Demás sesiones cerradas'),
  data_exported: tk('Datos propios descargados'),
  invite_created: tk('Invitación creada'),
  invite_revoked: tk('Invitación retirada'),
  invite_used: tk('Invitación usada'),
  record_deleted: tk('Registro eliminado'),
  record_restored: tk('Registro restaurado'),
  related_accounts_checked: tk('Consulta de cuentas relacionadas'),
  request_unauthenticated: tk('Petición sin sesión'),
  request_forbidden: tk('Petición rechazada por rol'),
  permission_denied: tk('Permiso denegado'),
  access_mode_changed: tk('Modo de acceso cambiado'),
  config_changed: tk('Configuración cambiada'),
  tag_renamed: tk('Etiqueta renombrada'),
  tag_alias_added: tk('Sinónimo de etiqueta añadido'),
  tag_alias_removed: tk('Sinónimo de etiqueta retirado'),
  tag_merged: tk('Etiquetas fusionadas'),
  post_held_on_edit: tk('Mensaje retenido tras una edición'),
  safety_signal_opened: tk('Señal de apoyo abierta'),
  safety_signal_reviewed: tk('Señal de apoyo revisada'),
  safety_signals_erased: tk('Señales de apoyo borradas con la cuenta'),
  safety_signals_purged: tk('Señales de apoyo purgadas por retención'),
  account_deletion_requested: tk('Baja de cuenta pedida'),
  account_deletion_cancelled: tk('Baja de cuenta cancelada'),
  personal_data_erased: tk('Datos personales borrados con la cuenta'),
  digest_requested: tk('Resumen por correo pedido'),
  digest_confirmed: tk('Resumen por correo confirmado'),
  digest_unsubscribed: tk('Baja del resumen por correo'),
  search_reindexed: tk('Índice de búsqueda reconstruido'),
  event_published: tk('Evento publicado'),
  event_updated: tk('Evento editado'),
  event_deleted: tk('Evento retirado'),
  resource_published: tk('Recurso publicado'),
  resource_updated: tk('Recurso editado'),
  resource_deleted: tk('Recurso retirado'),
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
 * by their translated label after the «every event» entry. Events that never
 * happened stay listed —the filter also documents what the board records— but
 * read as such. Labels stay keys; the template translates them.
 */
export function auditActionOptions(
  counts: readonly AuditActionCount[], translate: Translate = untranslated,
): AuditActionOption[] {
  const known = new Map(counts.map((row) => [row.action, row.count]));
  const codes = new Set([...Object.keys(AUDIT_ACTION_LABELS), ...known.keys()]);
  const options = [...codes]
    .map((value) => ({ value, label: auditActionLabel(value), count: known.get(value) ?? 0 }))
    .sort((a, b) => translate(a.label).localeCompare(translate(b.label)));
  return [{ value: '', label: tk('Todos los eventos'), count: -1 }, ...options];
}
