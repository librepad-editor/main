import type LibrePad from './LibrePad.js';

export abstract class Plugin {
  protected editor: LibrePad;

  constructor(editor: LibrePad) {
    this.editor = editor;
  }

  abstract getName(): string;
  abstract init(): void | Promise<void>;

  onSelectionChange?(): void;
  destroy?(): void;
}
