import { isImeKey } from './ime';

describe('IME keyboard detection', () => {
  it('recognizes composition and IME-handled Enter and Escape with code 229', () => {
    expect(isImeKey(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }))).toBe(true);
    expect(isImeKey(new KeyboardEvent('keydown', { key: 'ArrowDown', isComposing: true }))).toBe(true);
    expect(isImeKey(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229 }))).toBe(true);
    expect(isImeKey(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 229 }))).toBe(true);
  });

  it('does not mistake ordinary action keys or mobile character input for composition', () => {
    expect(isImeKey(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13 }))).toBe(false);
    expect(isImeKey(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27 }))).toBe(false);
    expect(isImeKey(new KeyboardEvent('keydown', { key: 'a', keyCode: 229 }))).toBe(false);
    expect(isImeKey(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40 }))).toBe(false);
  });
});
