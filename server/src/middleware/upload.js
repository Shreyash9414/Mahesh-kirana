import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { isCloudinaryConfigured, uploadBufferToCloudinary } from '../config/cloudinary.js';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

function ensureUploadsDir() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export const uploadProductImage = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max for mobile/desktop photos
  },
  fileFilter(_req, file, cb) {
    if (ALLOWED_MIME.has(file.mimetype)) {
      return cb(null, true);
    }
    return cb(new Error('Only JPG, PNG, WebP, or HEIC image files are allowed.'));
  },
});

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

/**
 * Persists an uploaded image buffer to Cloudinary (if configured) or local /uploads folder.
 */
export async function saveUploadedProductPhoto(file) {
  if (!file) return null;

  if (isCloudinaryConfigured()) {
    return uploadBufferToCloudinary(file.buffer);
  }

  ensureUploadsDir();
  const ext = MIME_TO_EXT[file.mimetype] || '.jpg';
  const filename = `product-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  await fs.promises.writeFile(fullPath, file.buffer);
  return {
    url: `/uploads/${filename}`,
    publicId: '',
  };
}

export async function deleteLocalUploadIfAny(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('/uploads/')) return;
  const filename = path.basename(imageUrl);
  const fullPath = path.join(UPLOADS_DIR, filename);
  try {
    if (fs.existsSync(fullPath)) {
      await fs.promises.unlink(fullPath);
    }
  } catch {
    // Non-fatal cleanup error
  }
}

