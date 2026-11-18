import { revealAndFocus, rowNeighbours } from './reveal-focus';

/**
 * Dónde va el foco cuando una acción confirmada quita una fila de una lista (resolver, descartar,
 * levantar, retirar, eliminar) o la vuelve a pintar tras recargar.
 *
 * El botón que tenía el foco desaparece con la fila y el diálogo de confirmación no tiene a dónde
 * devolverlo: el navegador lo deja en `<body>` y quien usa teclado o lector vuelve al principio de
 * la página (WCAG 2.4.3). Se recuerda qué enfocar antes de tocar la lista —la misma fila si sigue
 * (cambio de estado), la siguiente o la anterior— y, cuando la lista ya está pintada, se enfoca eso
 * o, si no queda ninguna, el elemento de respaldo (la pestaña activa, la cabecera de la sección).
 *
 * Uso: `remember(ids, removed)` antes del `set`/recarga y `settle()` justo después del `set` de la
 * señal o en el `next` de la recarga. El anuncio del resultado va aparte, por `FeedbackService`.
 */
export class RowFocus {
  private pending: string[] | null = null;
  private origin: Element | null = null;
  private generation = 0;

  constructor(
    private readonly fallbackSelector: string | (() => string),
    private readonly doc: Document = document,
    private readonly scroll = false,
  ) {}

  /** Antes de quitar o repintar la fila `removed`: guarda sus vecinas en orden de preferencia. */
  remember(ids: readonly string[], removed: string): void {
    this.generation++;
    this.pending = rowNeighbours(ids, removed);
    this.origin = this.doc.activeElement;
  }

  /** No preparar un salto si, durante la petición, la persona ya se fue de la fila. */
  rememberIfWithin(ids: readonly string[], removed: string): boolean {
    const active = this.doc.activeElement;
    const row = this.doc.getElementById(removed);
    if (active && active !== this.doc.body && !row?.contains(active)) { return false; }
    this.remember(ids, removed);
    return true;
  }

  /** Sin fila concreta (cierre en lote, lista vaciada): solo el respaldo. */
  rememberFallback(): void {
    this.generation++;
    this.pending = [];
    this.origin = this.doc.activeElement;
  }

  /** Cancela también cualquier devolución ya programada para el siguiente repintado. */
  cancel(): void { this.generation++; this.pending = null; this.origin = null; }

  /** Cuando la lista está pintada: enfoca la primera vecina presente o el respaldo. Sin efecto si nada se recordó. */
  settle(): void {
    const ids = this.pending;
    if (ids === null) {
      return;
    }
    this.pending = null;
    const generation = this.generation;
    const origin = this.origin;
    this.origin = null;
    const previousFocus = this.doc.activeElement;
    // A reload may take longer than the repaint. Respect a control chosen
    // while the request was in flight, not only one chosen after settle().
    if (previousFocus && previousFocus !== this.doc.body && previousFocus !== origin) { return; }
    setTimeout(() => {
      if (generation !== this.generation) { return; }
      // Do not pull someone back to the queue if they chose another control
      // while Angular was repainting it.
      const active = this.doc.activeElement;
      if (active && active !== this.doc.body && active !== previousFocus) { return; }
      if (ids.some((id) => revealAndFocus(id, { scroll: this.scroll, block: 'nearest', doc: this.doc }) !== null)) {
        return;
      }
      const selector = typeof this.fallbackSelector === 'function' ? this.fallbackSelector() : this.fallbackSelector;
      const fallback = this.doc.querySelector<HTMLElement>(selector);
      if (!fallback) {
        return;
      }
      if (fallback.tabIndex < 0 && !fallback.hasAttribute('tabindex')) {
        fallback.setAttribute('tabindex', '-1');
      }
      fallback.focus({ preventScroll: !this.scroll });
    }, 60);
  }
}
