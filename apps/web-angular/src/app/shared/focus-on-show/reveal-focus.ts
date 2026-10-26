export interface RevealOptions {
  /** `false` para enfocar sin desplazar (la fila vecina de una lista ya está a la vista). */
  readonly scroll?: boolean;
  readonly doc?: Document;
}

/**
 * Lleva el foco a un bloque que acaba de aparecer o al que se ha saltado (la respuesta recién
 * publicada, el mensaje del muro, el destino de un enlace «#post-…») y lo trae a la vista.
 *
 * Sin esto, al publicar el botón se desactiva y el navegador deja el foco en `<body>`: quien usa
 * teclado o lector vuelve al principio de la página y no sabe si su mensaje se publicó
 * (WCAG 2.4.3). El bloque recibe `tabindex="-1"` solo para poder enfocarse: no entra en el orden
 * de Tab y con ratón no muestra contorno (`:focus-visible` no se aplica).
 *
 * @returns el elemento enfocado, o null si no existe todavía.
 */
export function revealAndFocus(id: string, options: RevealOptions = {}): HTMLElement | null {
  const target = (options.doc ?? document).getElementById(id);
  if (!target) {
    return null;
  }
  if (!target.hasAttribute('tabindex')) {
    target.setAttribute('tabindex', '-1');
  }
  target.focus({ preventScroll: true });
  if (options.scroll !== false && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
