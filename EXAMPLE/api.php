<?php
declare(strict_types=1);

ini_set('display_errors', '0');
error_reporting(E_ALL);
set_error_handler(static function ($severity, $message, $file, $line) {
    if (!(error_reporting() & $severity)) return false;
    throw new ErrorException($message, 0, $severity, $file, $line);
});

const LP_STATUS_ACTIVE = 1;
const LP_STATUS_RESOLVED = 2;
const LP_STATUS_DELETED = 3;

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '') {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
} else {
    header('Access-Control-Allow-Origin: *');
}
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Headers: Content-Type, Accept');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit;
}

function lp_starts_with($haystack, $needle) {
    return $needle === '' || strpos((string)$haystack, (string)$needle) === 0;
}

function lp_contains($haystack, $needle) {
    return $needle === '' || strpos((string)$haystack, (string)$needle) !== false;
}

function lp_is_absolute_path($path) {
    $path = (string)$path;
    if ($path === '') return false;
    $first = substr($path, 0, 1);
    if ($first === '/' || $first === '\\') return true;
    return strlen($path) >= 3
        && ctype_alpha($path[0])
        && $path[1] === ':'
        && ($path[2] === '\\' || $path[2] === '/');
}

function load_env_file(string $path): void {
    if (!is_file($path) || !is_readable($path)) return;

    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if (!$lines) return;

    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || lp_starts_with($line, '#')) continue;
        if (!lp_contains($line, '=')) continue;

        [$key, $value] = explode('=', $line, 2);
        $key = trim($key);
        $value = trim(trim($value), "\"'");

        if ($key === '') continue;
        if (getenv($key) === false) {
            putenv($key . '=' . $value);
            $_ENV[$key] = $value;
        }
    }
}

load_env_file(__DIR__ . '/.env');

function json_response(bool $success, $data = null, int $status = 200, ?string $error = null): void {
    http_response_code($status);
    echo json_encode([
        'success' => $success,
        'data' => $data,
        'error' => $error,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function input(): array {
    $raw = file_get_contents('php://input') ?: '';
    $json = [];

    if (trim($raw) !== '') {
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            json_response(false, null, 400, 'Invalid JSON request body');
        }
        $json = $decoded;
    }

    return array_merge($_GET, $_POST, $json);
}

function require_string(array $data, string $key): string {
    $value = trim((string)($data[$key] ?? ''));
    if ($value === '') json_response(false, null, 422, "Missing field: {$key}");
    return $value;
}

function optional_document_id(array $data): ?string {
    if (!array_key_exists('documentId', $data)) return null;
    $value = trim((string)$data['documentId']);
    return $value === '' ? null : $value;
}

function user_id(array $data): int {
    return max(0, (int)($data['userId'] ?? 0));
}

function now_sql(): string {
    // SQL-friendly UTC datetime. MySQL DATETIME does not accept ISO 8601 values like
    // 2026-05-30T08:49:36Z in strict mode, so we store YYYY-MM-DD HH:MM:SS.
    // API responses are converted back to ISO UTC by date_for_client().
    return gmdate('Y-m-d H:i:s');
}

function date_for_client($value): ?string {
    if ($value === null) return null;
    $s = trim((string)$value);
    if ($s === '') return null;

    // Already ISO UTC or offset datetime.
    $last = strtoupper(substr($s, -1));
    if ($last === 'Z') return $s;

    // Convert common SQL DATETIME/TIMESTAMP format to browser-safe UTC ISO.
    if (strpos($s, ' ') !== false) {
        $s = str_replace(' ', 'T', $s);
    }

    // If value has a date/time separator and no explicit timezone after time part, append Z.
    $timePart = '';
    $tPos = strpos($s, 'T');
    if ($tPos !== false) {
        $timePart = substr($s, $tPos + 1);
    }

    if ($tPos !== false && strpos($timePart, '+') === false && strpos($timePart, '-') === false) {
        return $s . 'Z';
    }

    return $s;
}

function uid(string $prefix): string {
    return $prefix . '_' . bin2hex(random_bytes(12));
}

function default_sqlite_dsn(): string {
    return 'sqlite:' . __DIR__ . DIRECTORY_SEPARATOR . 'librepad.sqlite';
}


function configured_dsn(): string {
    return getenv('LIBREPAD_DB_DSN') ?: default_sqlite_dsn();
}

function dsn_driver_from_string(string $dsn): string {
    $pos = strpos($dsn, ':');
    return $pos === false ? 'unknown' : strtolower(substr($dsn, 0, $pos));
}

function health_payload(): array {
    $dsn = configured_dsn();
    $configuredDriver = dsn_driver_from_string($dsn);
    $availableDrivers = PDO::getAvailableDrivers();

    $payload = [
        'ok' => true,
        'phpVersion' => PHP_VERSION,
        'configuredDriver' => $configuredDriver,
        'availablePdoDrivers' => $availableDrivers,
        'documentIdRequired' => false,
        'model' => 'conversation-with-comments',
        'db' => [
            'ok' => false,
            'driver' => null,
            'error' => null,
        ],
    ];

    try {
        $pdo = pdo();
        $payload['db'] = [
            'ok' => true,
            'driver' => $pdo->getAttribute(PDO::ATTR_DRIVER_NAME),
            'error' => null,
        ];
    } catch (Throwable $e) {
        $payload['db']['error'] = $e->getMessage();
    }

    return $payload;
}

function pdo(): PDO {
    $dsn = getenv('LIBREPAD_DB_DSN') ?: default_sqlite_dsn();
    $user = getenv('LIBREPAD_DB_USER') ?: null;
    $pass = getenv('LIBREPAD_DB_PASS') ?: null;

    if (lp_starts_with($dsn, 'sqlite:')) {
        $path = substr($dsn, strlen('sqlite:'));
        if ($path !== ':memory:') {
            $isAbsolute = lp_is_absolute_path($path);
            if (!$isAbsolute) {
                $path = __DIR__ . DIRECTORY_SEPARATOR . $path;
                $dsn = 'sqlite:' . $path;
            }

            $dir = dirname($path);
            if ($dir !== '' && !is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
                throw new RuntimeException('Cannot create SQLite directory: ' . $dir);
            }
        }
    }

    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);

    bootstrap_schema($pdo);
    ensure_runtime_columns($pdo);
    return $pdo;
}

function bootstrap_schema(PDO $pdo): void {
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    $auto = getenv('LIBREPAD_AUTO_MIGRATE');
    $shouldRun = $auto === '1' || ($auto === false && $driver === 'sqlite');
    if (!$shouldRun) return;

    $files = [
        'sqlite' => __DIR__ . '/schema.sqlite.sql',
        'mysql' => __DIR__ . '/schema.mysql.sql',
        'pgsql' => __DIR__ . '/schema.postgres.sql',
    ];

    $file = $files[$driver] ?? null;
    if (!$file || !is_file($file)) return;

    $schema = file_get_contents($file);
    if ($schema) $pdo->exec($schema);
}


function ensure_runtime_columns(PDO $pdo): void {
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if (!table_has_column($pdo, 'librepad_comments', 'author_name')) {
        if ($driver === 'mysql') {
            $pdo->exec('ALTER TABLE librepad_comments ADD COLUMN author_name VARCHAR(191) NULL AFTER user_id');
        } elseif ($driver === 'pgsql') {
            $pdo->exec('ALTER TABLE librepad_comments ADD COLUMN author_name VARCHAR(191) NULL');
        } else {
            $pdo->exec('ALTER TABLE librepad_comments ADD COLUMN author_name TEXT NULL');
        }
    }
}

function table_has_column(PDO $pdo, string $table, string $column): bool {
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'sqlite') {
        $rows = $pdo->query('PRAGMA table_info(' . $table . ')')->fetchAll();
        foreach ($rows as $row) {
            if (strtolower((string)$row['name']) === strtolower($column)) return true;
        }
        return false;
    }

    if ($driver === 'mysql') {
        $stmt = $pdo->prepare('SHOW COLUMNS FROM `' . $table . '` LIKE :column_name');
        $stmt->execute(['column_name' => $column]);
        return (bool)$stmt->fetch();
    }

    if ($driver === 'pgsql') {
        $stmt = $pdo->prepare('SELECT 1 FROM information_schema.columns WHERE table_name = :table_name AND column_name = :column_name LIMIT 1');
        $stmt->execute(['table_name' => $table, 'column_name' => $column]);
        return (bool)$stmt->fetchColumn();
    }

    return true;
}

function optional_user_name(array $data): ?string {
    $raw = trim((string)($data['userName'] ?? $data['authorName'] ?? ''));
    if ($raw === '') return null;
    $clean = trim(strip_tags($raw));
    if ($clean === '') return null;
    if (function_exists('mb_substr')) return mb_substr($clean, 0, 160);
    return substr($clean, 0, 160);
}

function camel_comment(array $row): array {
    return [
        'id' => (int)$row['id'],
        'conversationId' => (string)$row['conversation_id'],
        'parentId' => $row['parent_id'] === null ? null : (int)$row['parent_id'],
        'userId' => (int)$row['user_id'],
        'authorName' => $row['author_name'] ?? null,
        'content' => (string)$row['content'],
        'status' => (int)$row['status'],
        'createdAt' => date_for_client($row['created_at']),
        'updatedAt' => date_for_client($row['updated_at'] ?? null),
    ];
}

function comments_for_conversation(PDO $pdo, string $conversationId): array {
    $stmt = $pdo->prepare('SELECT * FROM librepad_comments WHERE conversation_id = :conversation_id ORDER BY created_at ASC, id ASC');
    $stmt->execute(['conversation_id' => $conversationId]);
    return array_map('camel_comment', $stmt->fetchAll());
}

function camel_conversation(PDO $pdo, array $row): array {
    return [
        'id' => (int)$row['id'],
        'conversationId' => (string)$row['conversation_id'],
        'documentId' => $row['document_id'] ?? null,
        'selectedText' => (string)$row['selected_text'],
        'status' => (int)$row['status'],
        'createdBy' => (int)$row['created_by'],
        'createdAt' => date_for_client($row['created_at']),
        'resolvedAt' => date_for_client($row['resolved_at'] ?? null),
        'comments' => comments_for_conversation($pdo, (string)$row['conversation_id']),
    ];
}

function conversation_row(PDO $pdo, string $conversationId): ?array {
    $stmt = $pdo->prepare('SELECT * FROM librepad_conversations WHERE conversation_id = :conversation_id');
    $stmt->execute(['conversation_id' => $conversationId]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function ensure_conversation(PDO $pdo, string $conversationId, ?string $documentId, string $selectedText, int $userId): void {
    $row = conversation_row($pdo, $conversationId);
    if ($row) {
        if ((string)($row['selected_text'] ?? '') === '' && $selectedText !== '') {
            $stmt = $pdo->prepare('UPDATE librepad_conversations SET selected_text = :selected_text, updated_at = :updated_at WHERE conversation_id = :conversation_id');
            $stmt->execute([
                'selected_text' => $selectedText,
                'updated_at' => now_sql(),
                'conversation_id' => $conversationId,
            ]);
        }
        return;
    }

    $stmt = $pdo->prepare('INSERT INTO librepad_conversations(conversation_id, document_id, selected_text, status, created_by, created_at) VALUES(:conversation_id, :document_id, :selected_text, :status, :created_by, :created_at)');
    $stmt->execute([
        'conversation_id' => $conversationId,
        'document_id' => $documentId,
        'selected_text' => $selectedText,
        'status' => LP_STATUS_ACTIVE,
        'created_by' => $userId,
        'created_at' => now_sql(),
    ]);
}

function validate_parent(PDO $pdo, string $conversationId, ?int $parentId): void {
    if ($parentId === null) return;
    $stmt = $pdo->prepare('SELECT id FROM librepad_comments WHERE id = :id AND conversation_id = :conversation_id');
    $stmt->execute(['id' => $parentId, 'conversation_id' => $conversationId]);
    if (!$stmt->fetchColumn()) json_response(false, null, 404, 'Parent comment not found');
}

function insert_comment(PDO $pdo, string $conversationId, ?int $parentId, int $userId, ?string $authorName, string $content): array {
    validate_parent($pdo, $conversationId, $parentId);

    $commentUid = uid('comment');
    $stmt = $pdo->prepare('INSERT INTO librepad_comments(comment_uid, conversation_id, parent_id, user_id, author_name, content, status, created_at) VALUES(:comment_uid, :conversation_id, :parent_id, :user_id, :author_name, :content, :status, :created_at)');
    $stmt->execute([
        'comment_uid' => $commentUid,
        'conversation_id' => $conversationId,
        'parent_id' => $parentId,
        'user_id' => $userId,
        'author_name' => $authorName,
        'content' => $content,
        'status' => LP_STATUS_ACTIVE,
        'created_at' => now_sql(),
    ]);

    $stmt = $pdo->prepare('SELECT * FROM librepad_comments WHERE comment_uid = :comment_uid');
    $stmt->execute(['comment_uid' => $commentUid]);
    return camel_comment($stmt->fetch());
}

function conversation_payload(PDO $pdo, string $conversationId): array {
    $row = conversation_row($pdo, $conversationId);
    if (!$row) json_response(false, null, 404, 'Conversation not found');
    return camel_conversation($pdo, $row);
}

try {
    $data = input();
    $action = (string)($data['action'] ?? '');

    if ($action === 'health') {
        json_response(true, health_payload());
    }

    $pdo = pdo();

    if ($action === 'add_comment' || $action === 'create_thread') {
        $conversationId = require_string($data, $action === 'create_thread' ? 'anchorUid' : 'conversationId');
        $selectedText = trim((string)($data['selectedText'] ?? ''));
        $content = require_string($data, 'content');
        $documentId = optional_document_id($data);
        $parentId = isset($data['parentId']) && $data['parentId'] !== null && $data['parentId'] !== '' ? (int)$data['parentId'] : null;
        $userId = user_id($data);

        $pdo->beginTransaction();
        ensure_conversation($pdo, $conversationId, $documentId, $selectedText, $userId);
        insert_comment($pdo, $conversationId, $parentId, $userId, optional_user_name($data), $content);
        $pdo->commit();

        json_response(true, conversation_payload($pdo, $conversationId));
    }

    if ($action === 'reply') {
        $conversationId = require_string($data, 'conversationId');
        $content = require_string($data, 'content');
        $parentId = isset($data['parentId']) && $data['parentId'] !== null && $data['parentId'] !== '' ? (int)$data['parentId'] : null;
        if ($parentId === null) json_response(false, null, 422, 'parentId is required for reply');

        insert_comment($pdo, $conversationId, $parentId, user_id($data), optional_user_name($data), $content);
        json_response(true, conversation_payload($pdo, $conversationId));
    }

    if ($action === 'lookup_conversation' || $action === 'lookup_anchor') {
        $conversationId = require_string($data, $action === 'lookup_anchor' ? 'anchorUid' : 'conversationId');
        $conversation = conversation_payload($pdo, $conversationId);
        json_response(true, [
            'conversationId' => $conversationId,
            'selectedText' => $conversation['selectedText'],
            'conversation' => $conversation,
            // Backward-compatible shape for older clients that used "threads".
            'anchorUid' => $conversationId,
            'threads' => [],
        ]);
    }

    if ($action === 'list_document_conversations' || $action === 'list_document_threads') {
        $documentId = optional_document_id($data);
        if ($documentId === null) json_response(false, null, 422, 'documentId is required for listing document conversations');

        $stmt = $pdo->prepare('SELECT * FROM librepad_conversations WHERE document_id = :document_id ORDER BY created_at DESC, id DESC');
        $stmt->execute(['document_id' => $documentId]);
        $conversations = [];
        foreach ($stmt->fetchAll() as $row) {
            $conversations[] = camel_conversation($pdo, $row);
        }
        json_response(true, ['conversations' => $conversations, 'threads' => []]);
    }

    if ($action === 'edit_comment') {
        $commentId = (int)($data['commentId'] ?? 0);
        $content = require_string($data, 'content');
        $stmt = $pdo->prepare('UPDATE librepad_comments SET content = :content, updated_at = :updated_at WHERE id = :id AND status != :deleted');
        $stmt->execute([
            'content' => $content,
            'updated_at' => now_sql(),
            'id' => $commentId,
            'deleted' => LP_STATUS_DELETED,
        ]);
        $stmt = $pdo->prepare('SELECT * FROM librepad_comments WHERE id = :id');
        $stmt->execute(['id' => $commentId]);
        $row = $stmt->fetch();
        if (!$row) json_response(false, null, 404, 'Comment not found');
        json_response(true, camel_comment($row));
    }

    if ($action === 'delete_comment') {
        $stmt = $pdo->prepare('UPDATE librepad_comments SET status = :status, updated_at = :updated_at WHERE id = :id');
        $stmt->execute([
            'status' => LP_STATUS_DELETED,
            'updated_at' => now_sql(),
            'id' => (int)($data['commentId'] ?? 0),
        ]);
        json_response(true, ['ok' => true]);
    }

    if ($action === 'resolve_comment') {
        $commentId = (int)($data['commentId'] ?? 0);
        $status = (int)($data['status'] ?? LP_STATUS_RESOLVED);
        if (!in_array($status, [LP_STATUS_ACTIVE, LP_STATUS_RESOLVED], true)) json_response(false, null, 422, 'Invalid status');
        $stmt = $pdo->prepare('UPDATE librepad_comments SET status = :status, updated_at = :updated_at WHERE id = :id');
        $stmt->execute([
            'status' => $status,
            'updated_at' => now_sql(),
            'id' => $commentId,
        ]);
        $stmt = $pdo->prepare('SELECT * FROM librepad_comments WHERE id = :id');
        $stmt->execute(['id' => $commentId]);
        $row = $stmt->fetch();
        if (!$row) json_response(false, null, 404, 'Comment not found');
        json_response(true, camel_comment($row));
    }

    if ($action === 'delete_conversation' || $action === 'delete_thread') {
        $conversationId = require_string($data, $action === 'delete_thread' ? 'anchorUid' : 'conversationId');
        $stmt = $pdo->prepare('UPDATE librepad_conversations SET status = :status, deleted_at = :deleted_at, updated_at = :updated_at WHERE conversation_id = :conversation_id');
        $stmt->execute([
            'status' => LP_STATUS_DELETED,
            'deleted_at' => now_sql(),
            'updated_at' => now_sql(),
            'conversation_id' => $conversationId,
        ]);
        json_response(true, ['ok' => true]);
    }

    json_response(false, null, 404, 'Unknown action');
} catch (Throwable $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    json_response(false, null, 500, $e->getMessage());
}
