import { FormatUtils } from '../core/FormatUtils.js';
import { Plugin } from '../core/Plugin.js';
import { getSelectionFromRoot } from '../core/SelectionUtils.js';

export default class ClearFormat extends Plugin {
  private dialogEl: HTMLElement | null = null;
  private savedRange: Range | null = null;

  getName(): string {
    return 'ClearFormat';
  }

  init(): void {
    this.editor.toolbar.addSeparator();
    this.editor.toolbar.addButton({
      name: 'clear-format',
      title: this.editor.t('toolbar.removeFormat'),
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h9"/><path d="M16.5 3.5l4 4L10 18H6l-3-3L13.5 4.5z"/><path d="M14 7l4 4"/><path d="M18 16l3 3"/><path d="M21 16l-3 3"/></svg>',
      action: () => this.openConfirmDialog()
    });
  }

  destroy(): void {
    this.closeConfirmDialog(false);
  }

  private openConfirmDialog(): void {
    this.savedRange = this.captureCurrentRange();
    if (!this.savedRange) return;

    this.closeConfirmDialog(false);

    const backdrop = document.createElement('div');
    backdrop.className = 'lp-dialog-backdrop lp-clear-format-backdrop';
    backdrop.setAttribute('role', 'presentation');

    const dialog = document.createElement('div');
    dialog.className = 'lp-dialog lp-clear-format-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'lp-clear-format-title');

    const header = document.createElement('div');
    header.className = 'lp-dialog__header lp-clear-format-dialog__header';

    const title = document.createElement('h3');
    title.id = 'lp-clear-format-title';
    title.className = 'lp-clear-format-dialog__title';
    title.textContent = this.editor.t('clearFormat.title');

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'lp-icon-btn lp-clear-format-dialog__close';
    closeBtn.setAttribute('aria-label', this.editor.t('clearFormat.cancel'));
    closeBtn.textContent = '×';

    header.appendChild(title);
    header.appendChild(closeBtn);

    const body = document.createElement('div');
    body.className = 'lp-clear-format-dialog__body';

    const icon = document.createElement('div');
    icon.className = 'lp-clear-format-dialog__icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '⚠';

    const content = document.createElement('div');
    content.className = 'lp-clear-format-dialog__content';

    const message = document.createElement('p');
    message.className = 'lp-clear-format-dialog__message';
    message.textContent = this.editor.t('clearFormat.message');

    const note = document.createElement('p');
    note.className = 'lp-clear-format-dialog__note';

    const noteStrong = document.createElement('strong');
    noteStrong.textContent = this.editor.t('clearFormat.noteLabel');
    note.appendChild(noteStrong);
    note.append(` ${this.editor.t('clearFormat.noteText')}`);

    content.appendChild(message);
    content.appendChild(note);
    body.appendChild(icon);
    body.appendChild(content);

    const footer = document.createElement('div');
    footer.className = 'lp-dialog__footer lp-clear-format-dialog__footer';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'lp-btn lp-clear-format-dialog__cancel';
    cancelBtn.textContent = this.editor.t('clearFormat.cancel');

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'lp-btn lp-btn--danger lp-clear-format-dialog__confirm';
    confirmBtn.textContent = this.editor.t('clearFormat.confirm');

    footer.appendChild(cancelBtn);
    footer.appendChild(confirmBtn);

    dialog.appendChild(header);
    dialog.appendChild(body);
    dialog.appendChild(footer);
    backdrop.appendChild(dialog);

    const onCancel = () => this.closeConfirmDialog(true);
    const onConfirm = () => {
      this.restoreSavedRange();
      FormatUtils.clearFormat(this.editor.root, this.editor.editorArea);
      this.closeConfirmDialog(false);
      this.editor.focus();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onCancel();
    };

    closeBtn.addEventListener('click', onCancel);
    cancelBtn.addEventListener('click', onCancel);
    confirmBtn.addEventListener('click', onConfirm);
    backdrop.addEventListener('mousedown', (event) => {
      if (event.target === backdrop) onCancel();
    });
    backdrop.addEventListener('keydown', onKeyDown);

    this.editor.root.appendChild(backdrop);
    this.dialogEl = backdrop;

    requestAnimationFrame(() => confirmBtn.focus());
  }

  private closeConfirmDialog(restoreSelection: boolean): void {
    if (restoreSelection) this.restoreSavedRange();
    this.dialogEl?.remove();
    this.dialogEl = null;
    this.savedRange = null;
    if (restoreSelection) this.editor.focus();
  }

  private captureCurrentRange(): Range | null {
    const selection = getSelectionFromRoot(this.editor.root);
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (range.collapsed) return null;
    if (!this.editor.editorArea.contains(range.startContainer) || !this.editor.editorArea.contains(range.endContainer)) return null;
    return range.cloneRange();
  }

  private restoreSavedRange(): void {
    if (!this.savedRange) return;
    const selection = getSelectionFromRoot(this.editor.root);
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(this.savedRange.cloneRange());
  }
}
