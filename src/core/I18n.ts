type Dictionary = Record<string, unknown>;

function getByPath(obj: Dictionary | undefined, path: string): unknown {
  if (!obj) return undefined;
  return path.split('.').reduce<unknown>((acc, part) => {
    if (!acc || typeof acc !== 'object') return undefined;
    return (acc as Dictionary)[part];
  }, obj);
}

export class I18n {
  private language: string;
  private basePath: string;
  private currentDict: Dictionary = {};
  private fallbackDict: Dictionary = {};

  constructor(language = 'en', basePath = './') {
    this.language = language;
    this.basePath = basePath.endsWith('/') ? basePath : `${basePath}/`;
  }

  async load(): Promise<void> {
    this.currentDict = await this.loadDictionary(this.language);
    this.fallbackDict = this.language === 'en' ? this.currentDict : await this.loadDictionary('en');
  }

  t(key: string, vars?: Record<string, string | number>, fallback?: string): string {
    const raw = getByPath(this.currentDict, key) ?? getByPath(this.fallbackDict, key) ?? fallback ?? key;
    if (typeof raw !== 'string') return fallback ?? key;
    if (!vars) return raw;
    return raw.replace(/\{(\w+)\}/g, (_, token: string) => String(vars[token] ?? `{${token}}`));
  }

  async setLanguage(language: string): Promise<void> {
    this.language = language;
    await this.load();
  }

  private async loadDictionary(language: string): Promise<Dictionary> {
    const localLoaders: Record<string, () => Promise<{ default: Dictionary }>> = {
      en: () => import('../lang/en.js'),
      ru: () => import('../lang/ru.js')
    };

    if (localLoaders[language]) {
      try {
        return (await localLoaders[language]()).default;
      } catch {
        // fall through to external loading
      }
    }

    const variants = [
      `${this.basePath}lang/${language}.js`,
      `${this.basePath}lang/${language}.ts`
    ];

    for (const url of variants) {
      try {
        const module = await import(/* @vite-ignore */ url) as { default?: Dictionary } & Dictionary;
        return module.default || module || {};
      } catch {
        // try next variant
      }
    }

    console.warn(`LibrePad: dictionary not found for language "${language}"`);
    return {};
  }
}
