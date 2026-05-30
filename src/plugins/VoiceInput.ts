import { FormatUtils } from '../core/FormatUtils.js';
import { getSelectionFromRoot } from '../core/SelectionUtils.js';
import { Plugin } from '../core/Plugin.js';

type SpeechRecognitionResultLike = {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): { transcript: string; confidence: number };
  [index: number]: { transcript: string; confidence: number };
};

type SpeechRecognitionEventLike = Event & {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    item(index: number): SpeechRecognitionResultLike;
    [index: number]: SpeechRecognitionResultLike;
  };
};

type SpeechRecognitionErrorEventLike = Event & {
  readonly error?: string;
  readonly message?: string;
};

type SpeechRecognitionLike = EventTarget & {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: ((event: Event) => void) | null;
  onend: ((event: Event) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

function normalizeFinalText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function appendSpacing(editorArea: HTMLElement, text: string): string {
  if (!text) return text;
  const previous = editorArea.textContent || '';
  const needsLeadingSpace = previous.length > 0 && !/[\s([{«“„]$/.test(previous) && !/^[,.!?;:)]/.test(text);
  const needsTrailingSpace = !/[\s]$/.test(text) && !/[,.!?;:]$/.test(text);
  return `${needsLeadingSpace ? ' ' : ''}${text}${needsTrailingSpace ? ' ' : ''}`;
}

export default class VoiceInput extends Plugin {
  private recognition: SpeechRecognitionLike | null = null;
  private button: HTMLButtonElement | null = null;
  private toastEl: HTMLElement | null = null;
  private interimEl: HTMLElement | null = null;
  private lastRange: Range | null = null;
  private isListening = false;
  private startPending = false;

  getName(): string {
    return 'VoiceInput';
  }

  init(): void {
    const RecognitionCtor = this.getRecognitionConstructor();
    const supported = Boolean(RecognitionCtor);

    this.button = this.editor.toolbar.addButton({
      name: 'voice-input',
      title: this.editor.t('voice.start', 'Start voice typing'),
      icon: this.icon(),
      action: () => this.toggle()
    });

    this.button.classList.add('lp-voice-button');
    this.button.disabled = !supported;

    if (!supported || !RecognitionCtor) {
      this.button.title = this.editor.t('voice.unsupported', 'Voice typing is not supported in this browser');
      this.button.setAttribute('aria-label', this.button.title);
      this.button.classList.add('is-disabled');
      return;
    }

    this.recognition = new RecognitionCtor();
    this.configureRecognition();
    this.createStatusElements();
  }

  onSelectionChange(): void {
    this.captureCurrentRange();
  }

  destroy(): void {
    this.stop(true);
    this.toastEl?.remove();
    this.interimEl?.remove();
    this.toastEl = null;
    this.interimEl = null;
  }

  private getRecognitionConstructor(): SpeechRecognitionConstructor | null {
    const speechWindow = window as SpeechRecognitionWindow;
    return speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition || null;
  }

  private configureRecognition(): void {
    if (!this.recognition) return;

    this.recognition.lang = this.getVoiceLanguage();
    this.recognition.continuous = this.editor.options.voiceContinuous !== false;
    this.recognition.interimResults = this.editor.options.voiceInterimResults !== false;
    this.recognition.maxAlternatives = 1;

    this.recognition.onstart = () => {
      this.startPending = false;
      this.isListening = true;
      this.setButtonState(true);
      this.showToast(this.editor.t('voice.listening', 'Listening...'));
    };

    this.recognition.onend = () => {
      this.startPending = false;
      this.isListening = false;
      this.setButtonState(false);
      this.setInterimText('');
    };

    this.recognition.onerror = (event) => {
      this.startPending = false;
      this.isListening = false;
      this.setButtonState(false);
      this.setInterimText('');
      const key = event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'voice.permissionDenied'
        : 'voice.error';
      this.showToast(this.editor.t(key, 'Voice typing error'));
    };

    this.recognition.onresult = (event) => {
      let finalText = '';
      let interimText = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i] || event.results.item(i);
        const alternative = result[0] || result.item(0);
        const transcript = alternative?.transcript || '';
        if (result.isFinal) finalText += transcript;
        else interimText += transcript;
      }

      if (interimText) this.setInterimText(normalizeFinalText(interimText));
      else this.setInterimText('');

      const normalized = normalizeFinalText(finalText);
      if (normalized) this.insertSpeechText(normalized);
    };
  }

  private toggle(): void {
    if (!this.recognition) {
      this.showToast(this.editor.t('voice.unsupported', 'Voice typing is not supported in this browser'));
      return;
    }

    if (this.isListening || this.startPending) {
      this.stop();
      return;
    }

    this.start();
  }

  private start(): void {
    if (!this.recognition) return;
    this.captureCurrentRange(true);

    try {
      this.startPending = true;
      this.recognition.lang = this.getVoiceLanguage();
      this.recognition.start();
      this.setButtonState(true);
    } catch {
      this.startPending = false;
      this.showToast(this.editor.t('voice.error', 'Voice typing error'));
      this.setButtonState(false);
    }
  }

  private stop(abort = false): void {
    if (!this.recognition) return;

    try {
      if (abort) this.recognition.abort();
      else this.recognition.stop();
    } catch {
      // SpeechRecognition throws if it is already stopped. Safe to ignore.
    }

    this.startPending = false;
    this.isListening = false;
    this.setButtonState(false);
    this.setInterimText('');
  }

  private getVoiceLanguage(): string {
    if (this.editor.options.voiceLanguage) return this.editor.options.voiceLanguage;
    const language = (this.editor.options.language || 'en').toLowerCase();
    if (language.startsWith('ru')) return 'ru-RU';
    if (language.startsWith('en')) return 'en-US';
    return this.editor.options.language || 'en-US';
  }

  private captureCurrentRange(allowAnySelection = false): void {
    const selection = getSelectionFromRoot(this.editor.root);
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const insideEditor = this.editor.editorArea.contains(range.startContainer) && this.editor.editorArea.contains(range.endContainer);
    if (!insideEditor && !allowAnySelection) return;
    if (insideEditor) this.lastRange = range.cloneRange();
  }

  private restoreLastRange(): void {
    if (!this.lastRange) return;
    const selection = getSelectionFromRoot(this.editor.root);
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(this.lastRange.cloneRange());
  }

  private insertSpeechText(text: string): void {
    const mode = this.editor.options.voiceInsertMode || 'cursor';
    const finalText = appendSpacing(this.editor.editorArea, text);

    this.editor.focus();

    if (mode === 'append') {
      FormatUtils.moveCaretToEnd(this.editor.root, this.editor.editorArea);
    } else {
      this.restoreLastRange();
    }

    FormatUtils.insertText(this.editor.root, this.editor.editorArea, finalText);
    this.captureCurrentRange(true);
  }

  private setButtonState(active: boolean): void {
    if (!this.button) return;
    this.button.classList.toggle('active', active);
    this.button.classList.toggle('is-recording', active);
    const title = active
      ? this.editor.t('voice.stop', 'Stop voice typing')
      : this.editor.t('voice.start', 'Start voice typing');
    this.button.title = title;
    this.button.setAttribute('aria-label', title);
  }

  private createStatusElements(): void {
    const toast = document.createElement('div');
    toast.className = 'lp-voice-toast';
    this.editor.root.appendChild(toast);
    this.toastEl = toast;

    const interim = document.createElement('div');
    interim.className = 'lp-voice-interim';
    interim.setAttribute('aria-live', 'polite');
    this.editor.root.appendChild(interim);
    this.interimEl = interim;
  }

  private showToast(text: string, duration = 2200): void {
    if (!this.toastEl) this.createStatusElements();
    if (!this.toastEl) return;

    this.toastEl.textContent = text;
    this.toastEl.classList.add('is-visible');
    window.setTimeout(() => {
      this.toastEl?.classList.remove('is-visible');
    }, duration);
  }

  private setInterimText(text: string): void {
    if (!this.interimEl) return;
    this.interimEl.textContent = text;
    this.interimEl.classList.toggle('is-visible', Boolean(text));
  }

  private icon(): string {
    return `
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0" />
        <path d="M12 18v3" />
        <path d="M9 21h6" />
      </svg>
    `;
  }
}
