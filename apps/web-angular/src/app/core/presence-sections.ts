import { tk } from './i18n/i18n.service';

/**
 * Human label of the app section behind a router URL, for the presence
 * ping («viendo …» in profiles). Kept as a pure function with an explicit
 * table so the spec can cross-check it against the real route table: a
 * renamed route that nobody mirrors here shows up as a test failure
 * instead of an innocent «viendo el foro» in production.
 */
/*
 * The labels are Spanish keys: the server stores and returns them verbatim and
 * the profile translates them on display (`'viendo {section}'`).
 */
const SECTION_LABELS: ReadonlyArray<readonly [string, string]> = [
  ['miembros/', tk('un perfil de miembro')],
  ['mensajes', tk('la mensajería privada')],
  ['conversaciones', tk('la mensajería privada')],
  ['busqueda', tk('el buscador')],
  ['notificaciones', tk('sus notificaciones')],
  ['novedades', tk('las novedades')],
  ['calendario', tk('el calendario de la comunidad')],
  ['vigilados', tk('sus hilos vigilados')],
  ['marcadores', tk('sus marcadores')],
  ['clasificacion', tk('la clasificación')],
  ['trofeos', tk('los trofeos')],
  ['conectados', tk('quién está en línea')],
  ['etiquetas', tk('las etiquetas')],
  ['ayuda', tk('la página de ayuda')],
  ['moderacion', tk('la cola de moderación')],
  ['admin', tk('el panel de administración')],
  ['ajustes', tk('sus ajustes')],
  ['correo/', tk('un enlace de su correo')],
  ['miembros', tk('la lista de miembros')],
  ['t/', tk('un hilo')],
  ['c/', tk('un foro')],
  ['login', tk('la página de entrada')],
  ['contrasena/', tk('la recuperación de su contraseña')],
  ['register', tk('el formulario de registro')],
];

/** Fallback when nothing matches (unknown or wildcard routes). */
export const GENERIC_SECTION = tk('el foro');

/** Human label of the section behind a router URL (query string allowed). */
export function sectionLabel(routerUrl: string): string {
  const path = routerUrl.split('?')[0];
  if (path === '' || path === '/') {
    return tk('la portada del foro');
  }
  const normalized = path.startsWith('/') ? path.slice(1) : path;
  for (const [prefix, label] of SECTION_LABELS) {
    if (normalized.startsWith(prefix)) {
      return label;
    }
  }
  return GENERIC_SECTION;
}
