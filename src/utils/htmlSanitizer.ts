const ALLOWED_TAGS = new Set(['STRONG', 'B', 'EM', 'I', 'U', 'A', 'SPAN', 'BR']);

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeHtml(node.textContent || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();
  const childrenHtml = Array.from(el.childNodes).map(sanitizeNode).join('');

  if (!ALLOWED_TAGS.has(tag)) {
    // Unwrap disallowed tags (div, p, font, etc.) while preserving content
    if ((tag === 'DIV' || tag === 'P') && childrenHtml.trim().length > 0) {
      return childrenHtml;
    }
    return childrenHtml;
  }

  if (tag === 'BR') {
    return '<br />';
  }

  if (tag === 'B' || tag === 'STRONG') {
    return childrenHtml ? `<strong>${childrenHtml}</strong>` : '';
  }

  if (tag === 'I' || tag === 'EM') {
    return childrenHtml ? `<em>${childrenHtml}</em>` : '';
  }

  if (tag === 'U') {
    return childrenHtml ? `<u>${childrenHtml}</u>` : '';
  }

  if (tag === 'A') {
    const rawHref = (el.getAttribute('href') || '').trim();
    const safeHref =
      rawHref.startsWith('http://') ||
      rawHref.startsWith('https://') ||
      rawHref.startsWith('mailto:')
        ? escapeHtml(rawHref)
        : '#';
    return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${childrenHtml}</a>`;
  }

  if (tag === 'SPAN') {
    const cls = el.getAttribute('class') || '';
    if (cls.includes('hl')) {
      return childrenHtml ? `<span class="hl">${childrenHtml}</span>` : '';
    }
    // Check if pasted span carried bold font-weight
    const weight = el.style?.fontWeight;
    if (weight === 'bold' || weight === '600' || weight === '700' || Number(weight) >= 600) {
      return childrenHtml ? `<strong>${childrenHtml}</strong>` : '';
    }
    return childrenHtml;
  }

  return childrenHtml;
}

/**
 * Sanitizes rich-text HTML strictly allowing strong/em/u/a/span.hl/br.
 */
export function sanitizeResumeHtml(raw: string): string {
  if (!raw) return '';
  if (typeof document === 'undefined') {
    return raw;
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${raw}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';
  return Array.from(root.childNodes).map(sanitizeNode).join('').trim();
}

/**
 * Strips HTML tags to produce plain text preview.
 */
export function stripHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function nodeToMarkdownInline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent || '';
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();
  const inner = Array.from(el.childNodes).map(nodeToMarkdownInline).join('');

  if (tag === 'BR') return '\n';
  if (tag === 'STRONG' || tag === 'B') return inner ? `**${inner}**` : '';
  if (tag === 'EM' || tag === 'I') return inner ? `*${inner}*` : '';
  if (tag === 'U') return inner ? `<u>${inner}</u>` : '';
  if (tag === 'A') {
    const href = (el.getAttribute('href') || '').trim();
    if (
      href.startsWith('http://') ||
      href.startsWith('https://') ||
      href.startsWith('mailto:')
    ) {
      return `[${inner || href}](${href})`;
    }
    return inner;
  }
  if (tag === 'SPAN') {
    const cls = el.getAttribute('class') || '';
    if (cls.includes('hl')) {
      return inner ? `==${inner}==` : '';
    }
    const weight = el.style?.fontWeight;
    if (weight === 'bold' || weight === '600' || weight === '700' || Number(weight) >= 600) {
      return inner ? `**${inner}**` : '';
    }
    return inner;
  }
  if (tag === 'MARK') {
    return inner;
  }
  return inner;
}

/**
 * Losslessly converts sanitized resume HTML back to inline Markdown:
 * <strong> -> **text**, <em> -> *text*, <span class="hl"> -> ==text==, <a> -> [text](url).
 */
export function htmlToMarkdownInline(html: string): string {
  if (!html) return '';
  if (typeof document === 'undefined') {
    return stripHtml(html);
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';
  return Array.from(root.childNodes).map(nodeToMarkdownInline).join('').trim();
}

/**
 * Converts inline Markdown (**bold**, *italic*, ==highlight==, [text](url), <u>underline</u>)
 * into sanitized resume HTML.
 */
export function markdownInlineToHtml(text: string): string {
  if (!text) return '';
  // Preserve explicit <u>...</u> markers safely before escaping
  const underlineTokens: string[] = [];
  const withPlaceholder = text.replace(/<u>([\s\S]*?)<\/u>/gi, (_m, inner: string) => {
    const idx = underlineTokens.length;
    underlineTokens.push(inner);
    return `@@UNDERLINE_${idx}@@`;
  });

  let html = escapeHtml(withPlaceholder);

  // Links: [label](https://... | http://... | mailto:...)
  html = html.replace(
    /\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  // Highlight: ==text==
  html = html.replace(/==(.+?)==/g, '<span class="hl">$1</span>');
  // Bold: **text** or __text__
  html = html
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<strong>$1</strong>');
  // Italic: *text* (single asterisk)
  html = html.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
  // Line breaks
  html = html.replace(/\r?\n/g, '<br />');

  // Restore underline placeholders
  if (underlineTokens.length > 0) {
    html = html.replace(/@@UNDERLINE_(\d+)@@/g, (_m, idxStr: string) => {
      const innerRaw = underlineTokens[Number(idxStr)] || '';
      return `<u>${markdownInlineToHtml(innerRaw)}</u>`;
    });
  }

  return sanitizeResumeHtml(html);
}
