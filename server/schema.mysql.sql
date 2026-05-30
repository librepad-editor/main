CREATE TABLE IF NOT EXISTS librepad_conversations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  conversation_id VARCHAR(191) NOT NULL UNIQUE,
  document_id VARCHAR(191) NULL,
  selected_text TEXT NOT NULL,
  status TINYINT UNSIGNED NOT NULL DEFAULT 1 COMMENT '1=active, 2=resolved, 3=deleted',
  created_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NULL,
  resolved_at DATETIME NULL,
  deleted_at DATETIME NULL,
  KEY idx_lp_conversations_document (document_id),
  KEY idx_lp_conversations_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS librepad_comments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  comment_uid VARCHAR(64) NOT NULL UNIQUE,
  conversation_id VARCHAR(191) NOT NULL,
  parent_id BIGINT UNSIGNED NULL,
  user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  author_name VARCHAR(191) NULL,
  content TEXT NOT NULL,
  status TINYINT UNSIGNED NOT NULL DEFAULT 1 COMMENT '1=active, 2=resolved, 3=deleted',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NULL,
  KEY idx_lp_comments_conversation (conversation_id),
  KEY idx_lp_comments_parent (parent_id),
  KEY idx_lp_comments_status (status),
  CONSTRAINT fk_lp_comments_conversation FOREIGN KEY (conversation_id) REFERENCES librepad_conversations(conversation_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
