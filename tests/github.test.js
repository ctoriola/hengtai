// The GitHub backend against a small simulation of GitHub's git data API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { GitHubRepo } from '../lib/server/repo.js';

function fakeGitHub(initial) {
  const blobs = new Map(); const trees = new Map(); const commits = new Map();
  const sha = (s) => crypto.createHash('sha1').update(s).digest('hex');
  const putBlob = (buf) => { const id = crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex'); blobs.set(id, buf); return id; };
  const putTree = (map) => { const id = sha('tree' + JSON.stringify([...map].sort())); trees.set(id, new Map(map)); return id; };
  const files = new Map(Object.entries(initial).map(([p, c]) => [p, putBlob(Buffer.from(c))]));
  const root = sha('c0'); commits.set(root, { tree: putTree(files), parents: [], message: 'init', author: { name: 'init', date: '2026-01-01T00:00:00Z' } });
  const state = { head: root, calls: [], raceOnce: false };
  const ok = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
  const fetch = async (url, opts = {}) => {
    const u = new URL(url); const p = u.pathname.replace('/repos/o/r', ''); const m = opts.method || 'GET';
    const body = opts.body ? JSON.parse(opts.body) : null;
    state.calls.push(`${m} ${p}`);
    let r;
    if (m === 'GET' && (r = p.match(/^\/git\/ref\/heads\/(.+)$/))) return ok({ object: { sha: state.head } });
    if (m === 'GET' && (r = p.match(/^\/git\/commits\/(\w+)$/))) return ok({ sha: r[1], tree: { sha: commits.get(r[1]).tree } });
    if (m === 'GET' && (r = p.match(/^\/git\/trees\/(\w+)$/))) return ok({ tree: [...trees.get(r[1])].map(([path, s]) => ({ path, sha: s, type: 'blob', size: blobs.get(s).length })) });
    if (m === 'GET' && (r = p.match(/^\/git\/blobs\/(\w+)$/))) return ok({ content: blobs.get(r[1]).toString('base64'), encoding: 'base64' });
    if (m === 'POST' && p === '/git/blobs') return ok({ sha: putBlob(Buffer.from(body.content, 'base64')) }, 201);
    if (m === 'POST' && p === '/git/trees') {
      const map = new Map(trees.get(body.base_tree));
      for (const e of body.tree) e.sha === null ? map.delete(e.path) : map.set(e.path, e.sha);
      return ok({ sha: putTree(map) }, 201);
    }
    if (m === 'POST' && p === '/git/commits') { const id = sha(JSON.stringify(body) + Math.random()); commits.set(id, { tree: body.tree, parents: body.parents, message: body.message, author: body.author }); return ok({ sha: id }, 201); }
    if (m === 'PATCH' && p.startsWith('/git/refs/heads/')) {
      if (state.raceOnce) { // someone else pushed first
        state.raceOnce = false;
        const t = new Map(trees.get(commits.get(state.head).tree)); t.set('other.txt', putBlob(Buffer.from('x')));
        const id = sha('race'); commits.set(id, { tree: putTree(t), parents: [state.head], message: 'other', author: { name: 'other' } }); state.head = id;
      }
      if (commits.get(body.sha).parents[0] !== state.head) return new Response('{"message":"not fast forward"}', { status: 422 });
      state.head = body.sha; return ok({});
    }
    if (m === 'GET' && p === '/commits') {
      const out = []; let c = state.head;
      while (c) { const cm = commits.get(c); out.push({ sha: c, commit: { message: cm.message, author: cm.author } }); c = cm.parents[0]; }
      return ok(out);
    }
    if (m === 'GET' && p.startsWith('/commits/')) return ok({ commit: { message: commits.get(p.slice(9)).message, author: commits.get(p.slice(9)).author } });
    if (m === 'GET' && p.startsWith('/contents/')) { const f = trees.get(commits.get(u.searchParams.get('ref')).tree).get(decodeURIComponent(p.slice(10))); return f ? ok({ type: 'file', sha: f, content: blobs.get(f).toString('base64') }) : new Response('', { status: 404 }); }
    if (m === 'GET' && p === '/deployments') return ok([{ id: 7, environment: 'Production', created_at: 'now' }]);
    if (m === 'GET' && p === '/deployments/7/statuses') return ok([{ state: 'success', environment_url: 'https://example.vercel.app' }]);
    return new Response('', { status: 404 });
  };
  return { fetch, state, files: () => trees.get(commits.get(state.head).tree), blob: (s) => blobs.get(s) };
}

test('GitHub backend: read, atomic multi-file commit, conflicts, races, history, deploy status', async () => {
  const gh = fakeGitHub({ 'content/site.json': '{"a":1}\n', 'content/news/old.json': '{}' });
  const real = globalThis.fetch; globalThis.fetch = gh.fetch;
  try {
    const repo = new GitHubRepo({ token: 't', repo: 'o/r', branch: 'main' });
    const site = await repo.read('content/site.json');
    assert.equal(site.content.toString(), '{"a":1}\n');
    const old = await repo.read('content/news/old.json');

    const res = await repo.commit({
      changes: [{ path: 'content/news/new.json', content: '{"b":2}' }, { path: 'content/news/old.json', delete: true }],
      expect: { 'content/news/new.json': null, 'content/news/old.json': old.sha },
      message: 'Rename', author: { name: 'Ada' },
    });
    assert.ok(gh.files().has('content/news/new.json'));
    assert.ok(!gh.files().has('content/news/old.json'));
    assert.equal(res.shas['content/news/new.json'], gh.files().get('content/news/new.json'), 'local blob id matches GitHub');

    await assert.rejects(repo.commit({ changes: [{ path: 'content/site.json', content: 'x' }], expect: { 'content/site.json': 'deadbeef' }, message: 'm' }), { status: 409 });

    gh.state.raceOnce = true; // branch moves between our read and our push: must retry and keep both changes
    await repo.commit({ changes: [{ path: 'content/site.json', content: '{"a":2}' }], expect: { 'content/site.json': site.sha }, message: 'Edit', author: { name: 'Ada' } });
    assert.ok(gh.files().has('other.txt'));
    assert.equal(gh.blob(gh.files().get('content/site.json')).toString(), '{"a":2}');

    const unchanged = await repo.commit({ changes: [{ path: 'content/site.json', content: '{"a":2}' }], message: 'noop' });
    assert.ok(unchanged.unchanged);

    const hist = await repo.history('content/site.json');
    assert.equal(hist[0].message, 'Edit');
    assert.equal(hist[0].author, 'Ada');
    const first = hist.at(-1).sha;
    assert.equal((await repo.readAt('content/site.json', first)).toString(), '{"a":1}\n');
    const st = await repo.status();
    assert.equal(st.deploy.state, 'success');
  } finally {
    globalThis.fetch = real;
  }
});
