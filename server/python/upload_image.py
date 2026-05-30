from __future__ import annotations

import os
import re
import time
import uuid
from pathlib import Path
from flask import Blueprint, jsonify, request
from werkzeug.utils import secure_filename

upload = Blueprint('librepad_upload', __name__)
ALLOWED_EXT = {'.jpg', '.jpeg', '.png', '.gif', '.webp'}
ALLOWED_MIME = {'image/jpeg', 'image/png', 'image/gif', 'image/webp'}
MAX_SIZE = int(os.getenv('LIBREPAD_MAX_IMAGE_SIZE', str(10 * 1024 * 1024)))


def safe_part(value: str) -> str:
    return re.sub(r'[^a-zA-Z0-9_-]', '_', value or 'default')[:80] or 'default'


@upload.route('/upload-image.php', methods=['POST', 'OPTIONS'])
def upload_image():
    if request.method == 'OPTIONS':
        return jsonify({'success': True, 'data': {'ok': True}, 'error': None})
    file = request.files.get('image')
    if not file:
        return jsonify({'success': False, 'error': 'No file uploaded'}), 400
    if file.mimetype not in ALLOWED_MIME:
        return jsonify({'success': False, 'error': 'Invalid image type'}), 400
    original = secure_filename(file.filename or 'image')
    ext = Path(original).suffix.lower()
    if ext not in ALLOWED_EXT:
        return jsonify({'success': False, 'error': 'Invalid image extension'}), 400
    file.seek(0, os.SEEK_END)
    size = file.tell()
    file.seek(0)
    if size > MAX_SIZE:
        return jsonify({'success': False, 'error': 'File too large'}), 400
    bucket = safe_part(request.form.get('documentId') or request.form.get('organizationId') or 'default')
    root = Path(os.getenv('LIBREPAD_UPLOAD_DIR', 'uploads/images'))
    target_dir = root / bucket
    target_dir.mkdir(parents=True, exist_ok=True)
    filename = f'{int(time.time())}_{uuid.uuid4().hex[:16]}{ext}'
    file.save(target_dir / filename)
    public_path = os.getenv('LIBREPAD_PUBLIC_PATH', '').rstrip('/')
    url = f'{public_path}/uploads/images/{bucket}/{filename}'
    data = {'url': url, 'filename': filename, 'size': size}
    return jsonify({'success': True, 'data': data, **data})
