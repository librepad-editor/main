import { getSelectionFromRoot } from '../core/SelectionUtils.js';
import { FormatUtils } from '../core/FormatUtils.js';
import { escapeHtml } from '../core/DomUtils.js';
import { Plugin } from '../core/Plugin.js';

export default class LinkManager extends Plugin {
  private dialog: HTMLElement | null = null;
  private savedRange: Range | null = null;

  getName(): string {
    return 'LinkManager';
  }

  init(): void {
    this.editor.toolbar.addButton({
      name: 'link',
      title: this.editor.t('toolbar.link', 'Link'),
      icon: this.icon(),
      action: () => this.openDialog()
    });
  }

  private openDialog(): void {
    this.savedRange = this.captureEditorRange();
    const selected = this.savedRange?.toString() || '';

    this.closeDialog(false);
    const dialog = document.createElement('div');
    dialog.className = 'lp-dialog-backdrop';
    dialog.innerHTML = `
      <div class="lp-dialog" role="dialog" aria-modal="true">
        <div class="lp-dialog__header">
          <strong>${this.editor.t('dialogs.linkTitle', 'Insert link')}</strong>
          <button type="button" class="lp-icon-btn" data-role="close" aria-label="${this.editor.t('dialogs.cancel', 'Cancel')}">×</button>
        </div>
        <label class="lp-field">
          <span>${this.editor.t('dialogs.linkText', 'Link text')}</span>
          <input data-role="text" value="${escapeHtml(selected)}" />
        </label>
        <label class="lp-field">
          <span>${this.editor.t('dialogs.linkUrl', 'URL')}</span>
          <input data-role="url" placeholder="${this.editor.t('dialogs.linkUrlPlaceholder', 'https://example.com')}" />
        </label>
        <label class="lp-checkbox-field">
          <input type="checkbox" data-role="new-window" checked />
          <span>${this.editor.t('dialogs.openInNewWindow', 'Open in new window')}</span>
        </label>
        <div class="lp-dialog__footer">
          <button type="button" class="lp-btn" data-role="cancel">${this.editor.t('dialogs.cancel', 'Cancel')}</button>
          <button type="button" class="lp-btn lp-btn--primary" data-role="save">${this.editor.t('dialogs.insert', 'Insert')}</button>
        </div>
      </div>`;

    this.editor.root.appendChild(dialog);
    this.dialog = dialog;

    dialog.querySelector('[data-role="close"]')?.addEventListener('click', () => this.closeDialog());
    dialog.querySelector('[data-role="cancel"]')?.addEventListener('click', () => this.closeDialog());
    dialog.querySelector('[data-role="save"]')?.addEventListener('click', () => this.insertLink());
    dialog.addEventListener('keydown', (event) => {
      const key = (event as KeyboardEvent).key;
      if (key === 'Escape') this.closeDialog();
      if (key === 'Enter' && (event.target as HTMLElement)?.tagName !== 'TEXTAREA') {
        event.preventDefault();
        this.insertLink();
      }
    });

    (dialog.querySelector('[data-role="url"]') as HTMLInputElement | null)?.focus();
  }

  private insertLink(): void {
    if (!this.dialog) return;

    const urlInput = this.dialog.querySelector('[data-role="url"]') as HTMLInputElement;
    const textInput = this.dialog.querySelector('[data-role="text"]') as HTMLInputElement;
    const newWindowInput = this.dialog.querySelector('[data-role="new-window"]') as HTMLInputElement;
    const url = urlInput.value.trim();
    const selectedText = this.savedRange?.toString().trim() || '';
    const text = textInput.value.trim() || selectedText || url;

    if (!url) {
      urlInput.focus();
      return;
    }

    const safeUrl = this.normalizeUrl(url);
    const targetAttrs = newWindowInput.checked ? ' target="_blank" rel="noopener noreferrer"' : '';

    this.restoreEditorRange();
    FormatUtils.insertHtml(
      this.editor.root,
      this.editor.editorArea,
      `<a href="${escapeHtml(safeUrl)}"${targetAttrs}>${escapeHtml(text)}</a>`
    );

    this.closeDialog(false);
    this.editor.focus();
  }

  private captureEditorRange(): Range | null {
    const selection = getSelectionFromRoot(this.editor.root);
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (!this.editor.editorArea.contains(range.startContainer) || !this.editor.editorArea.contains(range.endContainer)) return null;
    return range.cloneRange();
  }

  private restoreEditorRange(): void {
    if (!this.savedRange) return;
    const selection = getSelectionFromRoot(this.editor.root);
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(this.savedRange.cloneRange());
  }

  private normalizeUrl(url: string): string {
    return /^(https?:|mailto:|tel:|#|\/)/i.test(url) ? url : `https://${url}`;
  }

  private closeDialog(clearRange = true): void {
    this.dialog?.remove();
    this.dialog = null;
    if (clearRange) this.savedRange = null;
  }

  private icon(): string {
    return `
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M10.5 13.5l3-3" />
        <path d="M8.8 17.2l-1.1 1.1a4.2 4.2 0 0 1-5.9-5.9l3-3a4.2 4.2 0 0 1 5.9 0" />
        <path d="M13.3 14.6a4.2 4.2 0 0 0 5.9 0l3-3a4.2 4.2 0 0 0-5.9-5.9l-1.1 1.1" />
      </svg>`;
  }

  destroy(): void {
    this.closeDialog();
  }
}
