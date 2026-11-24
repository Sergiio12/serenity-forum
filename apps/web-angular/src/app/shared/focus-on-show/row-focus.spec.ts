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

  it('puede traer un control a la vista sin quitarlo del orden de Tab', () => {
    const button = document.getElementById('b2')!;
    button.scrollIntoView = jest.fn();
    const focus = new RowFocus('[role="tab"]', document, true);
    focus.remember(['b2'], 'b2');
    focus.settle();
    jest.advanceTimersByTime(100);
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('tabindex')).toBeNull();
    expect(button.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'nearest' });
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

  it('elige el respaldo de la sección que sigue visible después de la recarga', () => {
    let selector = '#tab';
    const focus = new RowFocus(() => selector);
    focus.rememberFallback();
    focus.settle();
    selector = '#b2';
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('b2');
  });

  it('no recuerda una fila si el foco ya está en otro control, y permite cancelar un recuerdo', () => {
    const focus = new RowFocus('[role="tab"]');
    document.getElementById('tab')!.focus();
    expect(focus.rememberIfWithin(['row-1', 'row-2'], 'row-1')).toBe(false);
    focus.settle();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('tab');
    document.getElementById('b1')!.focus();
    expect(focus.rememberIfWithin(['row-1', 'row-2'], 'row-1')).toBe(true);
    focus.cancel();
    focus.settle();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('b1');
  });

  it('cancelar una navegación invalida incluso el foco ya programado', () => {
    const focus = new RowFocus('[role="tab"]');
    document.getElementById('b1')!.focus();
    focus.remember(['row-1', 'row-2'], 'row-1');
    document.getElementById('row-1')!.remove();
    focus.settle();
    focus.cancel();
    jest.advanceTimersByTime(100);
    expect(document.activeElement).toBe(document.body);
  });

  it('un recuerdo nuevo sustituye una devolución ya programada', () => {
    const focus = new RowFocus('[role="tab"]');
    focus.remember(['row-1', 'row-2'], 'row-1');
    focus.settle();
    focus.rememberFallback();
    focus.settle();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('tab');
  });

  it('no roba el foco si la persona se mueve antes de que termine el repintado', () => {
    const focus = new RowFocus('[role="tab"]');
    document.getElementById('b1')!.focus();
    focus.remember(['row-1', 'row-2'], 'row-1');
    document.getElementById('row-1')!.remove();
    focus.settle();
    document.getElementById('b2')!.focus();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('b2');
  });

  it('tampoco roba el foco si se cambió de control mientras la recarga estaba pendiente', () => {
    const focus = new RowFocus('[role="tab"]');
    document.getElementById('b1')!.focus();
    focus.remember(['row-1', 'row-2'], 'row-1');
    document.getElementById('row-1')!.remove();
    document.getElementById('b2')!.focus();
    focus.settle();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('b2');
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
