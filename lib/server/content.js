// Content operations on top of the repository: load, save, news, history, restore, preview.
import { repo } from './repo.js';
import { HttpError } from './http.js';
import { siteSchema, pageSchemas, newsSchema, validate, validateNews, clean, SLUG_RE } from '../../cms/schema.js';
import { createEngine, renderPage, PAGES } from '../render.js';

export const SITE_PATH = 'content/site.json';
export const pagePath = (key) => `content/pages/${key}.json`;
export const newsPath = (slug) => `content/news/${slug}.json`;
const NEWS_DIR = 'content/news/';

const toJson = (o) => JSON.stringify(o, null, 2) + '\n';
const parse = (buf, p) => {
  try { return JSON.parse(buf.toString('utf8')); } catch { throw new HttpError(500, `${p} is not valid JSON. Restore an earlier version from its history.`); }
};

let engine;
async function getEngine() {
  if (engine) return engine;
  let src;
  try { src = (await import('./bundle.gen.js')).templates; } catch { src = undefined; }
  engine = createEngine(src);
  return engine;
}

/** Everything the editor needs, with versions for conflict checks. */
export async function loadAll() {
  const r = repo();
  const site = await r.read(SITE_PATH);
  if (!site) throw new HttpError(500, 'content/site.json is missing from the repository.');
  const pages = {};
  await Promise.all(Object.keys(PAGES).map(async (key) => {
    const f = await r.read(pagePath(key));
    pages[key] = f ? { data: parse(f.content, pagePath(key)), sha: f.sha } : { data: null, sha: null };
  }));
  const files = (await r.list(NEWS_DIR)).filter((f) => f.path.endsWith('.json'));
  const news = await Promise.all(files.map(async (f) => {
    const slug = f.path.slice(NEWS_DIR.length, -5);
    const file = await r.read(f.path);
    return { slug, data: parse(file.content, f.path), sha: file.sha };
  }));
  news.sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)));
  return { site: { data: parse(site.content, SITE_PATH), sha: site.sha }, pages, news };
}

function contextFrom(all) {
  return {
    site: all.site.data,
    pages: Object.fromEntries(Object.entries(all.pages).map(([k, v]) => [k, v.data])),
    news: all.news.map((n) => ({ ...n.data, slug: n.slug })),
  };
}

const commitMsg = (verb, what, note) => `${verb} ${what}${note ? `: ${String(note).replace(/\s+/g, ' ').trim().slice(0, 120)}` : ''}`;

function check(problems) {
  if (problems.length) throw new HttpError(422, 'Some fields need attention before this can be published.', { problems });
}

export async function saveSite(user, { data, sha, note }) {
  const value = clean(siteSchema, data);
  check(validate(siteSchema, value));
  const res = await repo().commit({ changes: [{ path: SITE_PATH, content: toJson(value) }], expect: { [SITE_PATH]: sha }, message: commitMsg('Update', 'site settings', note), author: user });
  return { sha: res.shas[SITE_PATH], commit: res.commit, unchanged: Boolean(res.unchanged), data: value };
}

export async function savePage(user, key, { data, sha, note }) {
  const schema = pageSchemas[key];
  if (!schema) throw new HttpError(404, 'Unknown page');
  const value = clean(schema, data);
  check(validate(schema, value));
  const p = pagePath(key);
  const res = await repo().commit({ changes: [{ path: p, content: toJson(value) }], expect: { [p]: sha }, message: commitMsg('Update', `${schema.label} page`, note), author: user });
  return { sha: res.shas[p], commit: res.commit, unchanged: Boolean(res.unchanged), data: value };
}

export async function saveNews(user, slug, { data, sha, renameFrom, renameSha, note }) {
  if (!SLUG_RE.test(slug || '')) throw new HttpError(400, 'The web address may only use lowercase letters, numbers and hyphens.');
  const value = clean(newsSchema, data);
  check(validateNews({ ...value, slug }));
  const p = newsPath(slug);
  const changes = [{ path: p, content: toJson(value) }];
  const expect = { [p]: sha || null };
  if (renameFrom && renameFrom !== slug) {
    if (!SLUG_RE.test(renameFrom)) throw new HttpError(400, 'Bad slug');
    changes.push({ path: newsPath(renameFrom), delete: true });
    expect[newsPath(renameFrom)] = renameSha;
  }
  const verb = sha || renameFrom ? 'Update' : 'Add';
  const state = value.draft ? ' (draft)' : '';
  const res = await repo().commit({ changes, expect, message: commitMsg(verb, `news "${value.title.replace(/\s+/g, ' ').slice(0, 60)}"${state}`, note), author: user });
  return { slug, sha: res.shas[p], commit: res.commit, unchanged: Boolean(res.unchanged), data: value };
}

export async function deleteNews(user, slug, sha) {
  if (!SLUG_RE.test(slug || '')) throw new HttpError(400, 'Bad slug');
  const p = newsPath(slug);
  const res = await repo().commit({ changes: [{ path: p, delete: true }], expect: { [p]: sha }, message: `Delete news "${slug}"`, author: user });
  return { commit: res.commit };
}

// Only content files may be inspected or restored through the editor
export function contentPath(p) {
  if (p === SITE_PATH) return p;
  if (/^content\/pages\/[a-z]+\.json$/.test(p) && Object.keys(PAGES).includes(p.slice(14, -5))) return p;
  if (/^content\/news\/[a-z0-9-]+\.json$/.test(p)) return p;
  throw new HttpError(400, 'Not a content file');
}

export async function history(p) {
  return repo().history(contentPath(p), 40);
}

export async function versionAt(p, ref) {
  const buf = await repo().readAt(contentPath(p), ref);
  if (!buf) throw new HttpError(404, 'That version does not contain this file.');
  return parse(buf, p);
}

export async function restore(user, p, ref, sha) {
  p = contentPath(p);
  const data = await versionAt(p, ref);
  const res = await repo().commit({ changes: [{ path: p, content: toJson(data) }], expect: { [p]: sha || null }, message: `Restore ${p.replace(/^content\//, '')} to version ${ref.slice(0, 7)}`, author: user });
  return { sha: res.shas[p], commit: res.commit, data };
}

/** Render a page with unsaved edits, using the same templates as the live build. */
export async function preview({ kind, key, slug, data }) {
  const all = await loadAll();
  const ctx = contextFrom(all);
  const eng = await getEngine();
  if (kind === 'site') ctx.site = data;
  if (kind === 'page') {
    if (!PAGES[key]) throw new HttpError(404, 'Unknown page');
    ctx.pages[key] = data;
    return renderPage(eng, ctx, key, { preview: true });
  }
  if (kind === 'news') {
    const post = { ...data, slug: slug || 'preview', draft: false };
    if (!post.date) post.date = new Date().toISOString().slice(0, 10);
    ctx.news = ctx.news.filter((n) => n.slug !== post.slug).concat(post);
    return renderPage(eng, ctx, 'news-article', { post, preview: true });
  }
  return renderPage(eng, ctx, PAGES[key] ? key : 'home', { preview: true });
}

/** Where a media file is used across all content. */
export async function usage(src) {
  const all = await loadAll();
  const hits = [];
  if (JSON.stringify(all.site.data).includes(src)) hits.push('Site settings');
  for (const [k, v] of Object.entries(all.pages)) if (JSON.stringify(v.data).includes(src)) hits.push(`${pageSchemas[k].label} page`);
  for (const n of all.news) if (JSON.stringify(n.data).includes(src)) hits.push(`News: ${n.data.title}`);
  return hits;
}
