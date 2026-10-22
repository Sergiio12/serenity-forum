import { revealAndFocus } from './reveal-focus';

describe('revealAndFocus', () => {
  afterEach(() => { document.body.innerHTML = ''; });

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
});
