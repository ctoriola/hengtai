// Signing for login links and session cookies
import crypto from 'node:crypto';
import { HttpError } from './http.js';

function secret() {
  const s = process.env.CMS_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') throw new HttpError(500, 'CMS_SECRET is not set (needs at least 32 characters). See the setup guide.');
  return 'local-development-secret-not-for-production-use';
}

const b64 = (buf) => Buffer.from(buf).toString('base64url');

export function sign(payload) {
  const body = b64(JSON.stringify(payload));
  const mac = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${mac}`;
}

export function verify(token) {
  if (typeof token !== 'string' || token.length > 2000) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expect = crypto.createHmac('sha256', secret()).update(body).digest();
  let given;
  try { given = Buffer.from(mac, 'base64url'); } catch { return null; }
  if (given.length !== expect.length || !crypto.timingSafeEqual(given, expect)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (data.x && Date.now() > data.x) return null;
    return data;
  } catch {
    return null;
  }
}

export const randomId = (bytes = 9) => crypto.randomBytes(bytes).toString('base64url');
export const hex = (bytes = 3) => crypto.randomBytes(bytes).toString('hex');

// Git's blob id for content, so local and GitHub backends agree on versions
export function gitBlobSha(content) {
  const buf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
  return crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}
