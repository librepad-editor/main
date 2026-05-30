import { Plugin } from '../core/Plugin.js';
import type { EditorStats } from '../core/Types.js';

export default class WordCount extends Plugin {
  private element!: HTMLElement;
  private unsubscribe: (() => void) | null = null;

  getName(): string {
    return 'WordCount';
  }

  init(): void {
    this.element = document.createElement('div');
    this.element.className = 'lp-word-count';
    this.editor.editorContainer.appendChild(this.element);
    this.unsubscribe = this.editor.eventBus.on<EditorStats>('stats:update', (stats) => this.render(stats));
    this.render(this.editor.updateStats());
  }

  private render(stats: EditorStats): void {
    this.element.textContent = `${stats.words} ${this.editor.t('stats.words', 'words')}`;
  }

  destroy(): void {
    this.unsubscribe?.();
    this.element?.remove();
  }
}
