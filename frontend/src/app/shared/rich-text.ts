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
    .replace(/@([A-Za-z0-9_]{2,20})/g, '<span class="mention">@$1</span>');
  return withQuotes(html);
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
