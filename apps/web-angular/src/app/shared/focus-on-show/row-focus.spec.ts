import { RowFocus } from './row-focus';

describe('RowFocus', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    document.body.innerHTML = `
      <button id="tab" role="tab" aria-selected="true">Denuncias</button>
      <article id="row-1"><button id="b1">Descartar</button></article>
      <article id="row-2"><button id="b2">Descartar</button></article>`;
  });

  afterEach(() => {
    jest.useRealTimers();
    document.body.innerHTML = '';
  });

  it('enfoca la fila siguiente cuando la fila que tenía el foco desaparece', () => {
    const focus = new RowFocus('[role="tab"][aria-selected="true"]');
    document.getElementById('b1')!.focus();
    focus.remember(['row-1', 'row-2'], 'row-1');
    document.getElementById('row-1')!.remove();
    focus.settle();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('row-2');
    expect(document.getElementById('row-2')!.getAttribute('tabindex')).toBe('-1');
  });

  it('vuelve a la misma fila si sigue pintada (cambio de estado, no borrado)', () => {
    const focus = new RowFocus('[role="tab"]');
    focus.remember(['row-1', 'row-2'], 'row-2');
    focus.settle();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('row-2');
  });

  it('sin vecinas va al respaldo, nunca a <body>', () => {
    const focus = new RowFocus('[role="tab"][aria-selected="true"]');
    focus.remember(['row-1'], 'row-1');
    document.getElementById('row-1')!.remove();
    focus.settle();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('tab');
    expect(document.getElementById('tab')?.getAttribute('tabindex')).toBeNull();
  });

  it('settle() sin remember() no toca el foco, y cada recuerdo se consume una sola vez', () => {
    const focus = new RowFocus('[role="tab"]');
    document.getElementById('b2')!.focus();
    focus.settle();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('b2');
    focus.rememberFallback();
    focus.settle();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('tab');
    document.getElementById('b2')!.focus();
    focus.settle();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('b2');
  });
});
