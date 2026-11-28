export function cleanPlainTitleText(text: string): string {
  if (!text) return '';
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function htmlToCleanPlainText(html: string): string {
  if (!html) return '';
  if (!/<[a-z][\s\S]*>/i.test(html)) {
    return html.replace(/\r\n/g, '\n').trim();
  }

  let text = html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '');

  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea');
    textarea.innerHTML = text;
    text = textarea.value;
  } else {
    text = text
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
  }

  return text
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeStickyContentToHtml(content: string): string {
  if (!content) return '';
  const trimmed = content.trim();
  if (!trimmed) return '';
  if (/<[a-z][\s\S]*>/i.test(trimmed)) {
    return trimmed;
  }
  return trimmed
    .split(/\r?\n/)
    .map((line) => (line.trim() === '' ? '<br>' : `<div>${escapeHtml(line)}</div>`))
    .join('');
}

const ALLOWED_TAGS = new Set([
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'S',
  'STRIKE',
  'BR',
  'P',
  'DIV',
  'SPAN',
  'UL',
  'OL',
  'LI',
  'H1',
  'H2',
  'H3',
  'H4',
  'BLOCKQUOTE',
  'CODE',
  'PRE',
  'IMG',
]);

function sanitizePastedElement(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeHtml(node.textContent || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();

  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'META' || tag === 'LINK') {
    return '';
  }

  if (tag === 'BR') return '<br>';

  if (tag === 'IMG') {
    const src = el.getAttribute('src') || '';
    if (src.startsWith('data:image/') || src.startsWith('http://') || src.startsWith('https://')) {
      return `<img src="${escapeHtml(src)}" alt="" style="max-width:100%;border-radius:10px;" />`;
    }
    return '';
  }

  const childrenHtml = Array.from(el.childNodes).map(sanitizePastedElement).join('');
  if (!ALLOWED_TAGS.has(tag)) {
    return childrenHtml;
  }

  const lower = tag.toLowerCase();
  if (lower === 'span') {
    const color = el.style?.color;
    const fw = el.style?.fontWeight;
    const styles: string[] = [];
    if (color && /^(#[0-9a-f]{3,8}|rgb\(|rgba\()/i.test(color.trim())) {
      styles.push(`color:${color.trim()}`);
    }
    if (fw === 'bold' || Number(fw) >= 600) {
      styles.push('font-weight:bold');
    }
    return styles.length > 0
      ? `<span style="${styles.join(';')}">${childrenHtml}</span>`
      : childrenHtml;
  }

  return `<${lower}>${childrenHtml}</${lower}>`;
}

export function extractCleanHtmlFromClipboard(
  clipboardData: DataTransfer | null
): { html: string; isInline: boolean } | null {
  if (!clipboardData) return null;

  const rawHtml = clipboardData.getData('text/html');
  const rawText = clipboardData.getData('text/plain');

  if (rawHtml && typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawHtml, 'text/html');
      const sanitized = Array.from(doc.body.childNodes)
        .map(sanitizePastedElement)
        .join('')
        .trim();
      if (sanitized) {
        const isInline = !/<(p|div|ul|ol|li|h[1-4]|blockquote|pre)\b/i.test(sanitized);
        return { html: sanitized, isInline };
      }
    } catch {}
  }

  if (rawText) {
    const lines = rawText.replace(/\r\n/g, '\n').split('\n');
    if (lines.length === 1) {
      return { html: escapeHtml(lines[0]), isInline: true };
    }
    const html = lines
      .map((line) => (line === '' ? '<br>' : `<div>${escapeHtml(line)}</div>`))
      .join('');
    return { html, isInline: false };
  }

  return null;
}

export function insertCleanHtmlAtCursor(
  editorEl: HTMLElement,
  html: string,
  isInline = true
): void {
  if (!editorEl || !html) return;
  editorEl.focus();

  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    editorEl.insertAdjacentHTML('beforeend', html);
    return;
  }

  const range = selection.getRangeAt(0);
  if (!editorEl.contains(range.commonAncestorContainer)) {
    editorEl.insertAdjacentHTML('beforeend', html);
    return;
  }

  range.deleteContents();
  const temp = document.createElement('div');
  temp.innerHTML = html;
  const fragment = document.createDocumentFragment();
  let lastNode: Node | null = null;

  while (temp.firstChild) {
    lastNode = fragment.appendChild(temp.firstChild);
  }

  if (!isInline && lastNode && lastNode.nodeType === Node.TEXT_NODE) {
    const br = document.createElement('br');
    lastNode = fragment.appendChild(br);
  }

  range.insertNode(fragment);

  if (lastNode) {
    const nextRange = document.createRange();
    nextRange.setStartAfter(lastNode);
    nextRange.collapse(true);
    selection.removeAllRanges();
    selection.addRange(nextRange);
  }
}
