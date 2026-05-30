import BetterSqlite3 from 'better-sqlite3';
import mysql from 'mysql2/promise';
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const STATUS_ACTIVE = 1;
const STATUS_RESOLVED = 2;
const STATUS_DELETED = 3;

function nowSql() {
  // SQL-friendly UTC datetime for MySQL DATETIME / PostgreSQL TIMESTAMP.
  // API responses are converted back to ISO UTC by dateForClient().
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function dateForClient(value) {
  if (value == null || value === '') return null;
  if (value instanceof Date) return value.toISOString().replace(/\.\d{3}Z$/, 'Z');
  let s = String(value).trim();
  if (!s) return null;
  if (/z$/i.test(s)) return s;
  if (s.includes(' ')) s = s.replace(' ', 'T');
  const timePart = s.includes('T') ? s.slice(s.indexOf('T') + 1) : '';
  if (s.includes('T') && !timePart.includes('+') && !timePart.includes('-')) return `${s}Z`;
  return s;
}

function uid(prefix) {
  return `${prefix}_${randomBytes(12).toString('hex')}`;
}

function driver() {
  return (process.env.LIBREPAD_DB_DRIVER || 'sqlite').toLowerCase();
}

function sqlitePath() {
  return process.env.LIBREPAD_SQLITE_PATH || resolve(process.cwd(), 'librepad.sqlite');
}

let sqlite;
let mysqlPool;
let pgPool;

async function db() {
  const d = driver();
  if (d === 'sqlite') {
    if (!sqlite) {
      const file = sqlitePath();
      mkdirSync(dirname(file), { recursive: true });
      sqlite = new BetterSqlite3(file);
      sqlite.pragma('journal_mode = WAL');
      bootstrapSqlite(sqlite);
    }
    return { driver: 'sqlite', conn: sqlite };
  }

  if (d === 'mysql') {
    if (!mysqlPool) {
      mysqlPool = mysql.createPool({
        uri: process.env.LIBREPAD_MYSQL_URI,
        host: process.env.LIBREPAD_DB_HOST || '127.0.0.1',
        port: Number(process.env.LIBREPAD_DB_PORT || 3306),
        database: process.env.LIBREPAD_DB_NAME || 'librepad',
        user: process.env.LIBREPAD_DB_USER || 'root',
        password: process.env.LIBREPAD_DB_PASS || '',
        charset: 'utf8mb4'
      });
      await bootstrapSql(mysqlPool, 'mysql');
    }
    return { driver: 'mysql', conn: mysqlPool };
  }

  if (!pgPool) {
    pgPool = new pg.Pool({
      connectionString: process.env.LIBREPAD_POSTGRES_URI,
      host: process.env.LIBREPAD_DB_HOST || '127.0.0.1',
      port: Number(process.env.LIBREPAD_DB_PORT || 5432),
      database: process.env.LIBREPAD_DB_NAME || 'librepad',
      user: process.env.LIBREPAD_DB_USER || 'postgres',
      password: process.env.LIBREPAD_DB_PASS || ''
    });
    await bootstrapSql(pgPool, 'postgres');
  }
  return { driver: 'postgres', conn: pgPool };
}

function bootstrapSqlite(conn) {
  conn.exec(`
CREATE TABLE IF NOT EXISTS librepad_conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL UNIQUE,
  document_id TEXT NULL,
  selected_text TEXT NOT NULL DEFAULT '',
  status INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NULL,
  resolved_at TEXT NULL,
  deleted_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_lp_conversations_document ON librepad_conversations(document_id);
CREATE TABLE IF NOT EXISTS librepad_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_uid TEXT NOT NULL UNIQUE,
  conversation_id TEXT NOT NULL,
  parent_id INTEGER NULL,
  user_id INTEGER NOT NULL DEFAULT 0,
  author_name TEXT NULL,
  content TEXT NOT NULL,
  status INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NULL,
  FOREIGN KEY (conversation_id) REFERENCES librepad_conversations(conversation_id)
);
CREATE INDEX IF NOT EXISTS idx_lp_comments_conversation ON librepad_comments(conversation_id);
`);
  try { conn.exec('ALTER TABLE librepad_comments ADD COLUMN author_name TEXT NULL'); } catch {}
}

async function bootstrapSql(pool, kind) {
  if (process.env.LIBREPAD_AUTO_MIGRATE === '0') return;
  const autoInc = kind === 'mysql' ? 'BIGINT AUTO_INCREMENT PRIMARY KEY' : 'BIGSERIAL PRIMARY KEY';
  const textType = kind === 'mysql' ? 'LONGTEXT' : 'TEXT';
  await pool.query(`CREATE TABLE IF NOT EXISTS librepad_conversations (
    id ${autoInc},
    conversation_id VARCHAR(80) NOT NULL UNIQUE,
    document_id VARCHAR(191) NULL,
    selected_text ${textType} NOT NULL,
    status INTEGER NOT NULL DEFAULT 1,
    created_by BIGINT NOT NULL DEFAULT 0,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NULL,
    resolved_at VARCHAR(32) NULL,
    deleted_at VARCHAR(32) NULL
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS librepad_comments (
    id ${autoInc},
    comment_uid VARCHAR(80) NOT NULL UNIQUE,
    conversation_id VARCHAR(80) NOT NULL,
    parent_id BIGINT NULL,
    user_id BIGINT NOT NULL DEFAULT 0,
    author_name VARCHAR(191) NULL,
    content ${textType} NOT NULL,
    status INTEGER NOT NULL DEFAULT 1,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NULL
  )`);
  try { await pool.query(`ALTER TABLE librepad_comments ADD COLUMN author_name VARCHAR(191) NULL`); } catch {}
}

function mapComment(row) {
  return {
    id: Number(row.id), conversationId: row.conversation_id, parentId: row.parent_id == null ? null : Number(row.parent_id),
    userId: Number(row.user_id || 0), authorName: row.author_name || null, content: row.content || '', status: Number(row.status),
    createdAt: dateForClient(row.created_at), updatedAt: dateForClient(row.updated_at)
  };
}

async function queryRows(sql, params = []) {
  const { driver: d, conn } = await db();
  if (d === 'sqlite') return conn.prepare(sql.replace(/\$(\d+)/g, '?')).all(...params);
  if (d === 'mysql') return (await conn.execute(sql.replace(/\$(\d+)/g, '?'), params))[0];
  return (await conn.query(sql, params)).rows;
}

async function execSql(sql, params = []) {
  const { driver: d, conn } = await db();
  if (d === 'sqlite') return conn.prepare(sql.replace(/\$(\d+)/g, '?')).run(...params);
  if (d === 'mysql') return conn.execute(sql.replace(/\$(\d+)/g, '?'), params);
  return conn.query(sql, params);
}

async function conversationPayload(conversationId) {
  const rows = await queryRows('SELECT * FROM librepad_conversations WHERE conversation_id = $1', [conversationId]);
  if (!rows[0]) return null;
  const comments = (await queryRows('SELECT * FROM librepad_comments WHERE conversation_id = $1 ORDER BY created_at ASC, id ASC', [conversationId])).map(mapComment);
  const row = rows[0];
  return {
    id: Number(row.id), conversationId: row.conversation_id, documentId: row.document_id || null,
    selectedText: row.selected_text || '', status: Number(row.status), createdBy: Number(row.created_by || 0),
    createdAt: dateForClient(row.created_at), resolvedAt: dateForClient(row.resolved_at), comments
  };
}

async function ensureConversation({ conversationId, documentId, selectedText, userId }) {
  const existing = await conversationPayload(conversationId);
  if (existing) return;
  await execSql('INSERT INTO librepad_conversations(conversation_id, document_id, selected_text, status, created_by, created_at) VALUES($1,$2,$3,$4,$5,$6)', [conversationId, documentId || null, selectedText || '', STATUS_ACTIVE, Number(userId || 0), nowSql()]);
}

function cleanUserName(value) {
  const name = String(value || '').replace(/<[^>]*>/g, '').trim();
  return name ? name.slice(0, 160) : null;
}

async function insertComment({ conversationId, parentId = null, userId = 0, userName = null, content }) {
  if (parentId != null) {
    const parent = await queryRows('SELECT id FROM librepad_comments WHERE id = $1 AND conversation_id = $2', [Number(parentId), conversationId]);
    if (!parent[0]) throw Object.assign(new Error('Parent comment not found'), { status: 404 });
  }
  await execSql('INSERT INTO librepad_comments(comment_uid, conversation_id, parent_id, user_id, author_name, content, status, created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [uid('comment'), conversationId, parentId == null ? null : Number(parentId), Number(userId || 0), cleanUserName(userName), content, STATUS_ACTIVE, nowSql()]);
}

export function registerLibrePadApi(app) {
  app.all('/api.php', async (req, res) => {
    try {
      const data = { ...req.query, ...(req.body || {}) };
      const action = String(data.action || '');
      if (action === 'health') {
        await db();
        return res.json({ success: true, data: { ok: true, backend: 'node', driver: driver(), model: 'conversation-with-comments' }, error: null });
      }

      if (action === 'add_comment' || action === 'create_thread') {
        const conversationId = String(data.conversationId || data.anchorUid || '').trim();
        if (!conversationId) throw Object.assign(new Error('Missing field: conversationId'), { status: 422 });
        const content = String(data.content || '').trim();
        if (!content) throw Object.assign(new Error('Missing field: content'), { status: 422 });
        await ensureConversation({ conversationId, documentId: data.documentId || null, selectedText: String(data.selectedText || ''), userId: data.userId });
        await insertComment({ conversationId, parentId: data.parentId || null, userId: data.userId, userName: data.userName || data.authorName || null, content });
        return res.json({ success: true, data: await conversationPayload(conversationId), error: null });
      }

      if (action === 'reply') {
        await insertComment({ conversationId: String(data.conversationId), parentId: Number(data.parentId), userId: data.userId, userName: data.userName || data.authorName || null, content: String(data.content || '').trim() });
        return res.json({ success: true, data: await conversationPayload(String(data.conversationId)), error: null });
      }

      if (action === 'lookup_conversation' || action === 'lookup_anchor') {
        const conversationId = String(data.conversationId || data.anchorUid || '');
        const conversation = await conversationPayload(conversationId);
        if (!conversation) return res.status(404).json({ success: false, data: null, error: 'Conversation not found' });
        return res.json({ success: true, data: { conversationId, selectedText: conversation.selectedText, conversation, anchorUid: conversationId, threads: [] }, error: null });
      }

      if (action === 'list_document_conversations' || action === 'list_document_threads') {
        const documentId = String(data.documentId || '').trim();
        if (!documentId) throw Object.assign(new Error('documentId is required'), { status: 422 });
        const rows = await queryRows('SELECT conversation_id FROM librepad_conversations WHERE document_id = $1 ORDER BY created_at DESC, id DESC', [documentId]);
        const conversations = [];
        for (const row of rows) conversations.push(await conversationPayload(row.conversation_id));
        return res.json({ success: true, data: { conversations, threads: [] }, error: null });
      }

      if (action === 'edit_comment') {
        await execSql('UPDATE librepad_comments SET content = $1, updated_at = $2 WHERE id = $3 AND status != $4', [String(data.content || '').trim(), nowSql(), Number(data.commentId), STATUS_DELETED]);
        const rows = await queryRows('SELECT * FROM librepad_comments WHERE id = $1', [Number(data.commentId)]);
        return res.json({ success: true, data: mapComment(rows[0]), error: null });
      }

      if (action === 'delete_comment') {
        await execSql('UPDATE librepad_comments SET status = $1, updated_at = $2 WHERE id = $3', [STATUS_DELETED, nowSql(), Number(data.commentId)]);
        return res.json({ success: true, data: { ok: true }, error: null });
      }

      if (action === 'resolve_comment') {
        const status = Number(data.status || STATUS_RESOLVED);
        await execSql('UPDATE librepad_comments SET status = $1, updated_at = $2 WHERE id = $3', [status, nowSql(), Number(data.commentId)]);
        const rows = await queryRows('SELECT * FROM librepad_comments WHERE id = $1', [Number(data.commentId)]);
        return res.json({ success: true, data: mapComment(rows[0]), error: null });
      }

      return res.status(404).json({ success: false, data: null, error: 'Unknown action' });
    } catch (error) {
      return res.status(error.status || 500).json({ success: false, data: null, error: error.message || 'Server error' });
    }
  });
}
