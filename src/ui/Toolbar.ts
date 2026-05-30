import type LibrePad from '../core/LibrePad.js';
import type { ToolbarButton, ToolbarSelect } from '../core/Types.js';
import { getSelectionFromRoot } from '../core/SelectionUtils.js';

export class Toolbar {
  public element: HTMLElement;
  private editor: LibrePad;
  private groups: HTMLElement[] = [];

  constructor(editor: LibrePad) {
    this.editor = editor;
    this.element = document.createElement('div');
    this.element.className = 'lp-toolbar toolbar';
    this.addGroup();
  }

  addGroup(): HTMLElement {
    const group = document.createElement('div');
    group.className = 'lp-toolbar-group toolbar-group';
    this.element.appendChild(group);
    this.groups.push(group);
    this.editor.syncToolbarMetrics();
    return group;
  }

  addSeparator(): void {
    this.addGroup();
  }

  addButton(btn: ToolbarButton): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lp-tool-btn tool-btn';
    button.innerHTML = btn.icon;
    button.title = btn.title || '';
    button.setAttribute('aria-label', btn.title || btn.name);
    button.dataset.command = btn.name;

    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', (event) => {
      event.preventDefault();
      btn.action();
      this.editor.syncToolbarMetrics();
    });

    this.getCurrentGroup().appendChild(button);
    this.editor.syncToolbarMetrics();
    return button;
  }

  addSelect(select: ToolbarSelect): HTMLSelectElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'lp-select-wrapper';

    const selectEl = document.createElement('select');
    selectEl.className = 'lp-select';
    selectEl.dataset.command = select.name;
    selectEl.title = select.title || '';
    selectEl.setAttribute('aria-label', select.title || select.name);

    let savedRange: Range | null = null;

    const captureEditorRange = (): void => {
      const selection = getSelectionFromRoot(this.editor.root);
      if (!selection || selection.rangeCount === 0) return;

      const range = selection.getRangeAt(0);
      if (
        this.editor.editorArea.contains(range.startContainer) &&
        this.editor.editorArea.contains(range.endContainer)
      ) {
        savedRange = range.cloneRange();
      }
    };

    const restoreEditorRange = (): void => {
      if (!savedRange) return;
      const selection = getSelectionFromRoot(this.editor.root);
      if (!selection) return;
      selection.removeAllRanges();
      selection.addRange(savedRange.cloneRange());
    };

    select.options.forEach((option) => {
      const optionEl = document.createElement('option');
      optionEl.value = option.value;
      optionEl.textContent = option.text;
      selectEl.appendChild(optionEl);
    });

    // Do not preventDefault here. Native <select> needs the default mouse/pointer
    // behaviour to open its dropdown. We only snapshot the editor selection before
    // focus leaves the editable area, then restore it before applying the command.
    selectEl.addEventListener('pointerdown', captureEditorRange);
    selectEl.addEventListener('mousedown', captureEditorRange);
    selectEl.addEventListener('focus', captureEditorRange);
    selectEl.addEventListener('change', () => {
      const value = selectEl.value;
      if (!value) return;

      restoreEditorRange();
      select.onChange(value);

      window.setTimeout(() => {
        selectEl.value = '';
        savedRange = null;
        this.editor.syncToolbarMetrics();
      }, 50);
    });

    wrapper.appendChild(selectEl);
    this.getCurrentGroup().appendChild(wrapper);
    this.editor.syncToolbarMetrics();
    return selectEl;
  }

  setActive(name: string, active: boolean): void {
    const btn = this.element.querySelector(`[data-command="${name}"]`);
    btn?.classList.toggle('active', active);
  }

  private getCurrentGroup(): HTMLElement {
    if (this.groups.length === 0) return this.addGroup();
    return this.groups[this.groups.length - 1]!;
  }
}
