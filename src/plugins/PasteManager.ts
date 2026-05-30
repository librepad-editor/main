import { FormatUtils } from '../core/FormatUtils.js';
import { Plugin } from '../core/Plugin.js';

const ALLOWED_TAGS = new Set([
  'p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'ul', 'ol', 'li',
  'h1', 'h2', 'h3', 'h4', 'blockquote', 'a', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td'
]);

const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ['href', 'target', 'rel'],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan']
};

export default class PasteManager extends Plugin {
  private unsubscribe: (() => void) | null = null;

  getName(): string {
    return 'PasteManager';
  }

  init(): void {
    this.unsubscribe = this.editor.eventBus.on<ClipboardEvent>('editor:paste', (event) => this.handlePaste(event));
  }

  private handlePaste(event: ClipboardEvent): void {
    const html = event.clipboardData?.getData('text/html') || '';
    const text = event.clipboardData?.getData('text/plain') || '';

    if (!html && !text) return;

    event.preventDefault();
    const cleaned = html ? this.cleanHtml(html) : this.textToHtml(text);
    FormatUtils.insertHtml(this.editor.root, this.editor.editorArea, cleaned);
    this.editor.eventBus.emit('notify', this.editor.t('paste.cleaned', 'Word formatting cleaned'));
  }

  private cleanHtml(html: string): string {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    doc.querySelectorAll('style,script,meta,link,xml,o\\:p').forEach((node) => node.remove());
    this.walk(doc.body);

    let result = doc.body.innerHTML;
    result = result
      .replace(/<!--([\s\S]*?)-->/g, '')
      .replace(/<\/?span[^>]*>/gi, '')
      .replace(/\s*mso-[^:]+:[^;"']+;?/gi, '')
      .replace(/class="Mso[^"']*"/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    return result;
  }

  private walk(root: HTMLElement): void {
    [...root.children].forEach((child) => {
      const el = child as HTMLElement;
      this.walk(el);

      const tag = el.tagName.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        this.unwrap(el);
        return;
      }

      [...el.attributes].forEach((attr) => {
        const allowed = ALLOWED_ATTRS[tag]?.includes(attr.name.toLowerCase());
        if (!allowed) el.removeAttribute(attr.name);
      });

      if (tag === 'a') {
        const href = el.getAttribute('href') || '';
        if (!/^(https?:|mailto:|tel:|#)/i.test(href)) el.removeAttribute('href');
        else {
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener noreferrer');
        }
      }
    });
  }

  private unwrap(el: HTMLElement): void {
    const parent = el.parentNode;
    if (!parent) return;
    while (el.firstChild) parent.insertBefore(el.firstChild, el);
    parent.removeChild(el);
  }

  private textToHtml(text: string): string {
    return text
      .split(/\n{2,}/)
      .map((paragraph) => `<p>${paragraph.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</p>`)
      .join('');
  }

  destroy(): void {
    this.unsubscribe?.();
  }
}
