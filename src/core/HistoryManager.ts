import type LibrePad from './LibrePad.js';

export class HistoryManager {
  private editor: LibrePad;
  private stack: string[] = [];
  private index = -1;
  private locked = false;

  constructor(editor: LibrePad) {
    this.editor = editor;
  }

  push(html: string): void {
    if (this.locked) return;
    if (this.stack[this.index] === html) return;
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push(html);
    this.index = this.stack.length - 1;
    if (this.stack.length > 100) {
      this.stack.shift();
      this.index -= 1;
    }
  }

  undo(): void {
    if (this.index <= 0) return;
    this.index -= 1;
    this.restore();
  }

  redo(): void {
    if (this.index >= this.stack.length - 1) return;
    this.index += 1;
    this.restore();
  }

  private restore(): void {
    const html = this.stack[this.index];
    if (html === undefined) return;
    this.locked = true;
    this.editor.editorArea.innerHTML = html;
    this.locked = false;
    this.editor.emitEditorInput();
  }
}
