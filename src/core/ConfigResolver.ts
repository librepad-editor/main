import type { CommentsPermissions, LibrePadOptions } from './Types.js';
import { DEFAULT_COMMENTS_PERMISSIONS } from './Types.js';

const BASE_PLUGINS = [
  'BasicFormat',
  'ListManager',
  'LinkManager',
  'PasteManager',
  'ClearFormat',
  'SourceCode',
  'WordCount'
] as const;

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

export function resolveConfig(
  defaults: Partial<LibrePadOptions>,
  globalConfig: Partial<LibrePadOptions>,
  userConfig: LibrePadOptions,
  basePath: string
): LibrePadOptions {
  const merged = {
    ...defaults,
    ...globalConfig,
    ...userConfig
  } as LibrePadOptions;

  merged.assetsPath = normalizePath(merged.assetsPath || basePath);
  merged.language = merged.language || 'en';
  merged.theme = merged.theme || '2049';
  merged.themeMode = merged.themeMode || 'light';
  merged.commentsDisplayMode = merged.commentsDisplayMode || 'sidebar';
  merged.commentsDisplayDirection = merged.commentsDisplayDirection || 'right';
  merged.commentsShowResolved = merged.commentsShowResolved ?? true;
  merged.commentsShowDeleted = merged.commentsShowDeleted ?? false;
  merged.commentsPermissions = resolveCommentsPermissions(
    defaults.commentsPermissions,
    globalConfig.commentsPermissions,
    userConfig.commentsPermissions
  );
  merged.plugins = resolvePlugins(merged, userConfig.plugins || globalConfig.plugins || []);

  return merged;
}

export function resolvePlugins(options: LibrePadOptions, explicitlyRequested: string[] = []): string[] {
  const plugins: string[] = [...BASE_PLUGINS];

  if (options.imageUploadPath) {
    plugins.push('ImageManager');
  }

  if (options.commentsApiPath) {
    plugins.push('CommentsManager');
  }

  if (options.voiceInput) {
    plugins.push('VoiceInput');
  }

  for (const name of explicitlyRequested) {
    if (name === 'ImageManager' && !options.imageUploadPath) continue;
    if (name === 'CommentsManager' && !options.commentsApiPath) continue;
    plugins.push(name);
  }

  return unique(plugins);
}

export function resolveCommentsPermissions(
  ...items: Array<Partial<CommentsPermissions> | undefined>
): CommentsPermissions {
  return Object.assign({}, DEFAULT_COMMENTS_PERMISSIONS, ...items.filter(Boolean));
}

export function normalizePath(path: string): string {
  return path.endsWith('/') ? path : `${path}/`;
}
