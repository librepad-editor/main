from __future__ import annotations

import os
import re
import sqlite3
import time
from datetime import datetime, timezone
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from flask import Blueprint, jsonify, request

STATUS_ACTIVE = 1
STATUS_RESOLVED = 2
STATUS_DELETED = 3

api = Blueprint('librepad_api', __name__)


def now_sql() -> str:
    # SQL-friendly UTC datetime for MySQL DATETIME / PostgreSQL TIMESTAMP.
    # API responses are converted back to ISO UTC by date_for_client().
    return datetime.now(timezone.utc).replace(microsecond=0).strftime('%Y-%m-%d %H:%M:%S')


def date_for_client(value):
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace('+00:00', 'Z')
    s = str(value).strip()
    if not s:
        return None
    if s.upper().endswith('Z'):
        return s
    if ' ' in s:
        s = s.replace(' ', 'T', 1)
    time_part = s.split('T', 1)[1] if 'T' in s else ''
    if 'T' in s and '+' not in time_part and '-' not in time_part:
        return s + 'Z'
    return s


def uid(prefix: str) -> str:
    return f'{prefix}_{uuid.uuid4().hex[:24]}'


def db_driver() -> str:
    return os.getenv('LIBREPAD_DB_DRIVER', 'sqlite').lower()


def get_conn():
    driver = db_driver()
    if driver == 'mysql':
        import pymysql
        conn = pymysql.connect(
            host=os.getenv('LIBREPAD_DB_HOST', '127.0.0.1'),
            port=int(os.getenv('LIBREPAD_DB_PORT', '3306')),
            user=os.getenv('LIBREPAD_DB_USER', 'root'),
            password=os.getenv('LIBREPAD_DB_PASS', ''),
            database=os.getenv('LIBREPAD_DB_NAME', 'librepad'),
            charset='utf8mb4',
            cursorclass=pymysql.cursors.DictCursor,
            autocommit=True,
        )
        bootstrap(conn, 'mysql')
        return conn, 'mysql'
    if driver == 'postgres':
        import psycopg2
        import psycopg2.extras
        conn = psycopg2.connect(
            host=os.getenv('LIBREPAD_DB_HOST', '127.0.0.1'),
            port=int(os.getenv('LIBREPAD_DB_PORT', '5432')),
            user=os.getenv('LIBREPAD_DB_USER', 'postgres'),
            password=os.getenv('LIBREPAD_DB_PASS', ''),
            dbname=os.getenv('LIBREPAD_DB_NAME', 'librepad'),
            cursor_factory=psycopg2.extras.RealDictCursor,
        )
        conn.autocommit = True
        bootstrap(conn, 'postgres')
        return conn, 'postgres'

    path = Path(os.getenv('LIBREPAD_SQLITE_PATH', 'librepad.sqlite'))
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    bootstrap(conn, 'sqlite')
    return conn, 'sqlite'


def execute(conn, sql: str, params: tuple = (), fetch: bool = False) -> List[Dict[str, Any]]:
    driver = db_driver()
    if driver == 'mysql':
        sql = re.sub(r'\$(\d+)', '%s', sql)
    elif driver == 'postgres':
        sql = re.sub(r'\$(\d+)', '%s', sql)
    else:
        sql = re.sub(r'\$(\d+)', '?', sql)
    cur = conn.cursor()
    cur.execute(sql, params)
    if fetch:
        rows = cur.fetchall()
        return [dict(r) for r in rows]
    return []


def bootstrap(conn, driver: str) -> None:
    if os.getenv('LIBREPAD_AUTO_MIGRATE', '1') == '0':
        return
    if driver == 'sqlite':
        conn.executescript('''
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
  updated_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_lp_comments_conversation ON librepad_comments(conversation_id);
''')
        try:
            conn.execute('ALTER TABLE librepad_comments ADD COLUMN author_name TEXT NULL')
        except Exception:
            pass
        return
    auto_inc = 'BIGINT AUTO_INCREMENT PRIMARY KEY' if driver == 'mysql' else 'BIGSERIAL PRIMARY KEY'
    text_type = 'LONGTEXT' if driver == 'mysql' else 'TEXT'
    execute(conn, f'''CREATE TABLE IF NOT EXISTS librepad_conversations (
      id {auto_inc}, conversation_id VARCHAR(80) NOT NULL UNIQUE, document_id VARCHAR(191) NULL,
      selected_text {text_type} NOT NULL, status INTEGER NOT NULL DEFAULT 1, created_by BIGINT NOT NULL DEFAULT 0,
      created_at VARCHAR(32) NOT NULL, updated_at VARCHAR(32) NULL, resolved_at VARCHAR(32) NULL, deleted_at VARCHAR(32) NULL
    )''')
    execute(conn, f'''CREATE TABLE IF NOT EXISTS librepad_comments (
      id {auto_inc}, comment_uid VARCHAR(80) NOT NULL UNIQUE, conversation_id VARCHAR(80) NOT NULL,
      parent_id BIGINT NULL, user_id BIGINT NOT NULL DEFAULT 0, author_name VARCHAR(191) NULL, content {text_type} NOT NULL,
      status INTEGER NOT NULL DEFAULT 1, created_at VARCHAR(32) NOT NULL, updated_at VARCHAR(32) NULL
    )''')
    try:
        execute(conn, 'ALTER TABLE librepad_comments ADD COLUMN author_name VARCHAR(191) NULL')
    except Exception:
        pass


def response(success: bool, data=None, status: int = 200, error: Optional[str] = None):
    return jsonify({'success': success, 'data': data, 'error': error}), status


def request_data() -> Dict[str, Any]:
    data: Dict[str, Any] = dict(request.args)
    if request.is_json:
        data.update(request.get_json(silent=True) or {})
    data.update(request.form.to_dict())
    return data


def map_comment(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        'id': int(row['id']), 'conversationId': row['conversation_id'],
        'parentId': None if row.get('parent_id') is None else int(row['parent_id']),
        'userId': int(row.get('user_id') or 0), 'authorName': row.get('author_name'), 'content': row.get('content') or '',
        'status': int(row.get('status') or 1), 'createdAt': date_for_client(row.get('created_at')), 'updatedAt': date_for_client(row.get('updated_at'))
    }


def conversation_payload(conn, conversation_id: str) -> Optional[Dict[str, Any]]:
    rows = execute(conn, 'SELECT * FROM librepad_conversations WHERE conversation_id = $1', (conversation_id,), True)
    if not rows:
        return None
    row = rows[0]
    comments = [map_comment(r) for r in execute(conn, 'SELECT * FROM librepad_comments WHERE conversation_id = $1 ORDER BY created_at ASC, id ASC', (conversation_id,), True)]
    return {
        'id': int(row['id']), 'conversationId': row['conversation_id'], 'documentId': row.get('document_id'),
        'selectedText': row.get('selected_text') or '', 'status': int(row.get('status') or 1),
        'createdBy': int(row.get('created_by') or 0), 'createdAt': date_for_client(row.get('created_at')), 'resolvedAt': date_for_client(row.get('resolved_at')),
        'comments': comments,
    }


def ensure_conversation(conn, conversation_id: str, document_id, selected_text: str, user_id: int):
    if conversation_payload(conn, conversation_id):
        return
    execute(conn, 'INSERT INTO librepad_conversations(conversation_id, document_id, selected_text, status, created_by, created_at) VALUES($1,$2,$3,$4,$5,$6)', (conversation_id, document_id, selected_text, STATUS_ACTIVE, user_id, now_sql()))


def clean_user_name(value) -> Optional[str]:
    name = str(value or '').strip()
    return name[:160] if name else None

def insert_comment(conn, conversation_id: str, parent_id, user_id: int, user_name, content: str):
    if parent_id not in (None, '', 'null'):
        parent_rows = execute(conn, 'SELECT id FROM librepad_comments WHERE id = $1 AND conversation_id = $2', (int(parent_id), conversation_id), True)
        if not parent_rows:
            raise ValueError('Parent comment not found')
        parent_id = int(parent_id)
    else:
        parent_id = None
    execute(conn, 'INSERT INTO librepad_comments(comment_uid, conversation_id, parent_id, user_id, author_name, content, status, created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', (uid('comment'), conversation_id, parent_id, user_id, clean_user_name(user_name), content, STATUS_ACTIVE, now_sql()))


@api.route('/api.php', methods=['GET', 'POST', 'OPTIONS'])
def api_handler():
    if request.method == 'OPTIONS':
        return response(True, {'ok': True})
    try:
        data = request_data()
        action = str(data.get('action', ''))
        conn, driver = get_conn()
        if action == 'health':
            return response(True, {'ok': True, 'backend': 'python', 'driver': driver, 'model': 'conversation-with-comments'})
        if action in ('add_comment', 'create_thread'):
            conversation_id = str(data.get('conversationId') or data.get('anchorUid') or '').strip()
            content = str(data.get('content') or '').strip()
            if not conversation_id or not content:
                return response(False, None, 422, 'Missing conversationId or content')
            ensure_conversation(conn, conversation_id, data.get('documentId'), str(data.get('selectedText') or ''), int(data.get('userId') or 0))
            insert_comment(conn, conversation_id, data.get('parentId'), int(data.get('userId') or 0), data.get('userName') or data.get('authorName'), content)
            return response(True, conversation_payload(conn, conversation_id))
        if action == 'reply':
            conversation_id = str(data.get('conversationId') or '')
            insert_comment(conn, conversation_id, data.get('parentId'), int(data.get('userId') or 0), data.get('userName') or data.get('authorName'), str(data.get('content') or '').strip())
            return response(True, conversation_payload(conn, conversation_id))
        if action in ('lookup_conversation', 'lookup_anchor'):
            conversation_id = str(data.get('conversationId') or data.get('anchorUid') or '')
            conv = conversation_payload(conn, conversation_id)
            if not conv:
                return response(False, None, 404, 'Conversation not found')
            return response(True, {'conversationId': conversation_id, 'selectedText': conv['selectedText'], 'conversation': conv, 'anchorUid': conversation_id, 'threads': []})
        if action in ('list_document_conversations', 'list_document_threads'):
            document_id = str(data.get('documentId') or '').strip()
            if not document_id:
                return response(False, None, 422, 'documentId is required')
            rows = execute(conn, 'SELECT conversation_id FROM librepad_conversations WHERE document_id = $1 ORDER BY created_at DESC, id DESC', (document_id,), True)
            return response(True, {'conversations': [conversation_payload(conn, r['conversation_id']) for r in rows], 'threads': []})
        if action == 'edit_comment':
            execute(conn, 'UPDATE librepad_comments SET content = $1, updated_at = $2 WHERE id = $3 AND status != $4', (str(data.get('content') or '').strip(), now_sql(), int(data.get('commentId') or 0), STATUS_DELETED))
            rows = execute(conn, 'SELECT * FROM librepad_comments WHERE id = $1', (int(data.get('commentId') or 0),), True)
            return response(True, map_comment(rows[0]) if rows else None)
        if action == 'delete_comment':
            execute(conn, 'UPDATE librepad_comments SET status = $1, updated_at = $2 WHERE id = $3', (STATUS_DELETED, now_sql(), int(data.get('commentId') or 0)))
            return response(True, {'ok': True})
        if action == 'resolve_comment':
            execute(conn, 'UPDATE librepad_comments SET status = $1, updated_at = $2 WHERE id = $3', (int(data.get('status') or STATUS_RESOLVED), now_sql(), int(data.get('commentId') or 0)))
            rows = execute(conn, 'SELECT * FROM librepad_comments WHERE id = $1', (int(data.get('commentId') or 0),), True)
            return response(True, map_comment(rows[0]) if rows else None)
        return response(False, None, 404, 'Unknown action')
    except Exception as exc:
        return response(False, None, 500, str(exc))
