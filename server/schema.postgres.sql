CREATE TABLE IF NOT EXISTS librepad_conversations (
  id BIGSERIAL PRIMARY KEY,
  conversation_id VARCHAR(191) NOT NULL UNIQUE,
  document_id VARCHAR(191) NULL,
  selected_text TEXT NOT NULL,
  status SMALLINT NOT NULL DEFAULT 1,
  created_by BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL,
  resolved_at TIMESTAMP NULL,
  deleted_at TIMESTAMP NULL
);

CREATE INDEX IF NOT EXISTS idx_lp_conversations_document ON librepad_conversations(document_id);
CREATE INDEX IF NOT EXISTS idx_lp_conversations_status ON librepad_conversations(status);

CREATE TABLE IF NOT EXISTS librepad_comments (
  id BIGSERIAL PRIMARY KEY,
  comment_uid VARCHAR(64) NOT NULL UNIQUE,
  conversation_id VARCHAR(191) NOT NULL REFERENCES librepad_conversations(conversation_id) ON DELETE CASCADE,
  parent_id BIGINT NULL,
  user_id BIGINT NOT NULL DEFAULT 0,
  author_name VARCHAR(191) NULL,
  content TEXT NOT NULL,
  status SMALLINT NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL
);

CREATE INDEX IF NOT EXISTS idx_lp_comments_conversation ON librepad_comments(conversation_id);
CREATE INDEX IF NOT EXISTS idx_lp_comments_parent ON librepad_comments(parent_id);
CREATE INDEX IF NOT EXISTS idx_lp_comments_status ON librepad_comments(status);
