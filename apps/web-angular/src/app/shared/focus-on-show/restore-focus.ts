/**
 * Devuelve el foco al control que abrió una capa no modal (menú desplegable,
 * campana, cuenta) cuando esa capa se cierra con Escape o al elegir una opción.
 *
 * Los diálogos modales ya lo hacen por `appFocusOnShow`; los menús no tienen
 * directiva y, al desaparecer el elemento enfocado, el navegador deja el foco
 * en `<body>`: la siguiente pulsación de Tab empezaría desde arriba de la
 * página (WCAG 2.4.3, APG «menu button»).
 *
 * Solo actúa si el foco estaba dentro de la capa, en el cuerpo o se perdió:
 * un clic en otro control de la página se queda donde la persona pulsó.
 *
 * @param trigger selector del botón (o lista separada por comas: se enfoca la
 *   primera coincidencia visible, p. ej. el botón de cuenta en escritorio o el
 *   del menú en móvil).
 * @param layer   contenedor de la capa que se cierra, si todavía está en el DOM.
 */
export function restoreFocus(trigger: string, layer: Element | null = null, doc: Document = document): void {
  const active = doc.activeElement;
  const lost = active === null || active === doc.body || !active.isConnected;
  if (!lost && !(layer?.contains(active) ?? false)) {
    return;
  }
  const candidates = Array.from(doc.querySelectorAll<HTMLElement>(trigger));
  const visible = candidates.find((el) => el.getClientRects().length > 0 || el.offsetParent !== null);
  (visible ?? candidates[0])?.focus({ preventScroll: true });
}
