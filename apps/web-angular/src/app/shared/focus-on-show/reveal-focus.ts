export interface RevealOptions {
  /** `false` para enfocar sin desplazar (la fila vecina de una lista ya está a la vista). */
  readonly scroll?: boolean;
  /** Alineación del desplazamiento; por defecto centra el bloque. */
  readonly block?: ScrollLogicalPosition;
  readonly doc?: Document;
}

/**
 * Lleva el foco a un bloque que acaba de aparecer o al que se ha saltado (la respuesta recién
 * publicada, el mensaje del muro, el destino de un enlace «#post-…») y lo trae a la vista.
 *
 * Sin esto, al publicar el botón se desactiva y el navegador deja el foco en `<body>`: quien usa
 * teclado o lector vuelve al principio de la página y no sabe si su mensaje se publicó
 * (WCAG 2.4.3). Un bloque no enfocable recibe `tabindex="-1"` para poder enfocarse sin entrar en
 * el orden de Tab; los controles nativos conservan su posición y su contorno de foco.
 *
 * @returns el elemento enfocado, o null si no existe todavía.
 */
export function revealAndFocus(id: string, options: RevealOptions = {}): HTMLElement | null {
  const doc = options.doc ?? document;
  const target = doc.getElementById(id);
  if (!target) {
    return null;
  }
  if (!target.hasAttribute('tabindex') && target.tabIndex < 0) {
    target.setAttribute('tabindex', '-1');
  }
  target.focus({ preventScroll: true });
  if (options.scroll !== false && typeof target.scrollIntoView === 'function') {
    const reduce = doc.documentElement.classList.contains('calm-mode')
      || doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: options.block ?? 'center' });
  }
  return target;
}

/**
 * Qué enfocar cuando una fila sale de una lista: la propia fila si sigue (un cambio de estado),
 * la siguiente, o la anterior. Vacío si la fila no estaba en la lista.
 */
export function rowNeighbours(ids: readonly string[], removed: string): string[] {
  const index = ids.indexOf(removed);
  if (index < 0) {
    return [];
  }
  return [removed, ids[index + 1], ids[index - 1]].filter((id): id is string => id !== undefined);
}
