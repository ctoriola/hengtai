// End-to-end tests of the editor API against a throwaway git repository.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

process.env.CMS_OWNER_EMAILS = 'owner@example.com';
process.env.CMS_PUBLIC_URL = 'http://localhost:3000';
process.env.CMS_QUIET = '1';
delete process.env.GITHUB_TOKEN; delete process.env.UPSTASH_REDIS_REST_URL; delete process.env.RESEND_API_KEY;

const ROOT = path.resolve(import.meta.dirname, '..');
const { handle } = await import('../lib/server/router.js');
const { handleEnquiry } = await import('../lib/server/enquiry-handler.js');
const { LocalRepo, setRepo } = await import('../lib/server/repo.js');
const { outbox } = await import('../lib/server/mail.js');

let tmp;
before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hrt-cms-'));
  fs.cpSync(path.join(ROOT, 'content'), path.join(tmp, 'content'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'assets/img'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'assets/img/operations.jpg'), path.join(tmp, 'assets/img/operations.jpg'));
  const git = (...a) => execFileSync('git', a, { cwd: tmp, stdio: 'pipe' });
  git('init', '-q'); git('-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '-A'); git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
  setRepo(new LocalRepo(tmp));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const jar = {};
async function call(method, route, { body, as = 'owner', headers = {}, raw } = {}) {
  const h = { 'x-cms': '1', ...headers };
  if (jar[as]) h.cookie = `hrt_cms=${jar[as]}`;
  if (body !== undefined && !raw) h['content-type'] = 'application/json';
  const res = await handle(new Request(`http://localhost:3000/api/cms/${route}`, { method, headers: h, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) }));
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : await res.text();
  return { status: res.status, data, res };
}
const lastLink = (email) => {
  const m = [...outbox].reverse().find((x) => x.to.includes(email));
  return decodeURIComponent(m.text.match(/#\/verify\?t=(\S+)/)[1]);
};
async function signIn(email, as) {
  outbox.length = 0;
  assert.equal((await call('POST', 'auth/request', { body: { email }, as: 'none' })).status, 200);
  const token = lastLink(email.toLowerCase());
  const r = await call('POST', 'auth/verify', { body: { token }, as: 'none' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  jar[as] = r.res.headers.get('set-cookie').match(/hrt_cms=([^;]+)/)[1];
  return token;
}

test('sign-in by email link, single use, unknown addresses get no email', async () => {
  assert.equal((await call('GET', 'me', { as: 'none' })).status, 401);
  outbox.length = 0;
  const r = await call('POST', 'auth/request', { body: { email: 'stranger@example.com' }, as: 'none' });
  assert.equal(r.status, 200);
  assert.equal(outbox.length, 0);
  const token = await signIn('Owner@Example.com', 'owner');
  const again = await call('POST', 'auth/verify', { body: { token }, as: 'none' });
  assert.equal(again.status, 400);
  const me = await call('GET', 'me');
  assert.equal(me.data.user.role, 'admin');
  assert.equal((await call('POST', 'auth/verify', { body: { token: 'forged.token' }, as: 'none' })).status, 400);
});

test('changes need the editor header (CSRF)', async () => {
  const r = await call('PUT', 'pages/home', { body: {}, headers: { 'x-cms': '' } });
  assert.equal(r.status, 403);
});

test('edit a page: validation, commit, conflict, history, restore', async () => {
  const all = (await call('GET', 'content')).data;
  const home = structuredClone(all.pages.home);
  home.data.hero.eyebrow = 'Edited by the test';
  const bad = structuredClone(home.data); bad.hero.title = '';
  const v = await call('PUT', 'pages/home', { body: { data: bad, sha: home.sha } });
  assert.equal(v.status, 422);
  assert.ok(v.data.problems.some((p) => p.startsWith('hero.title')));

  const ok = await call('PUT', 'pages/home', { body: { data: home.data, sha: home.sha, note: 'test edit' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.match(fs.readFileSync(path.join(tmp, 'content/pages/home.json'), 'utf8'), /Edited by the test/);

  const stale = await call('PUT', 'pages/home', { body: { data: home.data, sha: home.sha } });
  assert.equal(stale.status, 409);

  const hist = await call('GET', 'history?path=content/pages/home.json');
  assert.equal(hist.data.items[0].author, 'owner');
  assert.match(hist.data.items[0].message, /Update Home page: test edit/);
  const first = hist.data.items.at(-1).sha;
  const old = await call('GET', `version?path=content/pages/home.json&ref=${first}`);
  assert.notEqual(old.data.data.hero.eyebrow, 'Edited by the test');
  const rest = await call('POST', 'restore', { body: { path: 'content/pages/home.json', ref: first, sha: ok.data.sha } });
  assert.equal(rest.status, 200);
  assert.equal(rest.data.data.hero.eyebrow, old.data.data.hero.eyebrow);
  assert.equal((await call('GET', 'history?path=../../etc/passwd')).status, 400);
});

test('preview renders unsaved edits with the site templates', async () => {
  const all = (await call('GET', 'content')).data;
  const data = structuredClone(all.pages.about.data);
  data.hero.title = 'Preview <b>only</b>';
  const r = await call('POST', 'preview', { body: { kind: 'page', key: 'about', data } });
  assert.equal(r.status, 200);
  assert.match(r.data, /Preview &lt;b&gt;only&lt;\/b&gt;/);
  assert.match(r.data, /class="site-header"/);
});

test('news: create draft, publish, rename, delete', async () => {
  const post = { title: 'Test article', date: '2026-01-15', draft: true, tag: 'Announcement', summary: 'A summary.', cover: { src: '', alt: '' }, author: '', body: 'Hello **world**.\n\n<script>alert(1)</script>', updated: '', seoTitle: '' };
  const c = await call('PUT', 'news/test-article', { body: { data: post, sha: null } });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  const dup = await call('PUT', 'news/test-article', { body: { data: post, sha: null } });
  assert.equal(dup.status, 409);
  const pv = await call('POST', 'preview', { body: { kind: 'news', slug: 'test-article', data: post } });
  assert.match(pv.data, /<strong>world<\/strong>/);
  assert.doesNotMatch(pv.data, /<script>alert/);
  const r = await call('PUT', 'news/renamed-article', { body: { data: { ...post, draft: false }, sha: null, renameFrom: 'test-article', renameSha: c.data.sha } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(!fs.existsSync(path.join(tmp, 'content/news/test-article.json')));
  assert.equal((await call('PUT', 'news/Bad Slug', { body: { data: post } })).status, 400);
  const d = await call('DELETE', `news/renamed-article?sha=${r.data.sha}`);
  assert.equal(d.status, 200);
});

test('media: upload checks the bytes, reads size, protects files in use', async () => {
  const png = fs.readFileSync(path.join(ROOT, 'assets/img/favicon-32.png'));
  const up = await call('POST', 'media', { raw: png, headers: { 'content-type': 'image/png', 'x-filename': encodeURIComponent('My Photo!.png') } });
  assert.equal(up.status, 200, JSON.stringify(up.data));
  assert.match(up.data.src, /^\/assets\/uploads\/\d{4}\/my-photo-[0-9a-f]{6}\.png$/);
  assert.equal(up.data.width, 32);
  const fake = await call('POST', 'media', { raw: Buffer.from('<svg onload=alert(1)>'), headers: { 'content-type': 'image/png', 'x-filename': 'x.png' } });
  assert.equal(fake.status, 415);
  const list = await call('GET', 'media');
  assert.ok(list.data.items.some((i) => i.src === up.data.src && i.uploaded));

  const all = (await call('GET', 'content')).data;
  const data = structuredClone(all.pages.contact.data);
  data.hero.text = `Uses ${up.data.src}`;
  await call('PUT', 'pages/contact', { body: { data, sha: all.pages.contact.sha } });
  const blocked = await call('DELETE', `media?src=${encodeURIComponent(up.data.src)}`);
  assert.equal(blocked.status, 409);
  assert.equal((await call('DELETE', 'media?src=/assets/img/operations.jpg')).status, 400);
});

test('enquiries: spam checks, storage, notification, inbox, CSV', async () => {
  const site = JSON.parse(fs.readFileSync(path.join(tmp, 'content/site.json'), 'utf8'));
  outbox.length = 0;
  const send = (body, type = 'application/json') => handleEnquiry(new Request('http://localhost:3000/api/enquiry', { method: 'POST', headers: { 'content-type': type, 'x-forwarded-for': '10.0.0.9' }, body }));
  const good = { name: 'Ada Obi', organisation: 'Ministry', email: 'ada@example.gov.ng', interest: site.enquiry.interests[0], engagement: 'Procurement', message: '=HYPERLINK("x")', started: Date.now() - 60000 };
  const r = await send(JSON.stringify(good));
  assert.equal(r.status, 200);
  assert.ok(outbox.some((m) => /New enquiry: Ministry/.test(m.subject) && m.replyTo === 'ada@example.gov.ng'));
  assert.equal((await send(JSON.stringify({ ...good, website: 'spam' }))).status, 200);
  assert.equal((await send(JSON.stringify({ ...good, email: 'nope' }))).status, 400);
  const form = await send(new URLSearchParams({ ...good, started: '' }).toString(), 'application/x-www-form-urlencoded');
  assert.equal(form.status, 303);

  const list = await call('GET', 'enquiries');
  assert.equal(list.data.items.length, 2);
  const id = list.data.items[0].id;
  assert.equal((await call('PATCH', `enquiries/${id}`, { body: { status: 'replied', notes: 'Called back' } })).data.status, 'replied');
  const csv = await call('GET', 'enquiries.csv');
  assert.match(csv.data, /'=HYPERLINK/);
});

test('users: invite an editor, roles are enforced, sign out everywhere', async () => {
  outbox.length = 0;
  const inv = await call('POST', 'users', { body: { email: 'editor@example.com', name: 'Ed', role: 'editor' } });
  assert.equal(inv.status, 200);
  assert.ok(outbox.some((m) => /invited/.test(m.subject)));
  await signIn('editor@example.com', 'editor');
  assert.equal((await call('GET', 'users', { as: 'editor' })).status, 403);
  const all = (await call('GET', 'content', { as: 'editor' })).data;
  assert.equal((await call('PUT', 'site', { as: 'editor', body: { data: all.site.data, sha: all.site.sha } })).status, 403);
  assert.equal((await call('DELETE', 'users?email=owner@example.com')).status, 400);
  assert.equal((await call('PATCH', 'users', { body: { email: 'owner@example.com', role: 'editor' } })).status, 400);
  await call('PATCH', 'users', { body: { email: 'editor@example.com', signOut: true } });
  assert.equal((await call('GET', 'me', { as: 'editor' })).status, 401);
  assert.equal((await call('DELETE', 'users?email=editor@example.com')).status, 200);
});

test('scheduled publishing cron needs its secret and triggers the deploy hook only when due', async () => {
  const cron = (auth) => handle(new Request('http://localhost:3000/api/cms/cron/scheduled', { headers: auth ? { authorization: auth } : {} }));
  process.env.CRON_SECRET = 'cron-test-secret';
  assert.equal((await cron()).status, 401);
  assert.equal((await cron('Bearer wrong')).status, 401);
  const none = await (await cron('Bearer cron-test-secret')).json();
  assert.equal(none.due, 0);
  const day = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(path.join(tmp, 'content/news/due-today.json'), JSON.stringify({ title: 'Due', date: day, draft: false, summary: 's', body: 'b' }));
  process.env.VERCEL_DEPLOY_HOOK_URL = 'https://hook.example/deploy';
  const real = globalThis.fetch; let hit = null;
  globalThis.fetch = async (u, o) => { hit = { u, o }; return new Response('{}'); };
  try {
    const r = await (await cron('Bearer cron-test-secret')).json();
    assert.equal(r.due, 1);
    assert.equal(hit.u, 'https://hook.example/deploy');
  } finally { globalThis.fetch = real; delete process.env.CRON_SECRET; delete process.env.VERCEL_DEPLOY_HOOK_URL; }
});
