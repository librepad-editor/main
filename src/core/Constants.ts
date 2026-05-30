export const LIBREPAD_VERSION = '1.1.0';

export const COMMENT_STATUS = {
  ACTIVE: 1,
  RESOLVED: 2,
  DELETED: 3
} as const;

export type CommentStatus = (typeof COMMENT_STATUS)[keyof typeof COMMENT_STATUS];
