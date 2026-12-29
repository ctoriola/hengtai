// All editor API routes: /api/cms/<route>
import { json, text, errorResponse, readJson, readBytes, HttpError } from './http.js';
import * as auth from './auth.js';
import * as content from './content.js';
import * as media from './media.js';
import * as inbox from './enquiries.js';
import { audit, recentAudit, store } from './store.js';
import { repo } from './repo.js';
import { pageSchemas } from '../../cms/schema.js';

const routes = [];
const on = (method, pattern, role, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, role, handler });
};

// ---------- sign-in ----------
on('POST', 'auth/request', null, async (req) => json(await auth.requestLink(req, (await readJson(req)).email)));

on('POST', 'auth/verify', null, async (req) => {
  const { token } = await readJson(req);
  const { user, session } = await auth.verifyLink(token);
  return json({ user }, 200, { 'set-cookie': auth.sessionCookie(req, session) });
});

on('POST', 'auth/logout', null, async (req) => json({ ok: true }, 200, { 'set-cookie': auth.sessionCookie(req, '', 0) }));

on('POST', 'auth/logout-everywhere', 'any', async (req, { user }) => {
  const u = await auth.getUser(user.email);
  u.sv = (u.sv || 0) + 1;
  await auth.saveUser(u);
  await audit(user.email, 'signed out everywhere');
  return json({ ok: true }, 200, { 'set-cookie': auth.sessionCookie(req, '', 0) });
});

on('GET', 'me', 'any', async (req, { user }) => json({ user: auth.publicUser(user), backend: { repo: repo().kind, store: store().kind, mail: process.env.RESEND_API_KEY ? 'resend' : 'console' } }));

// ---------- dashboard ----------
on('GET', 'status', 'any', async () => json(await repo().status()));

on('GET', 'activity', 'any', async () => json({ items: await recentAudit(25) }));

// ---------- content ----------
on('GET', 'content', 'any', async () => json(await content.loadAll()));

on('PUT', 'site', 'admin', async (req, { user }) => json(await content.saveSite(user, await readJson(req))));

on('PUT', 'pages/:key', 'any', async (req, { user, params }) => {
  if (!pageSchemas[params.key]) throw new HttpError(404, 'Unknown page');
  return json(await content.savePage(user, params.key, await readJson(req)));
});

on('PUT', 'news/:slug', 'any', async (req, { user, params }) => json(await content.saveNews(user, params.slug, await readJson(req))));

on('DELETE', 'news/:slug', 'any', async (req, { user, params, url }) => json(await content.deleteNews(user, params.slug, url.searchParams.get('sha'))));

on('GET', 'history', 'any', async (req, { url }) => json({ items: await content.history(url.searchParams.get('path')) }));

on('GET', 'version', 'any', async (req, { url }) => json({ data: await content.versionAt(url.searchParams.get('path'), url.searchParams.get('ref') || '') }));

on('POST', 'restore', 'any', async (req, { user }) => {
  const { path, ref, sha } = await readJson(req);
  if (path === content.SITE_PATH && user.role !== 'admin') throw new HttpError(403, 'Only administrators can change site settings.');
  return json(await content.restore(user, path, ref, sha));
});

on('POST', 'preview', 'any', async (req) => {
  const html = await content.preview(await readJson(req, 2_000_000));
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
});

// ---------- media ----------
on('GET', 'media', 'any', async () => json({ items: await media.listMedia(), maxUpload: media.MAX_UPLOAD }));

on('POST', 'media', 'any', async (req, { user }) => json(await media.upload(user, req, await readBytes(req, media.MAX_UPLOAD))));

on('GET', 'media/usage', 'any', async (req, { url }) => json({ usedOn: await content.usage(url.searchParams.get('src') || '') }));

// Serves a fresh upload from the repository until the site redeploy makes it public.
on('GET', 'media/raw', 'any', async (req, { url }) => {
  const p = String(url.searchParams.get('src') || '').replace(/^\//, '');
  if (!/^assets\/uploads\/\d{4}\/[a-z0-9-]+\.(jpg|png|webp|avif|pdf|mp4|webm)$/.test(p)) throw new HttpError(400, 'Bad path');
  const f = await repo().read(p);
  if (!f) throw new HttpError(404, 'Not found');
  const types = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm' };
  return new Response(f.content, { headers: { 'content-type': types[p.split('.').pop()], 'cache-control': 'private, max-age=600', 'x-content-type-options': 'nosniff' } });
});

on('DELETE', 'media', 'any', async (req, { user, url }) => json(await media.removeMedia(user, url.searchParams.get('src'))));

// ---------- inbox ----------
on('GET', 'enquiries', 'any', async () => json({ items: await inbox.list() }));

on('GET', 'enquiries.csv', 'any', async (req, { user }) => {
  await audit(user.email, 'exported enquiries');
  return text(inbox.toCsv(await inbox.list()), 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="enquiries-${new Date().toISOString().slice(0, 10)}.csv"` });
});

on('PATCH', 'enquiries/:id', 'any', async (req, { user, params }) => json(await inbox.update(user, params.id, await readJson(req))));

on('DELETE', 'enquiries/:id', 'admin', async (req, { user, params }) => json(await inbox.remove(user, params.id)));

// ---------- users (admins only) ----------
on('GET', 'users', 'admin', async () => json({ items: (await auth.listUsers()).map(auth.publicUser) }));

on('POST', 'users', 'admin', async (req, { user }) => {
  const body = await readJson(req);
  const email = auth.normEmail(body.email);
  if (!auth.validEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
  if (!auth.ROLES.includes(body.role)) throw new HttpError(400, 'Choose a role.');
  if (await auth.getUser(email)) throw new HttpError(409, 'This person already has access.');
  const u = { email, name: String(body.name || '').trim().slice(0, 80) || email.split('@')[0], role: body.role, createdAt: Date.now(), invitedBy: user.email };
  await auth.saveUser(u);
  await audit(user.email, 'invited user', `${email} as ${u.role}`);
  let invited = true;
  try { await auth.inviteLink(req, u, user.name || user.email); } catch (e) { invited = false; console.error('[cms] invite email failed', e.message); }
  return json({ user: auth.publicUser(u), invited });
});

on('POST', 'users/resend', 'admin', async (req, { user }) => {
  const u = await auth.getUser((await readJson(req)).email);
  if (!u) throw new HttpError(404, 'User not found.');
  await auth.inviteLink(req, u, user.name || user.email);
  return json({ ok: true });
});

on('PATCH', 'users', 'admin', async (req, { user }) => {
  const body = await readJson(req);
  const u = await auth.getUser(body.email);
  if (!u) throw new HttpError(404, 'User not found.');
  if (body.role !== undefined) {
    if (!auth.ROLES.includes(body.role)) throw new HttpError(400, 'Unknown role');
    if (u.owner && body.role !== 'admin') throw new HttpError(400, 'Owners are always administrators. Change CMS_OWNER_EMAILS in Vercel to change this.');
    if (u.email === user.email && body.role !== 'admin') throw new HttpError(400, 'You cannot remove your own administrator role.');
    u.role = body.role;
  }
  if (body.name !== undefined) u.name = String(body.name).trim().slice(0, 80) || u.name;
  if (body.signOut) u.sv = (u.sv || 0) + 1;
  await auth.saveUser(u);
  await audit(user.email, 'updated user', `${u.email}: ${u.role}${body.signOut ? ', signed out' : ''}`);
  return json({ user: auth.publicUser(u) });
});

on('DELETE', 'users', 'admin', async (req, { user, url }) => {
  const email = auth.normEmail(url.searchParams.get('email'));
  const u = await auth.getUser(email);
  if (!u) throw new HttpError(404, 'User not found.');
  if (u.owner) throw new HttpError(400, 'Owners cannot be removed here. Change CMS_OWNER_EMAILS in Vercel.');
  if (email === user.email) throw new HttpError(400, 'You cannot remove yourself.');
  await auth.removeUser(email);
  await audit(user.email, 'removed user', email);
  return json({ ok: true });
});

// ---------- scheduled publishing ----------
// Vercel Cron calls this daily. If an article is due today, it triggers a rebuild through a deploy hook.
on('GET', 'cron/scheduled', null, async (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorized');
  const hook = process.env.VERCEL_DEPLOY_HOOK_URL;
  const day = new Date().toISOString().slice(0, 10);
  const { news } = await content.loadAll();
  const due = news.filter((n) => !n.data.draft && String(n.data.date).slice(0, 10) === day);
  if (!due.length) return json({ ok: true, due: 0 });
  if (!hook) return json({ ok: false, due: due.length, error: 'VERCEL_DEPLOY_HOOK_URL is not set' }, 500);
  const res = await fetch(hook, { method: 'POST' });
  await audit('system', 'scheduled publish', due.map((n) => n.data.title).join(', '));
  return json({ ok: res.ok, due: due.length });
});

// ---------- dispatch ----------
export async function handle(request) {
  try {
    const url = new URL(request.url);
    const route = (url.searchParams.get('route') ?? url.pathname.replace(/^\/api\/cms\/?/, '')).replace(/^\/+|\/+$/g, '');
    const matching = routes.filter((r) => r.re.test(route));
    if (!matching.length) throw new HttpError(404, 'Not found');
    const r = matching.find((x) => x.method === request.method || (request.method === 'HEAD' && x.method === 'GET'));
    if (!r) throw new HttpError(405, 'Method not allowed');
    const m = route.match(r.re);
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const user = r.role ? await auth.requireUser(request, r.role === 'admin' ? 'admin' : undefined) : null;
    if (!r.role && request.method !== 'GET' && request.headers.get('x-cms') !== '1') throw new HttpError(403, 'Request blocked.');
    return await r.handler(request, { user, params, url });
  } catch (err) {
    return errorResponse(err);
  }
}
