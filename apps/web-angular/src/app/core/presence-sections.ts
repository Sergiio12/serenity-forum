/**
 * Human label of the app section behind a router URL, for the presence
 * ping («viendo …» in profiles). Kept as a pure function with an explicit
 * table so the spec can cross-check it against the real route table: a
 * renamed route that nobody mirrors here shows up as a test failure
 * instead of an innocent «viendo el foro» in production.
 */
const SECTION_LABELS: ReadonlyArray<readonly [string, string]> = [
  ['miembros/', 'un perfil de miembro'],
  ['mensajes', 'la mensajería privada'],
  ['conversaciones', 'la mensajería privada'],
  ['busqueda', 'el buscador'],
  ['notificaciones', 'sus notificaciones'],
  ['novedades', 'las novedades'],
  ['calendario', 'el calendario de la comunidad'],
  ['vigilados', 'sus hilos vigilados'],
  ['marcadores', 'sus marcadores'],
  ['clasificacion', 'la clasificación'],
  ['trofeos', 'los trofeos'],
  ['conectados', 'quién está en línea'],
  ['etiquetas', 'las etiquetas'],
  ['ayuda', 'la página de ayuda'],
  ['moderacion', 'la cola de moderación'],
  ['admin', 'el panel de administración'],
  ['ajustes', 'sus ajustes'],
  ['correo/', 'un enlace de su correo'],
  ['miembros', 'la lista de miembros'],
  ['t/', 'un hilo'],
  ['c/', 'un foro'],
  ['login', 'la página de entrada'],
  ['contrasena/', 'la recuperación de su contraseña'],
  ['register', 'el formulario de registro'],
];

/** Fallback when nothing matches (unknown or wildcard routes). */
export const GENERIC_SECTION = 'el foro';

/** Human label of the section behind a router URL (query string allowed). */
export function sectionLabel(routerUrl: string): string {
  const path = routerUrl.split('?')[0];
  if (path === '' || path === '/') {
    return 'la portada del foro';
  }
  const normalized = path.startsWith('/') ? path.slice(1) : path;
  for (const [prefix, label] of SECTION_LABELS) {
    if (normalized.startsWith(prefix)) {
      return label;
    }
  }
  return GENERIC_SECTION;
}
