import fs from 'node:fs';
import path from 'node:path';

export interface OgImageMeta {
  width: number;
  height: number;
  type: string;
}

const MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const DEFAULT_META: OgImageMeta = {
  width: 1200,
  height: 630,
  type: 'image/png',
};

function readPngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  if (
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47 ||
    buf[4] !== 0x0d ||
    buf[5] !== 0x0a ||
    buf[6] !== 0x1a ||
    buf[7] !== 0x0a
  ) {
    return null;
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function readJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    // Skip padding 0xFF bytes or standalone markers
    if (marker === 0xff || marker === 0x00 || marker === 0xd8 || marker === 0xd9) {
      offset += 1;
      continue;
    }
    // SOF0, SOF1, SOF2
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return {
        height: buf.readUInt16BE(offset + 5),
        width: buf.readUInt16BE(offset + 7),
      };
    }
    if (offset + 3 >= buf.length) break;
    const segmentLength = buf.readUInt16BE(offset + 2);
    if (segmentLength < 2) break;
    offset += 2 + segmentLength;
  }
  return null;
}

function resolveLocalImagePath(imagePath: string): string | null {
  const cleanPath = imagePath.split('?')[0].split('#')[0].replace(/^\/+/, '');
  if (!cleanPath) return null;

  const candidates = [
    path.resolve('public', cleanPath),
    path.resolve('src/content/blog', cleanPath),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

/**
 * 讀取本地 OG 圖片的 MIME 類型與實際像素尺寸，供 og:image:width / height / type 使用。
 */
export function getOgImageMeta(imagePath: string): OgImageMeta {
  const ext = path.extname(imagePath.split('?')[0]).toLowerCase();
  const type = MIME_MAP[ext] || DEFAULT_META.type;

  if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
    return { width: DEFAULT_META.width, height: DEFAULT_META.height, type };
  }

  const localPath = resolveLocalImagePath(imagePath);
  if (!localPath) {
    return { width: DEFAULT_META.width, height: DEFAULT_META.height, type };
  }

  try {
    const buf = fs.readFileSync(localPath);
    const dims =
      ext === '.png'
        ? readPngDimensions(buf)
        : ext === '.jpg' || ext === '.jpeg'
          ? readJpegDimensions(buf)
          : null;

    if (dims && dims.width > 0 && dims.height > 0) {
      return { width: dims.width, height: dims.height, type };
    }
  } catch {
    // Fallback to default dimensions if file cannot be parsed
  }

  return { width: DEFAULT_META.width, height: DEFAULT_META.height, type };
}
