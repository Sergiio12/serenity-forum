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

  constructor(
    private readonly fallbackSelector: string,
    private readonly doc: Document = document,
  ) {}

  /** Antes de quitar o repintar la fila `removed`: guarda sus vecinas en orden de preferencia. */
  remember(ids: readonly string[], removed: string): void {
    this.pending = rowNeighbours(ids, removed);
  }

  /** Sin fila concreta (cierre en lote, lista vaciada): solo el respaldo. */
  rememberFallback(): void {
    this.pending = [];
  }

  /** Cuando la lista está pintada: enfoca la primera vecina presente o el respaldo. Sin efecto si nada se recordó. */
  settle(): void {
    const ids = this.pending;
    if (ids === null) {
      return;
    }
    this.pending = null;
    setTimeout(() => {
      if (ids.some((id) => revealAndFocus(id, { scroll: false, doc: this.doc }) !== null)) {
        return;
      }
      const fallback = this.doc.querySelector<HTMLElement>(this.fallbackSelector);
      if (!fallback) {
        return;
      }
      if (fallback.tabIndex < 0 && !fallback.hasAttribute('tabindex')) {
        fallback.setAttribute('tabindex', '-1');
      }
      fallback.focus({ preventScroll: true });
    }, 60);
  }
}
