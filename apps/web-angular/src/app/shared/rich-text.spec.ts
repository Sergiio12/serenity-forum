import { escapeHtml, excerptAround, highlightTerms, mentionNavigation, plainExcerpt, renderRichText } from './rich-text';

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

  it('links mentions to the member profile', () => {
    const html = renderRichText('hola @paso_a_paso y @EquipoSerenidad');
    expect(html).toContain('<a class="mention" href="/miembros/paso_a_paso">@paso_a_paso</a>');
    expect(html).toContain('<a class="mention" href="/miembros/EquipoSerenidad">@EquipoSerenidad</a>');
  });

  it('does not turn the domain of an e-mail address into a mention', () => {
    const html = renderRichText('escribe a ayuda@serenity.local o a @admin');
    expect(html).not.toContain('href="/miembros/serenity"');
    expect(html).toContain('<a class="mention" href="/miembros/admin">@admin</a>');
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

describe('mentionNavigation', () => {
  const clickOn = (html: string, init: MouseEventInit = {}): MouseEvent => {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.appendChild(host);
    const target = host.querySelector('strong') ?? host.querySelector('a, span') ?? host;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
    target.dispatchEvent(event);
    host.remove();
    return event;
  };

  it('resolves a plain left click on a mention to the profile route', () => {
    expect(mentionNavigation(clickOn('<a class="mention" href="/miembros/ana">@ana</a>'))).toBe('/miembros/ana');
  });

  it('also works when the click lands on a child of the anchor', () => {
    expect(mentionNavigation(clickOn('<a class="mention" href="/miembros/ana"><strong>@ana</strong></a>')))
      .toBe('/miembros/ana');
  });

  it('leaves modified clicks and other links to the browser', () => {
    expect(mentionNavigation(clickOn('<a class="mention" href="/miembros/ana">@ana</a>', { ctrlKey: true }))).toBeNull();
    expect(mentionNavigation(clickOn('<a class="mention" href="/miembros/ana">@ana</a>', { button: 1 }))).toBeNull();
    expect(mentionNavigation(clickOn('<a href="/miembros/ana">perfil</a>'))).toBeNull();
    expect(mentionNavigation(clickOn('<a class="mention" href="https://evil.example/">@x</a>'))).toBeNull();
    expect(mentionNavigation(clickOn('<span>texto</span>'))).toBeNull();
  });
});

describe('highlightTerms', () => {
  it('marks every searched word, ignoring case, after escaping the text', () => {
    expect(highlightTerms('Semana difícil <b>', 'semana')).toBe('<mark>Semana</mark> difícil &lt;b&gt;');
    expect(highlightTerms('café y sueño', 'sueño café')).toBe('<mark>café</mark> y <mark>sueño</mark>');
  });

  it('treats the query as literal text and skips one-letter words', () => {
    expect(highlightTerms('a+b (c)', 'a+b (c)')).toBe('<mark>a+b</mark> <mark>(c)</mark>');
    expect(highlightTerms('la casa', 'a la')).toBe('<mark>la</mark> casa');
    expect(highlightTerms('texto', '')).toBe('texto');
  });
});

describe('excerptAround', () => {
  const long = 'Empieza con una introducción larga que no dice nada del tema. '.repeat(6)
    + 'Aquí aparece la palabra melatonina y sigue el texto un buen rato más para completar.';

  it('keeps the normal opening when the match is early or there is no match', () => {
    expect(excerptAround('corto con melatonina', 'melatonina')).toBe('corto con melatonina');
    expect(excerptAround(long, 'introducción')).toBe(plainExcerpt(long));
    expect(excerptAround(long, 'ausente')).toBe(plainExcerpt(long));
  });

  it('opens shortly before a late match, at a word boundary, with a leading ellipsis', () => {
    const excerpt = excerptAround(long, 'melatonina', 120);
    expect(excerpt.startsWith('…')).toBe(true);
    expect(excerpt).toContain('melatonina');
    expect(excerpt.indexOf('melatonina')).toBeLessThan(40);
    expect(excerpt.length).toBeLessThanOrEqual(122);
  });
});
