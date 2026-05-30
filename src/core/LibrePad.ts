import { LIBREPAD_VERSION } from './Constants.js';
import type { EditorStats, LibrePadOptions, PluginName, ThemeMode, ThemeName } from './Types.js';
import { DEFAULT_COMMENTS_PERMISSIONS } from './Types.js';
import { resolveConfig } from './ConfigResolver.js';
import { EventBus } from './EventBus.js';
import { HistoryManager } from './HistoryManager.js';
import { I18n } from './I18n.js';
import type { Plugin } from './Plugin.js';
import { ThemeManager } from '../ui/ThemeManager.js';
import { Toolbar } from '../ui/Toolbar.js';

type PluginConstructor = new (editor: LibrePad) => Plugin;

type PluginModule = { default: PluginConstructor };

const DEFAULT_SETTINGS: Partial<LibrePadOptions> = {
  theme: '2049',
  themeMode: 'dark',
  language: 'en',
  commentsDisplayMode: 'sidebar',
  commentsDisplayDirection: 'right',
  commentsShowResolved: true,
  commentsShowDeleted: false,
  commentsPermissions: { ...DEFAULT_COMMENTS_PERMISSIONS }
};

const PLUGIN_LOADERS: Record<PluginName, () => Promise<PluginModule>> = {
  BasicFormat: () => import('../plugins/BasicFormat.js'),
  ListManager: () => import('../plugins/ListManager.js'),
  LinkManager: () => import('../plugins/LinkManager.js'),
  ImageManager: () => import('../plugins/ImageManager.js'),
  PasteManager: () => import('../plugins/PasteManager.js'),
  ClearFormat: () => import('../plugins/ClearFormat.js'),
  SourceCode: () => import('../plugins/SourceCode.js'),
  WordCount: () => import('../plugins/WordCount.js'),
  CommentsManager: () => import('../plugins/CommentsManager.js'),
  //VoiceInput: () => import('../plugins/VoiceInput.js')
};

export class LibrePad {
  public options: LibrePadOptions;
  public userOptions: LibrePadOptions;
  public container!: HTMLElement;
  public root!: ShadowRoot;
  public appRoot!: HTMLElement;
  public toolbarHost!: HTMLElement;
  public toolbarSpacer!: HTMLElement;
  public bodyWrapper!: HTMLElement;
  public editorContainer!: HTMLElement;
  public editorArea!: HTMLElement;

  public i18n!: I18n;
  public toolbar!: Toolbar;
  public themeManager!: ThemeManager;
  public eventBus = new EventBus();
  public history = new HistoryManager(this);
  public plugins = new Map<string, Plugin>();
  public version = LIBREPAD_VERSION;
  public basePath: string;

  private initialized = false;
  private hostInitialContent = '';
  private boundPaste = (event: ClipboardEvent) => this.handlePaste(event);
  private boundInput = () => this.handleInput();
  private boundSelectionChange = () => this.handleSelectionChange();
  private boundResize = () => this.syncToolbarMetrics();

  constructor(options: LibrePadOptions) {
    if (!options.areaId) throw new Error('LibrePad: areaId is required');
    this.userOptions = options;
    this.options = resolveConfig(DEFAULT_SETTINGS, {}, options, './');
    this.basePath = this.detectBasePath();
    this.resolveContainer();
    this.hostInitialContent = this.captureHostInitialContent();
    void this.initialize();
  }

  public static mount(areaId: string | HTMLElement, options: Omit<LibrePadOptions, 'areaId'> = {}): LibrePad {
    return new LibrePad({ ...options, areaId } as LibrePadOptions);
  }

  public static mountAll(
    selector = '[data-librepad]',
    options: Partial<Omit<LibrePadOptions, 'areaId'>> | ((element: HTMLElement) => Partial<Omit<LibrePadOptions, 'areaId'>>) = {}
  ): LibrePad[] {
    const elements = [...document.querySelectorAll(selector)].filter((node): node is HTMLElement => node instanceof HTMLElement);

    return elements.map((element) => {
      const runtimeOptions = typeof options === 'function' ? options(element) : options;
      return new LibrePad({
        ...LibrePad.optionsFromDataset(element),
        ...runtimeOptions,
        areaId: element
      } as LibrePadOptions);
    });
  }

  private static optionsFromDataset(element: HTMLElement): Partial<Omit<LibrePadOptions, 'areaId'>> {
    const data = element.dataset;
    const options: Partial<Omit<LibrePadOptions, 'areaId'>> = {};

    if (data.librepadAssetsPath || data.assetsPath) options.assetsPath = data.librepadAssetsPath || data.assetsPath;
    if (data.librepadLanguage || data.language) options.language = data.librepadLanguage || data.language;
    if (data.librepadTheme || data.theme) options.theme = (data.librepadTheme || data.theme) as LibrePadOptions['theme'];
    if (data.librepadThemeMode || data.themeMode) options.themeMode = (data.librepadThemeMode || data.themeMode) as LibrePadOptions['themeMode'];
    if (data.librepadUseSavedTheme === 'true' || data.useSavedTheme === 'true') options.useSavedTheme = true;
    if (data.librepadSaveThemePreference === 'true' || data.saveThemePreference === 'true') options.saveThemePreference = true;
    if (data.librepadVoiceInput === 'true' || data.voiceInput === 'true') options.voiceInput = true;
    if (data.librepadVoiceLanguage || data.voiceLanguage) options.voiceLanguage = data.librepadVoiceLanguage || data.voiceLanguage;
    if (data.librepadVoiceInsertMode || data.voiceInsertMode) {
      options.voiceInsertMode = (data.librepadVoiceInsertMode || data.voiceInsertMode) as LibrePadOptions['voiceInsertMode'];
    }
    if (data.librepadVoiceContinuous === 'false' || data.voiceContinuous === 'false') options.voiceContinuous = false;
    if (data.librepadVoiceInterimResults === 'false' || data.voiceInterimResults === 'false') options.voiceInterimResults = false;
    if (data.librepadCommentsApiPath || data.commentsApiPath) options.commentsApiPath = data.librepadCommentsApiPath || data.commentsApiPath;
    if (data.librepadImageUploadPath || data.imageUploadPath) options.imageUploadPath = data.librepadImageUploadPath || data.imageUploadPath;
    if (data.librepadDocumentId || data.documentId) options.documentId = data.librepadDocumentId || data.documentId;
    if (data.librepadUserId || data.userId) options.userId = data.librepadUserId || data.userId;
    if (data.librepadUserName || data.userName) options.userName = data.librepadUserName || data.userName;
    if (data.librepadUserFirstName || data.userFirstName) options.userFirstName = data.librepadUserFirstName || data.userFirstName;
    if (data.librepadUserLastName || data.userLastName) options.userLastName = data.librepadUserLastName || data.userLastName;
    if (data.librepadUserAvatarUrl || data.userAvatarUrl) options.userAvatarUrl = data.librepadUserAvatarUrl || data.userAvatarUrl;
    if (data.librepadReadContentFromElement === 'false' || data.readContentFromElement === 'false') {
      options.readContentFromElement = false;
    }
    if (data.librepadPlugins || data.plugins) {
      options.plugins = (data.librepadPlugins || data.plugins || '')
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean);
    }

    return options;
  }

  public t(key: string, fallback?: string, vars?: Record<string, string | number>): string {
    return this.i18n?.t(key, vars, fallback) ?? fallback ?? key;
  }

  public hasFeature(name: 'comments' | 'imageUpload'): boolean {
    if (name === 'comments') return Boolean(this.options.commentsApiPath);
    return Boolean(this.options.imageUploadPath);
  }

  public setContent(html: string): void {
    this.editorArea.innerHTML = html || '';
    this.history.push(this.editorArea.innerHTML);
    this.updateStats();
  }

  public getContent(): string {
    return this.editorArea.innerHTML;
  }

  public focus(): void {
    this.editorArea.focus();
  }

  /**
   * Runtime theme switcher API.
   * Examples:
   *   editor.setTheme('classic', 'dark')
   *   editor.setTheme('classic_dark')
   */
  public setTheme(theme: ThemeName, mode: ThemeMode = 'light', save = this.options.saveThemePreference === true): void {
    this.options.theme = theme;
    this.options.themeMode = mode;
    this.themeManager?.setTheme(theme, mode, save);
  }

  public getTheme(): { theme: '2049' | 'classic'; mode: ThemeMode; href: string } | null {
    return this.themeManager?.getTheme?.() ?? null;
  }

  public emitEditorInput(meta?: Record<string, unknown>): void {
    this.editorArea.dispatchEvent(new Event('input', { bubbles: true }));
    this.eventBus.emit('editor:change', {
      html: this.getContent(),
      meta: meta || {}
    });
  }

  public updateStats(): EditorStats {
    const clone = this.editorArea.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.librepad-copyright, .lp-word-count').forEach((node) => node.remove());
    const text = clone.innerText.replace(/\s+/g, ' ').trim();
    const words = text ? text.split(/\s+/).length : 0;
    const chars = text.length;
    const charsNoSpaces = text.replace(/\s+/g, '').length;
    const paragraphs = Math.max(1, clone.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote').length || (words ? 1 : 0));
    const readingTime = Math.max(1, Math.ceil(words / 200));
    const stats = { words, chars, charsNoSpaces, paragraphs, readingTime };
    this.eventBus.emit('stats:update', stats);
    return stats;
  }

  public syncToolbarMetrics(): void {
    if (!this.toolbarSpacer) return;
    this.toolbarSpacer.style.height = '0px';
  }

  public destroy(): void {
    this.editorArea?.removeEventListener('paste', this.boundPaste);
    this.editorArea?.removeEventListener('input', this.boundInput);
    document.removeEventListener('selectionchange', this.boundSelectionChange);
    window.removeEventListener('resize', this.boundResize);
    this.plugins.forEach((plugin) => plugin.destroy?.());
    this.plugins.clear();
    this.eventBus.clear();
    this.initialized = false;
  }

  private async initialize(): Promise<void> {
    const globalConfig = await this.loadGlobalConfig();
    this.options = resolveConfig(DEFAULT_SETTINGS, globalConfig, this.userOptions, this.basePath);
    this.basePath = this.options.assetsPath || this.basePath;

    await this.boot();
  }


  private captureHostInitialContent(): string {
    if (typeof this.userOptions.initialContent === 'string') return '';
    if (this.userOptions.readContentFromElement === false) return '';

    const existingShadowEditor = this.container.shadowRoot?.querySelector('.lp-editor-content');
    if (existingShadowEditor instanceof HTMLElement) {
      return existingShadowEditor.innerHTML;
    }

    return this.container.innerHTML;
  }

  private resolveStartupContent(): string | null {
    if (typeof this.options.initialContent === 'string') {
      return this.options.initialContent;
    }

    if (this.options.readContentFromElement === false) {
      return null;
    }

    return this.hostInitialContent.trim() ? this.hostInitialContent : null;
  }

  private async loadGlobalConfig(): Promise<Partial<LibrePadOptions>> {
    const win = window as Window & {
      LIBREPAD_CONFIG?: Partial<LibrePadOptions>;
      LibrePadConfig?: Partial<LibrePadOptions>;
    };

    // Embeddable-widget rule: LibrePad must not auto-fetch config files from the host domain.
    // The host page either passes options to `new LibrePad(...)` or defines window.LIBREPAD_CONFIG
    // before loading librepad.js.
    const configFromWindow = win.LIBREPAD_CONFIG || win.LibrePadConfig;
    if (configFromWindow && typeof configFromWindow === 'object') {
      return configFromWindow;
    }

    return {};
  }

  private async boot(): Promise<void> {
    this.root = this.container.shadowRoot || this.container.attachShadow({ mode: 'open' });
    this.createDOMStructure();

    this.i18n = new I18n(this.options.language || 'en', this.options.assetsPath || this.basePath);
    await this.i18n.load();

    this.themeManager = new ThemeManager(this.options.assetsPath || this.basePath, this.root);
    this.applyTheme();

    this.toolbar = new Toolbar(this);
    this.toolbarHost.appendChild(this.toolbar.element);

    this.bindEvents();
    this.initCopyright();
    await this.loadPlugins();

    const startupContent = this.resolveStartupContent();
    if (startupContent !== null) {
      this.setContent(startupContent);
    } else {
      this.history.push(this.editorArea.innerHTML);
      this.updateStats();
    }

    this.initialized = true;
    this.eventBus.emit('editor:ready', { html: this.getContent() });
    requestAnimationFrame(() => this.syncToolbarMetrics());
  }

  private createDOMStructure(): void {
    this.container.replaceChildren();
    this.root.innerHTML = '';

    const appRoot = document.createElement('div');
    appRoot.className = 'librepad-app-root';

    const toolbarHost = document.createElement('div');
    toolbarHost.className = 'lp-toolbar-host';

    const toolbarSpacer = document.createElement('div');
    toolbarSpacer.className = 'lp-toolbar-spacer';

    const bodyWrapper = document.createElement('div');
    bodyWrapper.className = 'lp-body-wrapper';

    const editorContainer = document.createElement('div');
    editorContainer.className = 'lp-editor-container';

    const editorArea = document.createElement('div');
    editorArea.className = 'lp-editor-content';
    editorArea.contentEditable = 'true';
    editorArea.setAttribute('role', 'textbox');
    editorArea.setAttribute('aria-multiline', 'true');
    editorArea.spellcheck = true;

    editorContainer.appendChild(editorArea);
    bodyWrapper.appendChild(editorContainer);
    appRoot.appendChild(toolbarHost);
    appRoot.appendChild(toolbarSpacer);
    appRoot.appendChild(bodyWrapper);
    this.root.appendChild(appRoot);

    this.appRoot = appRoot;
    this.toolbarHost = toolbarHost;
    this.toolbarSpacer = toolbarSpacer;
    this.bodyWrapper = bodyWrapper;
    this.editorContainer = editorContainer;
    this.editorArea = editorArea;
  }

  private applyTheme(): void {
    // Embeddable-widget rule: host config wins.
    // localStorage must not silently override `theme` / `themeMode` passed by the client site.
    const saved = this.options.useSavedTheme === true ? ThemeManager.getSavedPreference() : null;
    const theme = (saved?.theme || this.options.theme || '2049') as ThemeName;
    const mode = (saved?.mode || this.options.themeMode || 'light') as ThemeMode;
    this.themeManager.setTheme(theme, mode, false);
  }

  private bindEvents(): void {
    this.editorArea.addEventListener('paste', this.boundPaste);
    this.editorArea.addEventListener('input', this.boundInput);
    document.addEventListener('selectionchange', this.boundSelectionChange);
    window.addEventListener('resize', this.boundResize);
  }

  private handlePaste(event: ClipboardEvent): void {
    this.eventBus.emit('editor:paste', event);
  }

  private handleInput(): void {
    this.history.push(this.editorArea.innerHTML);
    this.updateStats();
  }

  private handleSelectionChange(): void {
    if (!this.initialized) return;
    const selection = (this.root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection?.() || window.getSelection();
    if (!selection || !selection.anchorNode) return;
    if (this.editorArea.contains(selection.anchorNode)) {
      this.plugins.forEach((plugin) => plugin.onSelectionChange?.());
    }
  }

  private async loadPlugins(): Promise<void> {
    const pluginsToLoad = this.options.plugins || [];

    for (const name of pluginsToLoad) {
      const loader = PLUGIN_LOADERS[name as PluginName];
      if (!loader) {
        console.warn(`LibrePad: unknown plugin "${name}"`);
        continue;
      }

      try {
        const module = await loader();
        const instance = new module.default(this);
        await instance.init();
        this.plugins.set(instance.getName(), instance);
      } catch (error) {
        console.warn(`LibrePad: failed to load plugin "${name}"`, error);
      }
    }
  }

  private initCopyright(): void {
    const copyright = document.createElement('a');
    copyright.href = 'https://librepad.com';
    copyright.target = '_blank';
    copyright.rel = 'noopener';
    copyright.className = 'librepad-copyright';
    copyright.textContent = 'Powered by LibrePad';
    this.editorContainer.appendChild(copyright);
  }

  private resolveContainer(): void {
    const target = this.userOptions.areaId;
    if (typeof target === 'string') {
      const element = document.querySelector(target);
      if (!(element instanceof HTMLElement)) {
        throw new Error(`LibrePad: container not found for selector "${target}"`);
      }
      this.container = element;
      return;
    }

    if (target instanceof HTMLElement) {
      this.container = target;
      return;
    }

    throw new Error('LibrePad: invalid areaId, expected selector or HTMLElement');
  }

  private detectBasePath(): string {
    if (this.userOptions.assetsPath) return this.userOptions.assetsPath.endsWith('/') ? this.userOptions.assetsPath : `${this.userOptions.assetsPath}/`;

    try {
      if (import.meta.url) {
        const url = new URL(import.meta.url);
        return url.href.substring(0, url.href.lastIndexOf('/') + 1);
      }
    } catch {
      // ignore
    }

    if (document.currentScript) {
      const src = (document.currentScript as HTMLScriptElement).src;
      return src.substring(0, src.lastIndexOf('/') + 1);
    }

    const script = [...document.querySelectorAll('script[src]')]
      .map((node) => (node as HTMLScriptElement).src)
      .find((src) => src.includes('librepad.js') || src.includes('librepad.min.js'));

    return script ? script.substring(0, script.lastIndexOf('/') + 1) : './';
  }
}

export default LibrePad;
