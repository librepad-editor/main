import type { ThemeMode, ThemeName } from '../core/Types.js';

const THEME_PREF_KEY = 'librepad-theme-pref';

type NormalizedTheme = {
  theme: Extract<ThemeName, '2049' | 'classic'>;
  mode: ThemeMode;
  directory: string;
};

export class ThemeManager {
  private assetsPath: string;
  private root: Document | ShadowRoot;
  private themeLink: HTMLLinkElement;
  private currentTheme: Extract<ThemeName, '2049' | 'classic'> = '2049';
  private currentMode: ThemeMode = 'light';

  constructor(assetsPath: string, root: Document | ShadowRoot) {
    this.assetsPath = assetsPath.endsWith('/') ? assetsPath : `${assetsPath}/`;
    this.root = root;

    this.ensureStyleLink('lp-core-style', `${this.assetsPath}styles/core.css`);
    this.themeLink = this.ensureStyleLink('lp-theme-style', '') as HTMLLinkElement;
  }

  setTheme(theme: ThemeName, mode: ThemeMode = 'light', save = false): void {
    const normalized = ThemeManager.normalizeTheme(theme, mode);

    this.currentTheme = normalized.theme;
    this.currentMode = normalized.mode;
    this.themeLink.href = `${this.assetsPath}themes/${normalized.directory}/theme.css`;

    this.setThemeAttributes(normalized);

    if (save) {
      this.savePreference(normalized.theme, normalized.mode);
    }

    this.updateSpecificUI();
  }

  getTheme(): { theme: '2049' | 'classic'; mode: ThemeMode; href: string } {
    return {
      theme: this.currentTheme,
      mode: this.currentMode,
      href: this.themeLink.href
    };
  }

  private ensureStyleLink(id: string, href: string): HTMLLinkElement {
    let link = this.root.querySelector(`link#${id}`) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      this.root.appendChild(link);
    }
    if (href) link.href = href;
    return link;
  }

  private setThemeAttributes(theme: NormalizedTheme): void {
    const host = this.root instanceof ShadowRoot ? this.root.host : document.documentElement;
    if (!(host instanceof HTMLElement)) return;

    host.dataset.librepadTheme = theme.theme;
    host.dataset.librepadThemeMode = theme.mode;
    host.dataset.librepadThemeDir = theme.directory;
  }

  private updateSpecificUI(): void {
    const presets = this.root.querySelector('.presets-row') as HTMLElement | null;
    if (presets) presets.style.display = this.currentTheme === 'classic' ? 'flex' : 'none';
  }

  private savePreference(theme: ThemeName, mode: ThemeMode): void {
    try {
      localStorage.setItem(THEME_PREF_KEY, JSON.stringify({ theme, mode }));
    } catch {
      // storage can be unavailable in iframes/sandbox
    }
  }

  static getSavedPreference(): { theme: ThemeName; mode: ThemeMode } | null {
    try {
      const saved = localStorage.getItem(THEME_PREF_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved) as { theme?: ThemeName; mode?: ThemeMode };
      if (!parsed.theme) return null;
      const normalized = ThemeManager.normalizeTheme(parsed.theme, parsed.mode || 'light');
      return { theme: normalized.theme, mode: normalized.mode };
    } catch {
      return null;
    }
  }

  static clearSavedPreference(): void {
    try {
      localStorage.removeItem(THEME_PREF_KEY);
    } catch {
      // ignore
    }
  }

  static normalizeTheme(theme: ThemeName, mode: ThemeMode = 'light'): NormalizedTheme {
    const raw = String(theme || '2049');

    if (raw === '2049_dark') {
      return { theme: '2049', mode: 'dark', directory: '2049_dark' };
    }

    if (raw === 'classic_dark') {
      return { theme: 'classic', mode: 'dark', directory: 'classic_dark' };
    }

    const baseTheme: '2049' | 'classic' = raw === 'classic' ? 'classic' : '2049';
    const finalMode: ThemeMode = mode === 'dark' ? 'dark' : 'light';
    const directory = finalMode === 'dark' ? `${baseTheme}_dark` : baseTheme;

    return {
      theme: baseTheme,
      mode: finalMode,
      directory
    };
  }
}
