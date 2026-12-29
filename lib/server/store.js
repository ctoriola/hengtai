// Key-value store: Upstash Redis over REST in production, memory for local development and tests.
import { HttpError } from './http.js';

function redisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

class RedisStore {
  constructor({ url, token }) { this.url = url; this.token = token; this.kind = 'redis'; }
  async pipeline(cmds) {
    const res = await fetch(`${this.url}/pipeline`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(cmds.map((c) => c.map(String))),
    });
    if (!res.ok) throw new HttpError(502, `Data store error (${res.status}). Check the Upstash Redis settings.`);
    const out = await res.json();
    return out.map((r) => { if (r.error) throw new HttpError(502, `Data store error: ${r.error}`); return r.result; });
  }
  async cmd(...args) { return (await this.pipeline([args]))[0]; }
}

// Implements only the commands this app uses
class MemoryStore {
  constructor() { this.kind = 'memory'; this.kv = new Map(); this.exp = new Map(); this.z = new Map(); }
  _alive(k) {
    const e = this.exp.get(k);
    if (e && Date.now() > e) { this.kv.delete(k); this.z.delete(k); this.exp.delete(k); }
  }
  async pipeline(cmds) { const out = []; for (const c of cmds) out.push(await this.cmd(...c)); return out; }
  async cmd(name, ...a) {
    const k = String(a[0]);
    this._alive(k);
    switch (String(name).toUpperCase()) {
      case 'GET': return this.kv.has(k) ? this.kv.get(k) : null;
      case 'MGET': return a.map((x) => { this._alive(String(x)); return this.kv.get(String(x)) ?? null; });
      case 'SET': {
        const opts = a.slice(2).map(String);
        if (opts.map((o) => o.toUpperCase()).includes('NX') && this.kv.has(k)) return null;
        this.kv.set(k, String(a[1]));
        const ex = opts.findIndex((o) => o.toUpperCase() === 'EX');
        if (ex >= 0) this.exp.set(k, Date.now() + Number(opts[ex + 1]) * 1000); else this.exp.delete(k);
        return 'OK';
      }
      case 'DEL': { let n = 0; for (const x of a) { if (this.kv.delete(String(x)) | this.z.delete(String(x))) n++; } return n; }
      case 'INCR': { const v = Number(this.kv.get(k) || 0) + 1; this.kv.set(k, String(v)); return v; }
      case 'EXPIRE': this.exp.set(k, Date.now() + Number(a[1]) * 1000); return 1;
      case 'TTL': { const e = this.exp.get(k); return e ? Math.ceil((e - Date.now()) / 1000) : -1; }
      case 'ZADD': { const z = this.z.get(k) || new Map(); z.set(String(a[2]), Number(a[1])); this.z.set(k, z); return 1; }
      case 'ZREM': { const z = this.z.get(k); return z && z.delete(String(a[1])) ? 1 : 0; }
      case 'ZCARD': return this.z.get(k)?.size || 0;
      case 'ZREVRANGE': {
        const arr = [...(this.z.get(k) || new Map())].sort((x, y) => y[1] - x[1]).map((x) => x[0]);
        const stop = Number(a[2]);
        return arr.slice(Number(a[1]), stop < 0 ? arr.length + stop + 1 : stop + 1);
      }
      case 'ZREMRANGEBYRANK': {
        const z = this.z.get(k); if (!z) return 0;
        const asc = [...z].sort((x, y) => x[1] - y[1]).map((x) => x[0]);
        const stop = Number(a[2]); const del = asc.slice(Number(a[1]), stop < 0 ? asc.length + stop + 1 : stop + 1);
        del.forEach((m) => z.delete(m)); return del.length;
      }
      default: throw new Error(`MemoryStore: unsupported command ${name}`);
    }
  }
}

let instance;
export function store() {
  if (instance) return instance;
  const cfg = redisConfig();
  if (cfg) instance = new RedisStore(cfg);
  else if (process.env.VERCEL) throw new HttpError(500, 'No data store connected. Add Upstash Redis to the Vercel project (see the setup guide).');
  else instance = new MemoryStore();
  return instance;
}
export function setStore(s) { instance = s; }
export { MemoryStore };

// ---------- helpers ----------
export async function getJson(key) {
  const v = await store().cmd('GET', key);
  if (v == null) return null;
  try { return typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; }
}
export const setJson = (key, value, ttl) => store().cmd('SET', key, JSON.stringify(value), ...(ttl ? ['EX', ttl] : []));

/** Fixed-window rate limit. Returns true when allowed. */
export async function rateLimit(key, limit, windowSec) {
  const s = store();
  const [n] = await s.pipeline([['INCR', `rl:${key}`]]);
  if (n === 1) await s.cmd('EXPIRE', `rl:${key}`, windowSec);
  return n <= limit;
}

// Audit trail of sign-ins, user changes and inbox actions (content changes live in git history)
export async function audit(actor, action, detail = '') {
  try {
    const t = Date.now();
    const entry = JSON.stringify({ t, actor: actor || 'system', action, detail: String(detail).slice(0, 300) });
    await store().pipeline([['ZADD', 'audit', t, entry], ['ZREMRANGEBYRANK', 'audit', 0, -501]]);
  } catch (e) {
    console.error('[cms] audit failed', e.message);
  }
}
export async function recentAudit(n = 30) {
  const rows = await store().cmd('ZREVRANGE', 'audit', 0, n - 1);
  return (rows || []).map((r) => { try { return JSON.parse(r); } catch { return null; } }).filter(Boolean);
}
