/**
 * Leave candidate keys to the IME. Safari can deliver compositionend before
 * the confirming Enter keydown, with isComposing already false and code 229.
 * Include Escape too, because it may cancel a candidate rather than our UI.
 * Scope the deprecated fallback to those action keys: mobile keyboards may
 * also report 229 for ordinary character input.
 */
export function isImeKey(event: KeyboardEvent): boolean {
  return event.isComposing || ((event.key === 'Enter' || event.key === 'Escape') && event.keyCode === 229);
}
