// Enquiries from the contact form. Stored in the data store only, never committed to the public repository.
import { store, getJson, setJson, rateLimit, audit } from './store.js';
import { sendMail, mailHtml } from './mail.js';
import { HttpError, clientIp, originOf } from './http.js';
import { validEmail, normEmail } from './auth.js';

export const STATUSES = ['new', 'read', 'replied', 'archived'];
const FIELDS = { name: 120, organisation: 160, email: 200, interest: 120, engagement: 120, message: 5000 };
const RETAIN_DAYS = 730;

const clip = (v, n) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);

export async function submit(request, input, site) {
  // Spam checks: a hidden field people leave empty, and a minimum time on the page.
  if (input.website) return { ok: true, ignored: true };
  const started = Number(input.started || 0);
  if (started && Date.now() - started < 2500) return { ok: true, ignored: true };
  const ip = clientIp(request);
  if (!(await rateLimit(`enquiry:${ip}`, 5, 3600))) throw new HttpError(429, 'Too many messages from this connection. Please email us directly instead.');

  const e = {};
  for (const [k, n] of Object.entries(FIELDS)) e[k] = clip(input[k], n);
  e.email = normEmail(e.email);
  const missing = ['name', 'organisation', 'email', 'interest', 'engagement'].filter((k) => !e[k]);
  if (missing.length) throw new HttpError(400, 'Please complete every required field.', { missing });
  if (!validEmail(e.email)) throw new HttpError(400, 'Please enter a valid email address.', { missing: ['email'] });
  const allowed = (list, v) => !list?.length || list.includes(v);
  if (!allowed(site?.enquiry?.interests, e.interest)) e.interest = `Other: ${e.interest}`;
  if (!allowed(site?.enquiry?.engagements, e.engagement)) e.engagement = `Other: ${e.engagement}`;

  const now = Date.now();
  const id = `${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const record = { id, ...e, status: 'new', createdAt: now, page: clip(request.headers.get('referer'), 300), notes: '' };
  await setJson(`enq:${id}`, record, RETAIN_DAYS * 86400);
  await store().cmd('ZADD', 'enquiries', now, id);

  const to = (process.env.CMS_NOTIFY_EMAILS || site?.contact?.email || '').split(/[,\s]+/).filter(Boolean);
  const lines = [
    `From: ${e.name}, ${e.organisation}`,
    `Email: ${e.email}`,
    `Interested in: ${e.interest}`,
    `Way to engage: ${e.engagement}`,
    '',
    e.message || '(no message)',
  ];
  const inbox = `${originOf(request)}/admin/#/inbox/${id}`;
  const tasks = [
    sendMail({ to, replyTo: e.email, subject: `New enquiry: ${e.organisation} (${e.interest})`, text: `${lines.join('\n')}\n\nOpen in the inbox: ${inbox}\n`, html: mailHtml('New website enquiry', lines, { label: 'Open in the inbox', href: inbox }) }),
  ];
  if (site?.enquiry?.autoReply) {
    const name = site.name || 'Hengtai Raytech';
    const reply = [`Dear ${e.name},`, `Thank you for contacting ${name}. We have received your enquiry about ${e.interest.toLowerCase()} and the partnerships team will reply directly, usually within two working days.`, `If your request is urgent, write to ${site.contact?.email || ''}${site.contact?.phones?.[0] ? ` or call ${site.contact.phones[0]}` : ''}.`, `${name}`];
    tasks.push(sendMail({ to: e.email, replyTo: site.contact?.email, subject: `We received your enquiry | ${name}`, text: reply.join('\n\n') + '\n', html: mailHtml('Enquiry received', reply) }));
  }
  const results = await Promise.allSettled(tasks);
  results.forEach((r) => r.status === 'rejected' && console.error('[enquiry] email failed', r.reason?.message));
  return { ok: true, id };
}

export async function list() {
  const ids = (await store().cmd('ZREVRANGE', 'enquiries', 0, 999)) || [];
  if (!ids.length) return [];
  const rows = await store().cmd('MGET', ...ids.map((i) => `enq:${i}`));
  const out = [];
  const gone = [];
  rows.forEach((r, i) => {
    if (r == null) { gone.push(ids[i]); return; }
    try { out.push(typeof r === 'string' ? JSON.parse(r) : r); } catch { /* skip */ }
  });
  if (gone.length) await store().pipeline(gone.map((g) => ['ZREM', 'enquiries', g])); // expired records
  return out;
}

export async function update(user, id, { status, notes }) {
  const rec = await getJson(`enq:${id}`);
  if (!rec) throw new HttpError(404, 'Enquiry not found.');
  if (status !== undefined) {
    if (!STATUSES.includes(status)) throw new HttpError(400, 'Unknown status');
    rec.status = status;
  }
  if (notes !== undefined) rec.notes = clip(notes, 4000);
  rec.updatedAt = Date.now();
  rec.updatedBy = user.name || user.email;
  const ttl = Math.max(86400, Math.floor((rec.createdAt + RETAIN_DAYS * 86400e3 - Date.now()) / 1000));
  await setJson(`enq:${id}`, rec, ttl);
  return rec;
}

export async function remove(user, id) {
  const rec = await getJson(`enq:${id}`);
  await store().pipeline([['DEL', `enq:${id}`], ['ZREM', 'enquiries', id]]);
  await audit(user.email, 'deleted enquiry', rec ? `${rec.organisation} (${rec.email})` : id);
  return { ok: true };
}

export function toCsv(rows) {
  const cols = ['createdAt', 'status', 'name', 'organisation', 'email', 'interest', 'engagement', 'message', 'notes'];
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [cols.join(',')];
  for (const r of rows) lines.push(cols.map((c) => cell(c === 'createdAt' ? new Date(r.createdAt).toISOString() : r[c])).join(','));
  return '\ufeff' + lines.join('\r\n') + '\r\n';
}
