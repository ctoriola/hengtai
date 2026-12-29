// Media library: uploads are committed under assets/uploads/<year>/.
import { repo } from './repo.js';
import { HttpError } from './http.js';
import { hex } from './crypto.js';
import { slugify } from '../../cms/schema.js';
import { usage } from './content.js';

export const MAX_UPLOAD = 4_400_000; // Vercel request body limit is 4.5 MB
const LIBRARY = ['assets/uploads/', 'assets/img/', 'assets/docs/', 'assets/video/'];
const SKIP = /^assets\/img\/(logo|favicon|apple-touch|icon-)|\.(svg|ico)$/;
const TYPES = {
  jpg: { kind: 'image', mime: 'image/jpeg' },
  png: { kind: 'image', mime: 'image/png' },
  webp: { kind: 'image', mime: 'image/webp' },
  avif: { kind: 'image', mime: 'image/avif' },
  pdf: { kind: 'document', mime: 'application/pdf' },
  mp4: { kind: 'video', mime: 'video/mp4' },
  webm: { kind: 'video', mime: 'video/webm' },
};
const EXT_ALIASES = { jpeg: 'jpg' };

/** Decide the file type from its bytes, never from the name the browser sent. */
export function sniff(buf) {
  const s = (a, b) => buf.subarray(a, b).toString('latin1');
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WEBP') return 'webp';
  if (s(4, 8) === 'ftyp') {
    const brand = s(8, 12);
    if (brand === 'avif' || brand === 'avis') return 'avif';
    return 'mp4';
  }
  if (s(0, 5) === '%PDF-') return 'pdf';
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'webm';
  return null;
}

/** Pixel size of PNG, JPEG and WebP images. */
export function imageSize(buf, ext) {
  try {
    if (ext === 'png') return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    if (ext === 'jpg') {
      let i = 2;
      while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
    if (ext === 'webp') {
      const chunk = buf.subarray(12, 16).toString('latin1');
      if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      if (chunk === 'VP8L') { const b = buf.readUInt32LE(21); return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 }; }
      if (chunk === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    }
  } catch { /* fall through */ }
  return { width: 0, height: 0 };
}

const kindOf = (p) => {
  const ext = p.split('.').pop().toLowerCase();
  return TYPES[EXT_ALIASES[ext] || ext]?.kind || 'other';
};

export async function listMedia() {
  const r = repo();
  const out = [];
  for (const prefix of LIBRARY) {
    for (const f of await r.list(prefix)) {
      if (SKIP.test(f.path) || kindOf(f.path) === 'other') continue;
      if (/-(700|720|960)\.\w+$/.test(f.path)) continue; // responsive variants of another file
      out.push({ src: `/${f.path}`, name: f.path.split('/').pop(), kind: kindOf(f.path), size: f.size, uploaded: f.path.startsWith('assets/uploads/'), folder: f.path.split('/').slice(1, -1).join('/') });
    }
  }
  // newest uploads first, then the original site library
  return out.sort((a, b) => (b.uploaded - a.uploaded) || (a.uploaded ? b.src.localeCompare(a.src) : a.src.localeCompare(b.src)));
}

export async function upload(user, request, buf) {
  if (!buf.length) throw new HttpError(400, 'The file is empty.');
  if (buf.length > MAX_UPLOAD) throw new HttpError(413, 'File is too large. The limit is 4.4 MB; compress it first.');
  const ext = sniff(buf);
  if (!ext) throw new HttpError(415, 'This file type is not allowed. Use JPG, PNG, WebP, AVIF, PDF, MP4 or WebM.');
  const rawName = decodeURIComponent(request.headers.get('x-filename') || 'file');
  const base = slugify(rawName.replace(/\.[^.]+$/, '')).slice(0, 60) || 'file';
  const year = new Date().getUTCFullYear();
  const p = `assets/uploads/${year}/${base}-${hex(3)}.${ext}`;
  const res = await repo().commit({ changes: [{ path: p, content: buf }], expect: { [p]: null }, message: `Upload ${p.split('/').pop()}`, author: user });
  const dims = TYPES[ext].kind === 'image' ? imageSize(buf, ext) : { width: 0, height: 0 };
  return { src: `/${p}`, name: p.split('/').pop(), kind: TYPES[ext].kind, size: buf.length, uploaded: true, folder: p.split('/').slice(1, -1).join('/'), ...dims, commit: res.commit };
}

export async function removeMedia(user, src) {
  const p = String(src || '').replace(/^\//, '');
  if (!/^assets\/uploads\/\d{4}\/[a-z0-9-]+\.(jpg|png|webp|avif|pdf|mp4|webm)$/.test(p)) throw new HttpError(400, 'Only files uploaded through the editor can be deleted.');
  const used = await usage(`/${p}`);
  if (used.length) throw new HttpError(409, `This file is still used on: ${used.join(', ')}. Replace it there first.`, { usedOn: used });
  const f = await repo().read(p);
  if (!f) throw new HttpError(404, 'File not found.');
  const res = await repo().commit({ changes: [{ path: p, delete: true }], expect: { [p]: f.sha }, message: `Delete ${p.split('/').pop()}`, author: user });
  return { commit: res.commit };
}
