import { escapeHtml, plainExcerpt, renderRichText } from './rich-text';

describe('renderRichText', () => {
  it('escapes html so user content can never inject markup', () => {
    const html = renderRichText('<script>alert(1)</script>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('renders bold, italic and inline code', () => {
    const html = renderRichText('esto es **importante** y *sutil* con `codigo`');
    expect(html).toContain('<strong>importante</strong>');
    expect(html).toContain('<em>sutil</em>');
    expect(html).toContain('<code>codigo</code>');
  });

  it('wraps quoted lines into a blockquote', () => {
    const html = renderRichText('> cita del foro\nrespuesta normal');
    expect(html).toContain('<blockquote>cita del foro</blockquote>');
    expect(html).toContain('respuesta normal');
  });

  it('links mentions as safe spans', () => {
    const html = renderRichText('hola @paso_a_paso y @EquipoSerenidad');
    expect(html).toContain('<span class="mention">@paso_a_paso</span>');
    expect(html).toContain('<span class="mention">@EquipoSerenidad</span>');
  });

  it('returns an empty string for empty content', () => {
    expect(renderRichText(null)).toBe('');
    expect(renderRichText('')).toBe('');
  });

  it('escapes before styling so markers inside code stay literal', () => {
    expect(escapeHtml('a & b')).toBe('a &amp; b');
  });
});

describe('plainExcerpt', () => {
  it('drops the inline markers instead of showing them raw', () => {
    expect(plainExcerpt('esto es **importante** y *sutil* con `codigo`'))
      .toBe('esto es importante y sutil con codigo');
  });

  it('skips quoted lines and flattens the rest into one line', () => {
    expect(plainExcerpt('> lo que dijo otra persona\n> en dos líneas\nmi respuesta\n\nen dos párrafos'))
      .toBe('mi respuesta en dos párrafos');
  });

  it('a message that is only a quote previews the quote itself', () => {
    expect(plainExcerpt('> solo cito\n> a otra persona')).toBe('solo cito a otra persona');
  });

  it('cuts at a word boundary with an ellipsis', () => {
    const excerpt = plainExcerpt('palabra '.repeat(60), 50);
    expect(excerpt.length).toBeLessThanOrEqual(51);
    expect(excerpt.endsWith('palabra…')).toBe(true);
  });

  it('returns an empty string for empty content', () => {
    expect(plainExcerpt(null)).toBe('');
    expect(plainExcerpt('   ')).toBe('');
  });
});
