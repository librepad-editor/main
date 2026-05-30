import { Plugin } from '../core/Plugin.js';

export default class SourceCode extends Plugin {
  private dialog: HTMLElement | null = null;

  getName(): string {
    return 'SourceCode';
  }

  init(): void {
    this.editor.toolbar.addButton({
      name: 'source-code',
      title: this.editor.t('toolbar.code', 'Source code'),
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 9l-4 3 4 3"/><path d="M16 9l4 3-4 3"/><path d="M14 5l-4 14"/></svg>',
      action: () => this.openDialog()
    });
  }

  private openDialog(): void {
    this.closeDialog();
    const dialog = document.createElement('div');
    dialog.className = 'lp-dialog-backdrop';
    dialog.innerHTML = `
      <div class="lp-dialog lp-dialog--wide" role="dialog" aria-modal="true">
        <div class="lp-dialog__header">
          <strong>${this.editor.t('toolbar.code', 'Source code')}</strong>
          <button type="button" class="lp-icon-btn" data-role="close">×</button>
        </div>
        <textarea class="lp-source-textarea" spellcheck="false"></textarea>
        <div class="lp-dialog__footer">
          <button type="button" class="lp-btn" data-role="cancel">${this.editor.t('dialogs.cancel', 'Cancel')}</button>
          <button type="button" class="lp-btn lp-btn--primary" data-role="save">${this.editor.t('dialogs.save', 'Save')}</button>
        </div>
      </div>`;
    this.editor.root.appendChild(dialog);
    this.dialog = dialog;
    const textarea = dialog.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = this.editor.getContent();
    dialog.querySelector('[data-role="close"]')?.addEventListener('click', () => this.closeDialog());
    dialog.querySelector('[data-role="cancel"]')?.addEventListener('click', () => this.closeDialog());
    dialog.querySelector('[data-role="save"]')?.addEventListener('click', () => {
      this.editor.setContent(textarea.value);
      this.closeDialog();
    });
    textarea.focus();
  }

  private closeDialog(): void {
    this.dialog?.remove();
    this.dialog = null;
  }

  destroy(): void {
    this.closeDialog();
  }
}
