export type ThemeName = '2049' | 'classic' | '2049_dark' | 'classic_dark';
export type ThemeMode = 'light' | 'dark';
export type CommentsDisplayMode = 'sidebar' | 'modal';
export type CommentsDisplayDirection = 'left' | 'right';

export interface CommentsPermissions {
  canCreate: boolean;
  canReply: boolean;
  canEditOwn: boolean;
  canEditAll: boolean;
  canDeleteOwn: boolean;
  canDeleteAll: boolean;
  canResolve: boolean;
}

export const DEFAULT_COMMENTS_PERMISSIONS: CommentsPermissions = {
  canCreate: true,
  canReply: true,
  canEditOwn: true,
  canEditAll: false,
  canDeleteOwn: true,
  canDeleteAll: false,
  canResolve: true
};


export interface LibrePadUser {
  id?: string | number;
  firstName?: string;
  lastName?: string;
  /** Display name used in comments, for example "John Smith". */
  name?: string;
  /** Alias for name, useful for integrations that already use displayName. */
  displayName?: string;
  avatarUrl?: string;
}

export interface LibrePadOptions {
  areaId: string | HTMLElement;
  theme?: ThemeName;
  themeMode?: ThemeMode;
  language?: string;
  assetsPath?: string;
  /**
   * Optional explicit startup HTML. If omitted, LibrePad uses existing HTML inside areaId.
   */
  initialContent?: string;

  /**
   * When true, existing light-DOM HTML inside areaId is used as startup content.
   * Default: true. initialContent has higher priority.
   */
  readContentFromElement?: boolean;
  plugins?: string[];

  imageUploadPath?: string;

  documentId?: string | number;
  userId?: string | number;
  /** Optional current user object. Backend examples store name snapshot with each comment. */
  user?: LibrePadUser;
  /** Optional display name fallback for comments, e.g. 'John Smith'. */
  userName?: string;
  userFirstName?: string;
  userLastName?: string;
  userAvatarUrl?: string;
  commentsApiPath?: string;
  commentsDisplayMode?: CommentsDisplayMode;
  commentsDisplayDirection?: CommentsDisplayDirection;
  commentsShowResolved?: boolean;
  commentsShowDeleted?: boolean;
  commentsPermissions?: Partial<CommentsPermissions>;

  /**
   * When true, LibrePad may use the saved browser theme preference on startup.
   * Default: false, because an embeddable widget must respect the host page config.
   */
  useSavedTheme?: boolean;

  /**
   * When true, runtime setTheme(...) calls are saved to localStorage.
   * Default: false, so one embedded page cannot unexpectedly affect another page.
   */
  saveThemePreference?: boolean;

  /**
   * Enable browser voice typing plugin. Uses Web Speech API when available.
   * Default: false.
   */
  voiceInput?: boolean;

  /**
   * Speech recognition language, for example: 'ru-RU', 'en-US'.
   * Default: editor language mapped to a browser speech locale.
   */
  voiceLanguage?: string;

  /**
   * How recognized text is inserted. Default: 'cursor'.
   */
  voiceInsertMode?: 'cursor' | 'replace-selection' | 'append';

  /**
   * Keep listening after a final phrase. Default: true.
   */
  voiceContinuous?: boolean;

  /**
   * Show interim speech text while recognition is running. Default: true.
   */
  voiceInterimResults?: boolean;
}


export type PluginName =
  | 'BasicFormat'
  | 'ListManager'
  | 'LinkManager'
  | 'ImageManager'
  | 'PasteManager'
  | 'ClearFormat'
  | 'SourceCode'
  | 'WordCount'
  | 'CommentsManager'; //VoiceInput

export interface EditorStats {
  words: number;
  chars: number;
  charsNoSpaces: number;
  paragraphs: number;
  readingTime: number;
}

export interface ToolbarButton {
  name: string;
  icon: string;
  title?: string;
  action: () => void;
}

export interface ToolbarSelectOption {
  value: string;
  text: string;
}

export interface ToolbarSelect {
  name: string;
  title?: string;
  options: ToolbarSelectOption[];
  onChange: (value: string) => void;
}
