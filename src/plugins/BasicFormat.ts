import { FormatUtils } from '../core/FormatUtils.js';
import { getSelectionFromRoot } from '../core/SelectionUtils.js';
import { Plugin } from '../core/Plugin.js';

export default class BasicFormat extends Plugin {
  getName(): string {
    return 'BasicFormat';
  }

  init(): void {
    const toolbar = this.editor.toolbar;

    toolbar.addButton({
      name: 'undo',
      title: this.editor.t('toolbar.undo', 'Undo'),
      icon: this.strokeIcon('<path d="M9 14l-4-4 4-4"/><path d="M5 10h9a5 5 0 0 1 5 5v1"/>'),
      action: () => this.editor.history.undo()
    });

    toolbar.addButton({
      name: 'redo',
      title: this.editor.t('toolbar.redo', 'Redo'),
      icon: this.strokeIcon('<path d="M15 14l4-4-4-4"/><path d="M19 10h-9a5 5 0 0 0-5 5v1"/>'),
      action: () => this.editor.history.redo()
    });

    toolbar.addSeparator();

    const inlineButtons: Array<[string, string, string]> = [
      ['bold', 'strong', '<strong>B</strong>'],
      ['italic', 'em', '<em>I</em>'],
      ['underline', 'u', '<u>U</u>'],
      ['strike', 's', '<s>S</s>']
    ];

    inlineButtons.forEach(([name, tag, icon]) => {
      toolbar.addButton({
        name,
        title: this.editor.t(`toolbar.${name}`, name),
        icon,
        action: () => {
          FormatUtils.toggleInlineStyle(this.editor.root, this.editor.editorArea, tag);
          this.editor.focus();
        }
      });
    });

    toolbar.addSeparator();

    toolbar.addSelect({
      name: 'block',
      title: this.editor.t('toolbar.blockStyle', 'Block style'),
      options: [
        { value: '', text: this.editor.t('toolbar.blockStyleShort', '¶') },
        { value: 'p', text: this.editor.t('headers.p', 'Paragraph') },
        { value: 'h1', text: this.editor.t('headers.h1', 'Heading 1') },
        { value: 'h2', text: this.editor.t('headers.h2', 'Heading 2') },
        { value: 'h3', text: this.editor.t('headers.h3', 'Heading 3') },
        { value: 'h4', text: this.editor.t('headers.h4', 'Heading 4') },
        { value: 'h5', text: this.editor.t('headers.h5', 'Heading 5') }
      ],
      onChange: (value) => {
        FormatUtils.formatBlock(this.editor.root, this.editor.editorArea, value);
        this.editor.focus();
      }
    });

    toolbar.addSelect({
      name: 'font-family',
      title: this.editor.t('toolbar.fontFamily', 'Font'),
      options: [
        { value: '', text: this.editor.t('toolbar.fontFamily', 'Font') },
        { value: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', text: this.editor.t('fonts.system', 'System') },
        { value: 'Arial, Helvetica, sans-serif', text: 'Arial' },
        { value: 'Georgia, "Times New Roman", serif', text: 'Georgia' },
        { value: '"Times New Roman", Times, serif', text: 'Times New Roman' },
        { value: 'Verdana, Geneva, sans-serif', text: 'Verdana' },
        { value: 'Tahoma, Geneva, sans-serif', text: 'Tahoma' },
        { value: '"Trebuchet MS", Helvetica, sans-serif', text: 'Trebuchet MS' },
        { value: '"Courier New", Courier, monospace', text: 'Courier New' }
      ],
      onChange: (value) => {
        FormatUtils.setInlineStyle(this.editor.root, this.editor.editorArea, { fontFamily: value });
        this.editor.focus();
      }
    });

    toolbar.addSelect({
      name: 'font-size',
      title: this.editor.t('toolbar.fontSize', 'Size'),
      options: [
        { value: '', text: this.editor.t('toolbar.fontSize', 'Size') },
        { value: '12px', text: '12' },
        { value: '14px', text: '14' },
        { value: '16px', text: '16' },
        { value: '18px', text: '18' },
        { value: '20px', text: '20' },
        { value: '24px', text: '24' },
        { value: '28px', text: '28' },
        { value: '32px', text: '32' },
        { value: '40px', text: '40' },
        { value: '48px', text: '48' }
      ],
      onChange: (value) => {
        FormatUtils.setInlineStyle(this.editor.root, this.editor.editorArea, { fontSize: value });
        this.editor.focus();
      }
    });
  }

  onSelectionChange(): void {
    this.editor.toolbar.setActive('bold', FormatUtilsState('strong', this.editor.root));
    this.editor.toolbar.setActive('italic', FormatUtilsState('em', this.editor.root));
    this.editor.toolbar.setActive('underline', FormatUtilsState('u', this.editor.root));
    this.editor.toolbar.setActive('strike', FormatUtilsState('s', this.editor.root));
  }

  private strokeIcon(content: string): string {
    return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;
  }
}

function FormatUtilsState(tag: string, root: Document | ShadowRoot): boolean {
  const selection = getSelectionFromRoot(root);
  if (!selection || selection.rangeCount === 0) return false;
  let node: Node | null = selection.getRangeAt(0).startContainer;
  if (!node) return false;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  while (node && node.nodeType === Node.ELEMENT_NODE) {
    const el = node as HTMLElement;
    if (el.tagName.toLowerCase() === tag) return true;
    node = el.parentElement;
  }
  return false;
}
