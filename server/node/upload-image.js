import multer from 'multer';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';

const allowedMime = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const allowedExt = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);
const maxSize = Number(process.env.LIBREPAD_MAX_IMAGE_SIZE || 10 * 1024 * 1024);

function safePart(value) {
  return String(value || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'default';
}

function publicBase(req) {
  return process.env.LIBREPAD_PUBLIC_PATH || '';
}

export function registerLibrePadUpload(app) {
  const root = process.env.LIBREPAD_UPLOAD_DIR || join(process.cwd(), 'uploads', 'images');
  const storage = multer.diskStorage({
    destination(req, file, cb) {
      const bucket = safePart(req.body?.documentId || req.body?.organizationId || 'default');
      const dir = join(root, bucket);
      mkdirSync(dir, { recursive: true });
      req.librepadUploadBucket = bucket;
      cb(null, dir);
    },
    filename(req, file, cb) {
      const ext = extname(file.originalname || '').toLowerCase();
      cb(null, `${Date.now()}_${randomBytes(8).toString('hex')}${ext || '.bin'}`);
    }
  });

  const upload = multer({
    storage,
    limits: { fileSize: maxSize },
    fileFilter(req, file, cb) {
      const ext = extname(file.originalname || '').toLowerCase();
      if (!allowedMime.has(file.mimetype) || !allowedExt.has(ext)) return cb(new Error('Invalid image type'));
      cb(null, true);
    }
  });

  app.post('/upload-image.php', upload.single('image'), (req, res) => {
    if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded' });
    const bucket = req.librepadUploadBucket || 'default';
    const url = `${publicBase(req)}/uploads/images/${bucket}/${req.file.filename}`.replace(/\/+/g, '/');
    return res.json({ success: true, data: { url, filename: req.file.filename, size: req.file.size }, url, filename: req.file.filename, size: req.file.size });
  });

  app.use('/uploads/images', (req, res, next) => {
    next();
  });
}
