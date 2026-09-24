/**
 * Tiny, safe rich-text renderer for user written content, in the spirit of
 * the XenForo/BBCode editor: bold, italic, inline code, quotes and
 * {@code @mentions}. Everything is HTML-escaped first, so the output is
 * safe to bind with {@code [innerHTML]}.
 */
const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

export function renderRichText(raw: string | null | undefined): string {
  if (!raw) {
    return '';
  }
  const escaped = escapeHtml(raw);
  const html = escaped
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{2,20})\b/g, '$1<a class="mention" href="/miembros/$2">@$2</a>');
  return withQuotes(html);
}

/**
 * In-app destination of a click inside rendered rich text, or `null` when
 * the click was not on a mention (or asked for a new tab / window with a
 * modifier or the middle button). Mentions are plain anchors because the
 * HTML is bound with `[innerHTML]`, so the router has to take over the
 * click to keep the navigation inside the SPA; the root component does it
 * once for every page.
 */
export function mentionNavigation(event: MouseEvent): string | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return null;
  }
  const target = event.target instanceof Element ? event.target.closest('a.mention') : null;
  const href = target?.getAttribute('href') ?? '';
  return href.startsWith('/miembros/') ? href : null;
}

/**
 * Wraps consecutive `>` lines into a blockquote.
 */
function withQuotes(html: string): string {
  const lines = html.split('\n');
  const output: string[] = [];
  let quote: string[] = [];
  const flush = (): void => {
    if (quote.length > 0) {
      output.push('<blockquote>' + quote.join('<br>') + '</blockquote>');
      quote = [];
    }
  };
  for (const line of lines) {
    const quoted = line.match(/^&gt;\s?(.*)$/);
    if (quoted) {
      quote.push(quoted[1]);
    } else {
      flush();
      output.push(line);
    }
  }
  flush();
  return output.join('<br>');
}

/**
 * One-line plain-text preview of a message for listings (feed, search):
 * the inline markers are dropped instead of shown raw (`**`, `*`, `` ` ``),
 * quoted lines are skipped —a preview of someone else's quote says nothing
 * about the reply—, whitespace is collapsed and the text is cut at a word
 * boundary with an ellipsis. Returns plain text: bind it with interpolation,
 * never with `[innerHTML]`.
 */
export function plainExcerpt(raw: string | null | undefined, maxLength = 200): string {
  if (!raw) {
    return '';
  }
  const ownLines = raw.split('\n').filter((line) => !/^>\s?/.test(line));
  // A message that is only a quote still gets a preview: the quote itself.
  const source = (ownLines.join(' ').trim() ? ownLines : raw.split('\n').map((line) => line.replace(/^>\s?/, '')))
    .join(' ');
  const flat = source
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (flat.length <= maxLength) {
    return flat;
  }
  const cut = flat.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
}

/** Escapes a string so it can be embedded literally inside a RegExp. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The words of a search query worth highlighting: two or more characters,
 * de-duplicated, longest first so «cafés» wins over «café» when both are
 * typed. Accents are compared as written; the API matches them the same way.
 */
function searchTerms(query: string | null | undefined): string[] {
  const words = (query ?? '').split(/\s+/).map((word) => word.trim()).filter((word) => word.length >= 2);
  return [...new Set(words.map((word) => word.toLocaleLowerCase()))].sort((a, b) => b.length - a.length);
}

/**
 * Plain text with the query words wrapped in `<mark>`, HTML-escaped first so
 * the result is safe to bind with `[innerHTML]`. Without a usable query it
 * returns the escaped text untouched.
 */
export function highlightTerms(text: string | null | undefined, query: string | null | undefined): string {
  const escaped = escapeHtml(text ?? '');
  const terms = searchTerms(query);
  if (!escaped || terms.length === 0) {
    return escaped;
  }
  const pattern = new RegExp('(' + terms.map((term) => escapeRegExp(escapeHtml(term))).join('|') + ')', 'gi');
  return escaped.replace(pattern, '<mark>$1</mark>');
}

/**
 * Like {@link plainExcerpt} but, when the query appears past the first
 * window, the excerpt opens shortly before the first match so the reader
 * sees why the message turned up instead of an unrelated opening line.
 */
export function excerptAround(raw: string | null | undefined, query: string | null | undefined, maxLength = 200): string {
  const flat = plainExcerpt(raw, Number.MAX_SAFE_INTEGER);
  if (flat.length <= maxLength) {
    return flat;
  }
  const lower = flat.toLocaleLowerCase();
  const positions = searchTerms(query).map((term) => lower.indexOf(term)).filter((index) => index >= 0);
  const first = positions.length > 0 ? Math.min(...positions) : -1;
  if (first < maxLength / 2) {
    return plainExcerpt(flat, maxLength);
  }
  const lead = Math.floor(maxLength / 4);
  const startGuess = Math.max(0, first - lead);
  const boundary = flat.lastIndexOf(' ', startGuess);
  const start = boundary > 0 ? boundary + 1 : startGuess;
  return '…' + plainExcerpt(flat.slice(start), maxLength);
}
