import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
export const MEDIA_ROOT = path.resolve(STORAGE_ROOT, 'media');
export const JOBS_ROOT = path.resolve(STORAGE_ROOT, 'jobs');

for (const dir of [STORAGE_ROOT, MEDIA_ROOT, JOBS_ROOT]) {
  fs.mkdirSync(dir, { recursive: true });
}

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export interface StoredMediaMeta {
  id: string;
  ownerId: string;
  filename: string;
  originalName: string;
  mimeType: string;
  kind: 'image' | 'audio' | 'video' | 'document';
  sizeBytes: number;
  createdAt: string;
}

export function isSafeId(id: string): boolean {
  return typeof id === 'string' && SAFE_ID_REGEX.test(id);
}

export function getUserMediaDir(uid: string): string {
  if (!isSafeId(uid)) throw new Error('Invalid user identifier.');
  const userDir = path.resolve(MEDIA_ROOT, uid);
  if (!userDir.startsWith(MEDIA_ROOT + path.sep)) {
    throw new Error('Invalid media directory path.');
  }
  fs.mkdirSync(userDir, { recursive: true });
  return userDir;
}

function getExtFromMime(mimeType: string, originalName?: string): string {
  const map: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'audio/wav': '.wav',
    'audio/x-wav': '.wav',
    'audio/wave': '.wav',
    'audio/mpeg': '.mp3',
    'audio/mp3': '.mp3',
    'audio/webm': '.webm',
    'audio/ogg': '.ogg',
    'audio/mp4': '.m4a',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
    'application/pdf': '.pdf',
    'text/plain': '.txt',
    'text/markdown': '.md',
  };
  if (map[mimeType]) return map[mimeType];
  if (originalName) {
    const ext = path.extname(originalName).toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.webp', '.wav', '.mp3', '.m4a', '.mp4', '.webm', '.mov', '.pdf', '.txt', '.md'].includes(ext)) {
      return ext;
    }
  }
  return '.bin';
}

export function inferMediaKind(mimeType: string): StoredMediaMeta['kind'] {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('video/')) return 'video';
  return 'document';
}

export function saveUserMedia(
  uid: string,
  buffer: Buffer,
  options: {
    mimeType: string;
    originalName: string;
    kind?: StoredMediaMeta['kind'];
    ext?: string;
  }
): StoredMediaMeta {
  const userDir = getUserMediaDir(uid);
  const id = crypto.randomUUID();
  const ext = options.ext || getExtFromMime(options.mimeType, options.originalName);
  const safeFilename = `${id}${ext}`;
  const targetPath = path.resolve(userDir, safeFilename);
  if (!targetPath.startsWith(userDir + path.sep)) {
    throw new Error('Resolved path escapes user media directory.');
  }

  fs.writeFileSync(targetPath, buffer);

  const meta: StoredMediaMeta = {
    id,
    ownerId: uid,
    filename: safeFilename,
    originalName: options.originalName.slice(0, 180),
    mimeType: options.mimeType,
    kind: options.kind || inferMediaKind(options.mimeType),
    sizeBytes: buffer.byteLength,
    createdAt: new Date().toISOString(),
  };

  const metaPath = path.resolve(userDir, `${id}.meta.json`);
  if (!metaPath.startsWith(userDir + path.sep)) {
    throw new Error('Resolved metadata path escapes user media directory.');
  }
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  return meta;
}

export function getUserMediaMeta(uid: string, mediaId: string): StoredMediaMeta | null {
  if (!isSafeId(uid) || !isSafeId(mediaId)) return null;
  const userDir = getUserMediaDir(uid);
  const metaPath = path.resolve(userDir, `${mediaId}.meta.json`);
  if (!metaPath.startsWith(userDir + path.sep) || !fs.existsSync(metaPath)) {
    return null;
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as StoredMediaMeta;
  if (meta.ownerId !== uid) return null;
  return meta;
}

export function getUserMediaPath(uid: string, mediaId: string): { meta: StoredMediaMeta; filePath: string } | null {
  const meta = getUserMediaMeta(uid, mediaId);
  if (!meta) return null;
  const userDir = getUserMediaDir(uid);
  const filePath = path.resolve(userDir, meta.filename);
  if (!filePath.startsWith(userDir + path.sep) || !fs.existsSync(filePath)) {
    return null;
  }
  return { meta, filePath };
}

export function listUserMedia(uid: string): StoredMediaMeta[] {
  const userDir = getUserMediaDir(uid);
  const files = fs.readdirSync(userDir).filter((f) => f.endsWith('.meta.json'));
  const metas: StoredMediaMeta[] = [];
  for (const file of files) {
    try {
      const fullPath = path.resolve(userDir, file);
      if (!fullPath.startsWith(userDir + path.sep)) continue;
      const meta = JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as StoredMediaMeta;
      if (meta.ownerId === uid) metas.push(meta);
    } catch {
      // Ignore corrupt metadata files
    }
  }
  return metas.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function deleteUserMedia(uid: string, mediaId: string): boolean {
  const info = getUserMediaPath(uid, mediaId);
  if (!info) return false;
  const userDir = getUserMediaDir(uid);
  const metaPath = path.resolve(userDir, `${mediaId}.meta.json`);
  try {
    if (fs.existsSync(info.filePath)) fs.unlinkSync(info.filePath);
    if (metaPath.startsWith(userDir + path.sep) && fs.existsSync(metaPath)) {
      fs.unlinkSync(metaPath);
    }
    return true;
  } catch {
    return false;
  }
}

export function createTempWorkPath(uid: string, suffix: string): string {
  const userDir = getUserMediaDir(uid);
  const file = `tmp-${crypto.randomUUID()}${suffix}`;
  const fullPath = path.resolve(userDir, file);
  if (!fullPath.startsWith(userDir + path.sep)) {
    throw new Error('Resolved temp path escapes user directory.');
  }
  return fullPath;
}
