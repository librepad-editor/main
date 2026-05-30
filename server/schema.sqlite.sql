CREATE TABLE IF NOT EXISTS librepad_conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL UNIQUE,
  document_id TEXT NULL,
  selected_text TEXT NOT NULL,
  status INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NULL,
  resolved_at TEXT NULL,
  deleted_at TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_lp_conversations_document ON librepad_conversations(document_id);
CREATE INDEX IF NOT EXISTS idx_lp_conversations_status ON librepad_conversations(status);

CREATE TABLE IF NOT EXISTS librepad_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_uid TEXT NOT NULL UNIQUE,
  conversation_id TEXT NOT NULL,
  parent_id INTEGER NULL,
  user_id INTEGER NOT NULL DEFAULT 0,
  author_name TEXT NULL,
  content TEXT NOT NULL,
  status INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NULL,
  FOREIGN KEY(conversation_id) REFERENCES librepad_conversations(conversation_id)
);

CREATE INDEX IF NOT EXISTS idx_lp_comments_conversation ON librepad_comments(conversation_id);
CREATE INDEX IF NOT EXISTS idx_lp_comments_parent ON librepad_comments(parent_id);
CREATE INDEX IF NOT EXISTS idx_lp_comments_status ON librepad_comments(status);
