import { getSelectionFromRoot } from '../core/SelectionUtils.js';
import { FormatUtils } from '../core/FormatUtils.js';
import { Plugin } from '../core/Plugin.js';

export default class ListManager extends Plugin {
  getName(): string {
    return 'ListManager';
  }

  init(): void {
    this.editor.toolbar.addSeparator();
    this.editor.toolbar.addButton({
      name: 'ul',
      title: this.editor.t('toolbar.ul', 'Bullet list'),
      icon: this.icon('ul'),
      action: () => this.wrapList('ul')
    });
    this.editor.toolbar.addButton({
      name: 'ol',
      title: this.editor.t('toolbar.ol', 'Numbered list'),
      icon: this.icon('ol'),
      action: () => this.wrapList('ol')
    });
  }

  private wrapList(type: 'ul' | 'ol'): void {
    const selection = getSelectionFromRoot(this.editor.root);
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (!this.editor.editorArea.contains(range.commonAncestorContainer)) return;

    const text = range.toString().trim();
    if (!text) return;

    const list = document.createElement(type);
    text.split(/\n+/).map((line: string) => line.trim()).filter(Boolean).forEach((line: string) => {
      const li = document.createElement('li');
      li.textContent = line;
      list.appendChild(li);
    });

    range.deleteContents();
    range.insertNode(list);
    selection.removeAllRanges();
    const next = document.createRange();
    next.selectNodeContents(list);
    selection.addRange(next);
    this.editor.emitEditorInput();
  }

  private icon(type: 'ul' | 'ol'): string {
    if (type === 'ul') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 6h11"/><path d="M10 12h11"/><path d="M10 18h11"/><path d="M4 5h1v4"/><path d="M4 9h2"/><path d="M4 11h2l-2 3h2"/><path d="M4 17h1.5a1.5 1.5 0 0 1 0 3H4"/></svg>';
  }
}
