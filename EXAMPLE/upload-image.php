<?php
declare(strict_types=1);

ini_set('display_errors', '0');
error_reporting(E_ALL);
set_error_handler(static function ($severity, $message, $file, $line) {
    if (!(error_reporting() & $severity)) return false;
    throw new ErrorException($message, 0, $severity, $file, $line);
});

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
header('Access-Control-Allow-Methods: POST, OPTIONS');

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

        list($key, $value) = explode('=', $line, 2);
        $key = trim($key);
        $value = trim(trim($value), "\"'");

        if ($key === '') continue;
        if (getenv($key) === false) {
            putenv($key . '=' . $value);
            $_ENV[$key] = $value;
        }
    }
}

function sanitize_segment($value, $fallback = 'default') {
    $value = trim((string)$value);
    if ($value === '') return $fallback;
    $value = preg_replace('~[^a-zA-Z0-9_-]+~', '-', $value);
    $value = trim((string)$value, '-_');
    return $value === '' ? $fallback : $value;
}

function json_success(array $payload): void {
    echo json_encode(array_merge(['success' => true], $payload), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_fail(string $message, int $status = 400): void {
    http_response_code($status);
    echo json_encode(['success' => false, 'error' => $message], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function resolve_upload_dir(string $uploadDirValue): string {
    if (lp_is_absolute_path($uploadDirValue)) return rtrim($uploadDirValue, "\\/");
    return __DIR__ . DIRECTORY_SEPARATOR . trim(str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $uploadDirValue), DIRECTORY_SEPARATOR);
}

function public_upload_base(string $uploadDirValue): string {
    $explicit = getenv('LIBREPAD_UPLOAD_URL');
    if ($explicit !== false && trim($explicit) !== '') {
        return rtrim((string)$explicit, '/');
    }

    $scriptDir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
    $scriptDir = rtrim($scriptDir, '/');
    if ($scriptDir === '.' || $scriptDir === '/') $scriptDir = '';

    if (lp_is_absolute_path($uploadDirValue)) {
        // Absolute filesystem path cannot be converted safely to a public URL.
        // Set LIBREPAD_UPLOAD_URL in .env for this case.
        return $scriptDir . '/uploads/images';
    }

    return $scriptDir . '/' . trim(str_replace('\\', '/', $uploadDirValue), '/');
}

function optimize_image(string $filepath, string $mime): void {
    if ($mime === 'image/jpeg' && function_exists('imagecreatefromjpeg') && function_exists('imagejpeg')) {
        $image = @imagecreatefromjpeg($filepath);
        if ($image) {
            @imagejpeg($image, $filepath, 85);
            @imagedestroy($image);
        }
    }

    if ($mime === 'image/png' && function_exists('imagecreatefrompng') && function_exists('imagepng')) {
        $image = @imagecreatefrompng($filepath);
        if ($image) {
            if (function_exists('imagesavealpha')) @imagesavealpha($image, true);
            @imagepng($image, $filepath, 6);
            @imagedestroy($image);
        }
    }
}

load_env_file(__DIR__ . '/.env');

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        json_fail('Only POST method allowed', 405);
    }

    if (!isset($_FILES['image']) || !is_array($_FILES['image']) || !is_uploaded_file($_FILES['image']['tmp_name'])) {
        json_fail('No image uploaded');
    }

    $file = $_FILES['image'];
    if ((int)$file['error'] !== UPLOAD_ERR_OK) {
        json_fail('Upload error: ' . (int)$file['error']);
    }

    $maxBytes = (int)(getenv('LIBREPAD_MAX_IMAGE_BYTES') ?: (10 * 1024 * 1024));
    if ((int)$file['size'] > $maxBytes) {
        json_fail('File too large. Maximum size: ' . round($maxBytes / 1024 / 1024, 1) . 'MB');
    }

    if (!class_exists('finfo')) {
        json_fail('PHP fileinfo extension is required', 500);
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = (string)$finfo->file($file['tmp_name']);
    $allowedMimeToExt = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/gif' => 'gif',
        'image/webp' => 'webp',
    ];

    if (!isset($allowedMimeToExt[$mime])) {
        json_fail('Invalid file type. Allowed: JPEG, PNG, GIF, WebP');
    }

    $originalExt = strtolower((string)pathinfo((string)$file['name'], PATHINFO_EXTENSION));
    $allowedExt = ['jpg', 'jpeg', 'png', 'gif', 'webp'];
    if (!in_array($originalExt, $allowedExt, true)) {
        json_fail('Invalid file extension');
    }

    $dimensions = @getimagesize($file['tmp_name']);
    if (!$dimensions) {
        json_fail('File is not a valid image');
    }

    $uploadDirValue = getenv('LIBREPAD_UPLOAD_DIR') ?: 'uploads/images';
    $organizationId = sanitize_segment($_POST['organizationId'] ?? $_POST['documentId'] ?? 'default');
    $userId = sanitize_segment($_POST['userId'] ?? 'anonymous', 'anonymous');

    $baseDir = resolve_upload_dir((string)$uploadDirValue);
    $targetDir = $baseDir . DIRECTORY_SEPARATOR . $organizationId;
    if (!is_dir($targetDir) && !mkdir($targetDir, 0775, true) && !is_dir($targetDir)) {
        json_fail('Cannot create upload directory: ' . $targetDir, 500);
    }

    $extension = $allowedMimeToExt[$mime];
    $filename = time() . '_' . bin2hex(random_bytes(8)) . '.' . $extension;
    $filepath = $targetDir . DIRECTORY_SEPARATOR . $filename;

    if (!move_uploaded_file($file['tmp_name'], $filepath)) {
        json_fail('Failed to move uploaded file', 500);
    }

    optimize_image($filepath, $mime);

    $baseUrl = public_upload_base((string)$uploadDirValue);
    $url = rtrim($baseUrl, '/') . '/' . rawurlencode($organizationId) . '/' . rawurlencode($filename);

    json_success([
        'id' => uniqid('img_', true),
        'url' => $url,
        'filename' => $filename,
        'originalName' => (string)$file['name'],
        'mimeType' => $mime,
        'size' => filesize($filepath),
        'width' => (int)$dimensions[0],
        'height' => (int)$dimensions[1],
        'dimensions' => [(int)$dimensions[0], (int)$dimensions[1]],
        'userId' => $userId,
        'organizationId' => $organizationId,
    ]);
} catch (Throwable $e) {
    json_fail($e->getMessage(), 500);
}
