import { revealAndFocus, rowNeighbours } from './reveal-focus';

describe('revealAndFocus', () => {
  afterEach(() => { document.body.innerHTML = ''; document.documentElement.classList.remove('calm-mode'); });

  it('enfoca el bloque sin meterlo en el orden de Tab y lo trae a la vista', () => {
    document.body.innerHTML = '<article id="post-7">Hola</article>';
    const article = document.getElementById('post-7')!;
    const scroll = jest.fn();
    article.scrollIntoView = scroll;

    expect(revealAndFocus('post-7')).toBe(article);
    expect(document.activeElement).toBe(article);
    expect(article.getAttribute('tabindex')).toBe('-1');
    expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
  });

  it('respeta un tabindex propio y devuelve null si el bloque no existe', () => {
    document.body.innerHTML = '<div id="x" tabindex="0"></div>';
    revealAndFocus('x');
    expect(document.getElementById('x')!.getAttribute('tabindex')).toBe('0');
    expect(revealAndFocus('nada')).toBeNull();
  });

  it('conserva el orden de Tab de los controles nativos que ya son enfocables', () => {
    document.body.innerHTML = '<button id="button">Revisar</button><input id="radio" type="radio">';
    for (const id of ['button', 'radio']) {
      const control = document.getElementById(id)!;
      revealAndFocus(id, { scroll: false });
      expect(document.activeElement).toBe(control);
      expect(control.getAttribute('tabindex')).toBeNull();
      expect(control.tabIndex).toBe(0);
    }
  });

  it('no anima el desplazamiento en modo calma', () => {
    document.body.innerHTML = '<button id="button">Revisar</button>';
    document.documentElement.classList.add('calm-mode');
    const button = document.getElementById('button')!;
    button.scrollIntoView = jest.fn();
    revealAndFocus('button', { block: 'nearest' });
    expect(button.scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'nearest' });
  });

  it('respeta la preferencia del sistema de movimiento reducido', () => {
    document.body.innerHTML = '<button id="button">Revisar</button>';
    const previous = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true }) });
    try {
      const button = document.getElementById('button')!;
      button.scrollIntoView = jest.fn();
      revealAndFocus('button', { block: 'nearest' });
      expect(button.scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'nearest' });
    } finally {
      if (previous) { Object.defineProperty(window, 'matchMedia', previous); }
      else { Reflect.deleteProperty(window, 'matchMedia'); }
    }
  });

  it('con scroll: false enfoca sin desplazar', () => {
    document.body.innerHTML = '<article id="row-2">Fila</article>';
    const row = document.getElementById('row-2')!;
    const scroll = jest.fn();
    row.scrollIntoView = scroll;
    revealAndFocus('row-2', { scroll: false });
    expect(document.activeElement).toBe(row);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('rowNeighbours: la propia fila, la siguiente y la anterior, en ese orden', () => {
    expect(rowNeighbours(['a', 'b', 'c'], 'b')).toEqual(['b', 'c', 'a']);
    expect(rowNeighbours(['a', 'b', 'c'], 'c')).toEqual(['c', 'b']);
    expect(rowNeighbours(['a'], 'a')).toEqual(['a']);
    expect(rowNeighbours(['a', 'b'], 'z')).toEqual([]);
  });
});
