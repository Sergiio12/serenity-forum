import { hasEscapeLayer } from './escape-layer';

describe('hasEscapeLayer', () => {
  let layer: HTMLElement;

  afterEach(() => layer?.remove());

  it('recognizes an open dialog, a menu and a marked popover', () => {
    expect(hasEscapeLayer()).toBe(false);
    layer = document.createElement('div');
    document.body.appendChild(layer);
    for (const role of ['dialog', 'alertdialog', 'menu']) {
      layer.setAttribute('role', role);
      expect(hasEscapeLayer()).toBe(true);
    }
    layer.removeAttribute('role');
    layer.setAttribute('data-escape-layer', 'popover');
    expect(hasEscapeLayer()).toBe(true);
  });

  it('recognizes a lower-priority panel only when requested', () => {
    layer = document.createElement('section');
    layer.setAttribute('data-escape-layer', 'panel');
    document.body.appendChild(layer);
    expect(hasEscapeLayer()).toBe(false);
    expect(hasEscapeLayer(undefined, '[data-escape-layer="panel"]')).toBe(true);
  });

  it('retains the event path when a dialog removes itself before the event reaches document', () => {
    layer = document.createElement('div');
    layer.setAttribute('role', 'dialog');
    const button = document.createElement('button');
    layer.appendChild(button); document.body.appendChild(layer);
    button.addEventListener('keydown', () => layer.remove());
    let seen = false;
    document.addEventListener('keydown', (event) => { seen = hasEscapeLayer(event); }, { once: true });
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(seen).toBe(true);
    expect(hasEscapeLayer()).toBe(false);
  });

  it('respects Escape already handled by another document listener', () => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    event.preventDefault();
    expect(hasEscapeLayer(event)).toBe(true);
  });
});
