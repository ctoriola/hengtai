// Where content lives. Every save is one git commit.
//  - GitHubRepo: the GitHub REST API (production on Vercel)
//  - LocalRepo: the working copy on disk + git CLI (local development and tests)
// Both expose the same interface and use git blob ids as file versions, so saves are checked for conflicts.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { HttpError } from './http.js';
import { gitBlobSha } from './crypto.js';

export class ConflictError extends HttpError {
  constructor(file) {
    super(409, 'Someone else saved this since you opened it. Reload to see their version, then make your change again.', { conflict: file });
  }
}

const blobCache = new Map(); // blob sha -> Buffer (immutable, safe to cache)
const cacheBlob = (sha, buf) => {
  if (buf.length < 2_000_000) blobCache.set(sha, buf);
  if (blobCache.size > 400) blobCache.delete(blobCache.keys().next().value);
};

// ---------------- GitHub ----------------
export class GitHubRepo {
  constructor({ token, repo, branch }) {
    if (!token || !repo) throw new HttpError(500, 'GitHub is not configured. Set GITHUB_TOKEN and GITHUB_REPO in Vercel (see the setup guide).');
    this.token = token;
    this.repo = repo;
    this.branch = branch || 'main';
    this.kind = 'github';
    this.treeCache = null; // { commit, map, at }
  }

  async api(method, p, body) {
    const res = await fetch(`https://api.github.com/repos/${this.repo}${p}`, {
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'hengtai-cms',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      const e = new HttpError(res.status === 401 || res.status === 403 ? 502 : 502, `GitHub refused the request (${res.status}). Check that GITHUB_TOKEN is valid and has Contents read and write access.`);
      e.githubStatus = res.status;
      e.detail = msg.slice(0, 300);
      throw e;
    }
    return res.status === 204 ? {} : res.json();
  }

  async head() {
    const ref = await this.api('GET', `/git/ref/heads/${encodeURIComponent(this.branch)}`);
    if (!ref) throw new HttpError(502, `Branch ${this.branch} not found in ${this.repo}. Check GITHUB_BRANCH.`);
    return ref.object.sha;
  }

  /** Map of path -> { sha, size } for every file at the branch head. Cached for a few seconds. */
  async tree(fresh = false) {
    if (!fresh && this.treeCache && Date.now() - this.treeCache.at < 5000) return this.treeCache;
    const commit = await this.head();
    if (this.treeCache && this.treeCache.commit === commit) { this.treeCache.at = Date.now(); return this.treeCache; }
    const c = await this.api('GET', `/git/commits/${commit}`);
    const t = await this.api('GET', `/git/trees/${c.tree.sha}?recursive=1`);
    const map = new Map();
    for (const e of t.tree) if (e.type === 'blob') map.set(e.path, { sha: e.sha, size: e.size });
    this.treeCache = { commit, treeSha: c.tree.sha, map, at: Date.now() };
    return this.treeCache;
  }

  async blob(sha) {
    if (blobCache.has(sha)) return blobCache.get(sha);
    const b = await this.api('GET', `/git/blobs/${sha}`);
    const buf = Buffer.from(b.content, b.encoding === 'base64' ? 'base64' : 'utf8');
    cacheBlob(sha, buf);
    return buf;
  }

  async read(p) {
    const { map } = await this.tree();
    const e = map.get(p);
    if (!e) return null;
    return { content: await this.blob(e.sha), sha: e.sha };
  }

  async list(prefix) {
    const { map } = await this.tree();
    return [...map].filter(([p]) => p.startsWith(prefix)).map(([p, e]) => ({ path: p, sha: e.sha, size: e.size }));
  }

  /**
   * One commit with several file changes.
   * changes: [{ path, content: Buffer|string }] or [{ path, delete: true }]
   * expect: { [path]: sha | null } versions the editor started from (null = file must not exist yet)
   */
  async commit({ changes, message, author, expect = {} }) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const t = await this.tree(true);
      for (const [p, sha] of Object.entries(expect)) {
        const cur = t.map.get(p)?.sha || null;
        if (cur !== (sha || null)) throw new ConflictError(p);
      }
      const entries = [];
      const shas = {};
      for (const ch of changes) {
        if (ch.delete) {
          if (t.map.has(ch.path)) entries.push({ path: ch.path, mode: '100644', type: 'blob', sha: null });
          shas[ch.path] = null;
          continue;
        }
        const buf = Buffer.isBuffer(ch.content) ? ch.content : Buffer.from(ch.content, 'utf8');
        const local = gitBlobSha(buf);
        shas[ch.path] = local;
        if (t.map.get(ch.path)?.sha === local) continue; // unchanged
        const blob = await this.api('POST', '/git/blobs', { content: buf.toString('base64'), encoding: 'base64' });
        cacheBlob(blob.sha, buf);
        entries.push({ path: ch.path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      if (!entries.length) return { commit: t.commit, shas, unchanged: true };
      const tree = await this.api('POST', '/git/trees', { base_tree: t.treeSha, tree: entries });
      const who = { name: author?.name || 'Website CMS', email: process.env.CMS_COMMIT_EMAIL || 'cms@hengtairaytech.com', date: new Date().toISOString() };
      const commit = await this.api('POST', '/git/commits', { message, tree: tree.sha, parents: [t.commit], author: who });
      try {
        await this.api('PATCH', `/git/refs/heads/${encodeURIComponent(this.branch)}`, { sha: commit.sha, force: false });
      } catch (e) {
        if (e.githubStatus === 422 && attempt < 2) continue; // branch moved underneath us: re-check and retry
        throw e;
      }
      this.treeCache = null;
      return { commit: commit.sha, shas };
    }
    throw new HttpError(503, 'The repository is busy. Please try again.');
  }

  async history(p, limit = 30) {
    const rows = (await this.api('GET', `/commits?sha=${encodeURIComponent(this.branch)}&path=${encodeURIComponent(p)}&per_page=${limit}`)) || [];
    return rows.map((c) => ({ sha: c.sha, message: c.commit.message.split('\n')[0], author: c.commit.author?.name || 'Unknown', date: c.commit.author?.date }));
  }

  async readAt(p, ref) {
    if (!/^[0-9a-f]{7,40}$/.test(ref)) throw new HttpError(400, 'Bad version id');
    const f = await this.api('GET', `/contents/${p.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`);
    if (!f || f.type !== 'file') return null;
    if (f.content) return Buffer.from(f.content, 'base64');
    return this.blob(f.sha);
  }

  /** Latest commit and its Vercel deployment state, from GitHub's deployments API. */
  async status() {
    const commit = await this.head();
    const c = await this.api('GET', `/commits/${commit}`);
    const info = { commit, message: c?.commit?.message?.split('\n')[0] || '', author: c?.commit?.author?.name || '', date: c?.commit?.author?.date || '', deploy: { state: 'unknown' } };
    try {
      const deps = (await this.api('GET', `/deployments?sha=${commit}&per_page=5`)) || [];
      const dep = deps.find((d) => /production/i.test(d.environment)) || deps[0];
      if (!dep) info.deploy = { state: 'queued' };
      else {
        const st = ((await this.api('GET', `/deployments/${dep.id}/statuses?per_page=1`)) || [])[0];
        info.deploy = { state: st?.state || 'pending', url: st?.environment_url || st?.target_url || '', at: st?.created_at || dep.created_at };
      }
    } catch {
      info.deploy = { state: 'unknown' };
    }
    return info;
  }
}

// ---------------- Local (disk + git) ----------------
const WALK_SKIP = new Set(['node_modules', '.git', 'dist', '.vercel', '.cms-local']);

export class LocalRepo {
  constructor(root, { git = true } = {}) {
    this.root = root;
    this.kind = 'local';
    this.git = git && fs.existsSync(path.join(root, '.git'));
  }
  abs(p) {
    const a = path.resolve(this.root, p);
    if (!a.startsWith(this.root + path.sep)) throw new HttpError(400, 'Bad path');
    return a;
  }
  sh(args) {
    return execFileSync('git', args, { cwd: this.root, encoding: 'buffer', stdio: ['ignore', 'pipe', 'pipe'] });
  }
  async read(p) {
    const a = this.abs(p);
    if (!fs.existsSync(a) || !fs.statSync(a).isFile()) return null;
    const content = fs.readFileSync(a);
    return { content, sha: gitBlobSha(content) };
  }
  async list(prefix) {
    const out = [];
    const start = this.abs(prefix.replace(/\/$/, '') || '.');
    const walk = (dir) => {
      if (!fs.existsSync(dir)) return;
      for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
        if (WALK_SKIP.has(d.name)) continue;
        const a = path.join(dir, d.name);
        if (d.isDirectory()) walk(a);
        else {
          const rel = path.relative(this.root, a).split(path.sep).join('/');
          if (rel.startsWith(prefix)) {
            const buf = fs.readFileSync(a);
            out.push({ path: rel, sha: gitBlobSha(buf), size: buf.length });
          }
        }
      }
    };
    walk(fs.existsSync(start) && fs.statSync(start).isDirectory() ? start : path.dirname(start));
    return out;
  }
  async commit({ changes, message, author, expect = {} }) {
    for (const [p, sha] of Object.entries(expect)) {
      const cur = (await this.read(p))?.sha || null;
      if (cur !== (sha || null)) throw new ConflictError(p);
    }
    const shas = {};
    for (const ch of changes) {
      const a = this.abs(ch.path);
      if (ch.delete) { fs.rmSync(a, { force: true }); shas[ch.path] = null; continue; }
      const buf = Buffer.isBuffer(ch.content) ? ch.content : Buffer.from(ch.content, 'utf8');
      fs.mkdirSync(path.dirname(a), { recursive: true });
      fs.writeFileSync(a, buf);
      shas[ch.path] = gitBlobSha(buf);
    }
    let commit = 'local';
    if (this.git) {
      try {
        this.sh(['add', '-A', '--', ...changes.map((c) => c.path)]);
        const name = (author?.name || 'Website CMS').replace(/[<>]/g, '');
        this.sh(['-c', `user.name=${name}`, '-c', 'user.email=cms@hengtairaytech.com', 'commit', '-q', '--author', `${name} <cms@hengtairaytech.com>`, '-m', message, '--', ...changes.map((c) => c.path)]);
        commit = this.sh(['rev-parse', 'HEAD']).toString().trim();
      } catch (e) {
        const msg = e.stdout?.toString() + e.stderr?.toString();
        if (!/nothing to commit|no changes added/.test(msg)) throw e;
      }
    }
    return { commit, shas };
  }
  async history(p, limit = 30) {
    if (!this.git) return [];
    const out = this.sh(['log', `-n${limit}`, '--format=%H%x1f%an%x1f%aI%x1f%s', '--', p]).toString().trim();
    return out ? out.split('\n').map((l) => { const [sha, author, date, message] = l.split('\x1f'); return { sha, author, date, message }; }) : [];
  }
  async readAt(p, ref) {
    if (!this.git || !/^[0-9a-f]{7,40}$/.test(ref)) throw new HttpError(400, 'Bad version id');
    try { return this.sh(['show', `${ref}:${p}`]); } catch { return null; }
  }
  async status() {
    if (!this.git) return { commit: 'local', message: '', author: '', date: '', deploy: { state: 'local' } };
    const [commit, author, date, message] = this.sh(['log', '-n1', '--format=%H%x1f%an%x1f%aI%x1f%s']).toString().trim().split('\x1f');
    return { commit, author, date, message, deploy: { state: 'local' } };
  }
}

let instance;
export function repo() {
  if (instance) return instance;
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_REPO) {
    instance = new GitHubRepo({ token: process.env.GITHUB_TOKEN, repo: process.env.GITHUB_REPO, branch: process.env.GITHUB_BRANCH });
  } else if (process.env.VERCEL) {
    throw new HttpError(500, 'GitHub is not configured. Set GITHUB_TOKEN and GITHUB_REPO in Vercel (see the setup guide).');
  } else {
    instance = new LocalRepo(process.env.CMS_LOCAL_ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..'), { git: process.env.CMS_LOCAL_GIT !== '0' });
  }
  return instance;
}
export function setRepo(r) { instance = r; }
