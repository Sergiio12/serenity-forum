/**
 * A document-level Escape shortcut must not also close or discard the work
 * underneath a dialog, menu or marked popover. Include the event path because
 * the top layer may already have been removed by its own key handler before
 * the event reaches document.
 */
export function hasEscapeLayer(event?: Event, additional = ''): boolean {
  const selector = ['[role="dialog"]', '[role="alertdialog"]', '[role="menu"]',
    '[data-escape-layer="popover"]', additional].filter(Boolean).join(', ');
  return !!event?.defaultPrevented
    || !!event?.composedPath().some((node) => node instanceof Element && node.matches(selector))
    || !!document.querySelector(selector);
}
