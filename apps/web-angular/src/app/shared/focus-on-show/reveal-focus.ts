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
export function revealAndFocus(id: string, doc: Document = document): HTMLElement | null {
  const target = doc.getElementById(id);
  if (!target) {
    return null;
  }
  if (!target.hasAttribute('tabindex')) {
    target.setAttribute('tabindex', '-1');
  }
  target.focus({ preventScroll: true });
  if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  return target;
}
